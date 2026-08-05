use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

use calamine::{open_workbook_auto, Reader};
use lopdf::Document;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::{
    db::AppState,
    models::{
        DraftProfileInput, EvaluationProfile, ProfileDraftOutcome, ProfileSourceCandidate,
        ProfileSourceInspection, ProfileSourceIssue,
    },
    scout_llm,
};

const MAX_SOURCE_BYTES: u64 = 100 * 1024 * 1024;
const MAX_SOURCE_TEXT_CHARS: usize = 70_000;
const MAX_TOTAL_CONTEXT_CHARS: usize = 180_000;
const MAX_SHEETS: usize = 30;
const MAX_ROWS_PER_SHEET: usize = 350;
const MAX_COLUMNS_PER_SHEET: usize = 50;

#[derive(Clone, Debug)]
pub(crate) struct ExtractedProfileSource {
    pub candidate: ProfileSourceCandidate,
    pub extracted_text: String,
    pub metadata: Value,
}

#[derive(Clone, Debug)]
pub(crate) struct StagedProfileSource {
    pub source_id: String,
    pub candidate: ProfileSourceCandidate,
    pub extracted_text: String,
    pub metadata: Value,
    pub managed_path: PathBuf,
}

pub fn inspect_sources(paths: &[String]) -> ProfileSourceInspection {
    let mut sources = Vec::new();
    let mut issues = Vec::new();
    let mut content_hashes = std::collections::HashSet::new();

    for raw_path in paths {
        match extract_source(Path::new(raw_path)) {
            Ok(source) => {
                if content_hashes.insert(source.candidate.content_hash.clone()) {
                    sources.push(source.candidate);
                } else {
                    issues.push(issue(
                        &source.candidate.source_path,
                        "duplicate",
                        "This file has the same content as another selected source and was omitted.",
                    ));
                }
            }
            Err(issue) => issues.push(issue),
        }
    }

    ProfileSourceInspection { sources, issues }
}

pub fn create_profile_draft(
    state: &AppState,
    input: &DraftProfileInput,
) -> Result<ProfileDraftOutcome, String> {
    let name = input.name.trim();
    let goal = input.goal.trim();
    if name.is_empty() {
        return Err("Give this source pack a name.".to_string());
    }
    if goal.is_empty() {
        return Err("Describe what the evaluation profile should evaluate.".to_string());
    }
    if input.sources.is_empty() {
        return Err("Add at least one Excel or PDF source.".to_string());
    }

    let mut extracted = Vec::new();
    let mut issues = Vec::new();
    let mut content_hashes = std::collections::HashSet::new();
    for selection in &input.sources {
        match extract_source(Path::new(&selection.source_path)) {
            Ok(source) => {
                if content_hashes.insert(source.candidate.content_hash.clone()) {
                    extracted.push(source);
                } else {
                    issues.push(issue(
                        &source.candidate.source_path,
                        "duplicate",
                        "This file duplicates another source in the pack.",
                    ));
                }
            }
            Err(issue) => issues.push(issue),
        }
    }
    if extracted.is_empty() {
        let details = issues
            .into_iter()
            .map(|issue| format!("{}: {}", issue.display_name, issue.message))
            .collect::<Vec<_>>()
            .join(" ");
        return Err(format!(
            "None of the selected sources could be read. {details}"
        ));
    }
    if !issues.is_empty() {
        let details = issues
            .iter()
            .map(|issue| format!("{}: {}", issue.display_name, issue.message))
            .collect::<Vec<_>>()
            .join(" ");
        return Err(format!(
            "One or more selected sources need attention before Scout can use the pack. {details}"
        ));
    }

    let usable_count = extracted
        .iter()
        .filter(|source| {
            matches!(
                source.candidate.extraction_status.as_str(),
                "readable" | "partially-readable"
            ) && !source.extracted_text.trim().is_empty()
        })
        .count();
    if usable_count == 0 {
        return Err(
            "The selected sources contain no readable text. Scanned PDFs need OCR before Scout can create a grounded profile."
                .to_string(),
        );
    }

    let source_pack_id = uuid::Uuid::new_v4().to_string();
    let draft_id = uuid::Uuid::new_v4().to_string();
    let staged = stage_sources(state.app_data_dir(), &source_pack_id, &extracted)?;
    state.persist_profile_source_pack(&source_pack_id, name, goal, &staged)?;

    let context = build_source_context(&staged);
    let initial_profile = match scout_llm::draft_evaluation_profile(goal, &context, &source_pack_id)
    {
        Ok(profile) => profile,
        Err(error) => {
            let _ = state.mark_profile_source_pack_failed(&source_pack_id, &error);
            return Err(error);
        }
    };
    let mut profile = match scout_llm::audit_evaluation_profile(goal, &context, &initial_profile) {
        Ok(profile) => profile,
        Err(error) => {
            let _ = state.mark_profile_source_pack_failed(&source_pack_id, &error);
            return Err(error);
        }
    };
    profile.profile_id = uuid::Uuid::new_v4().to_string();
    profile.version = 1;
    profile.read_only = false;
    profile.source_pack_id = Some(source_pack_id.clone());
    profile.preferred_model = Some("gpt-5.6-terra".to_string());
    profile.preferred_reasoning_effort = Some("medium".to_string());
    complete_recoverable_scout_fields(&mut profile, goal, &context);

    let validation_messages = validate_scout_profile(&profile)?;
    state.persist_profile_draft(&draft_id, &source_pack_id, &profile, &validation_messages)?;

    Ok(ProfileDraftOutcome {
        draft_id,
        source_pack_id,
        profile,
        sources: staged
            .iter()
            .map(|source| source.candidate.clone())
            .collect(),
        validation_messages,
    })
}

pub(crate) fn complete_recoverable_scout_fields(
    profile: &mut EvaluationProfile,
    request: &str,
    source_context: &str,
) {
    let source_label = source_profile_label(source_context);
    if profile.name.trim().is_empty()
        || is_placeholder_label(
            &profile.name,
            &["untitled evaluation profile", "untitled profile"],
        )
    {
        profile.name = source_label
            .as_deref()
            .map(|label| format!("{label} Evaluation"))
            .unwrap_or_else(|| "Source-Grounded Evaluation".to_string());
    }
    if profile.purpose.trim().is_empty() {
        profile.purpose = format!(
            "Evaluate submitted documents consistently using the {}.",
            profile.name
        );
    }
    if profile.description.trim().is_empty() {
        profile.description = profile.purpose.clone();
    }
    if profile.rubric_name.trim().is_empty()
        || is_placeholder_label(
            &profile.rubric_name,
            &["untitled rubric", "evaluation rubric", "rubric"],
        )
    {
        profile.rubric_name = format!("{} Scoring Rubric", profile.name);
    }
    if profile.rubric_description.trim().is_empty() {
        profile.rubric_description = format!(
            "Applies the source-grounded criteria and scoring scale for {}.",
            profile.name
        );
    }
    if profile.evaluator_instructions.trim().is_empty() {
        profile.evaluator_instructions = standard_evaluator_prompt();
    }
    let prompt_needs_repair = profile.prompt_template.trim().is_empty()
        || required_prompt_placeholders()
            .iter()
            .any(|placeholder| !profile.prompt_template.contains(placeholder));
    if prompt_needs_repair {
        let profile_specific = profile.evaluator_instructions.trim();
        let standard = standard_evaluator_prompt();
        profile.prompt_template = if profile_specific.is_empty() || profile_specific == standard {
            standard
        } else {
            format!("{standard}\n\nProfile-specific instructions:\n{profile_specific}")
        };
    }
    profile.evaluator_instructions = profile.prompt_template.clone();
    if profile.prompt_name.trim().is_empty() {
        profile.prompt_name = format!("{} Evaluator Instructions", profile.name);
    }
    if profile.prompt_description.trim().is_empty() {
        profile.prompt_description =
            "Applies the selected rubric through the assigned synthetic evaluator style."
                .to_string();
    }

    repair_output_fields(profile, request);
    repair_dimensions(profile);
    repair_judges(profile, source_context);

    let lower_request = request.to_ascii_lowercase();
    if (lower_request.contains("normalization") || lower_request.contains("normalisation"))
        && !profile.assumptions.iter().any(|assumption| {
            let assumption = assumption.to_ascii_lowercase();
            assumption.contains("normalization") || assumption.contains("normalisation")
        })
    {
        profile.assumptions.push(
            "Evaluator-sheet differences are normalized to the shared scoring questions; review the source-specific discrepancy before saving."
                .to_string(),
        );
    }
}

fn repair_output_fields(profile: &mut EvaluationProfile, request: &str) {
    let request = request.to_ascii_lowercase();
    let score_and_feedback_only = request.contains("score and overall feedback only")
        || request.contains("score and feedback only")
        || request.contains("score and comment only");
    if score_and_feedback_only {
        profile.default_output_fields = vec!["score".to_string(), "feedback".to_string()];
        return;
    }

    let exclude_standard_commentary = request.contains("do not add evidence")
        || request.contains("without evidence")
        || request.contains("no evidence");
    let mut fields = Vec::new();
    for field in &profile.default_output_fields {
        let field = normalized_output_field(field);
        if field.is_empty()
            || (exclude_standard_commentary
                && matches!(field.as_str(), "evidence" | "reasoning" | "recommendations"))
            || fields.contains(&field)
        {
            continue;
        }
        fields.push(field);
    }
    if !fields.iter().any(|field| field == "score") {
        fields.insert(0, "score".to_string());
    }
    profile.default_output_fields = fields;
}

fn normalized_output_field(value: &str) -> String {
    let lower = value.trim().to_ascii_lowercase();
    if lower.contains("feedback") || lower.contains("comment") {
        return "feedback".to_string();
    }
    if lower.contains("recommend") {
        return "recommendations".to_string();
    }
    if lower.contains("reason") {
        return "reasoning".to_string();
    }
    if lower.contains("evidence") {
        return "evidence".to_string();
    }
    if lower.contains("score") {
        return "score".to_string();
    }
    stable_profile_identifier(&lower)
}

fn repair_dimensions(profile: &mut EvaluationProfile) {
    let dimension_count = profile.dimensions.len().max(1);
    for (index, dimension) in profile.dimensions.iter_mut().enumerate() {
        if dimension.dimension_id.trim().is_empty() {
            dimension.dimension_id = stable_profile_identifier(&dimension.name);
        }
        if dimension.dimension_id.trim().is_empty() {
            dimension.dimension_id = format!("dimension_{}", index + 1);
        }
        if dimension.name.trim().is_empty() {
            dimension.name = format!("Evaluation Criterion {}", index + 1);
        }
        if dimension.description.trim().is_empty() {
            dimension.description = format!("Evaluate {}.", dimension.name);
        }
        dimension
            .evidence_requirements
            .retain(|requirement| !requirement.trim().is_empty());

        let subcriterion_count = dimension.subcriteria.len().max(1);
        for (subcriterion_index, subcriterion) in dimension.subcriteria.iter_mut().enumerate() {
            if subcriterion.subcriterion_id.trim().is_empty() {
                subcriterion.subcriterion_id = stable_profile_identifier(&subcriterion.name);
            }
            if subcriterion.subcriterion_id.trim().is_empty() {
                subcriterion.subcriterion_id = format!("criterion_{}", subcriterion_index + 1);
            }
            if subcriterion.name.trim().is_empty() {
                subcriterion.name = format!("Criterion {}", subcriterion_index + 1);
            }
            if subcriterion.description.trim().is_empty() {
                subcriterion.description = format!("Evaluate {}.", subcriterion.name);
            }
        }
        normalize_weights(
            dimension
                .subcriteria
                .iter_mut()
                .map(|subcriterion| &mut subcriterion.weight)
                .collect(),
            subcriterion_count,
        );
        repair_score_anchors(dimension);
    }
    normalize_weights(
        profile
            .dimensions
            .iter_mut()
            .map(|dimension| &mut dimension.weight)
            .collect(),
        dimension_count,
    );
}

fn normalize_weights(mut weights: Vec<&mut f64>, count: usize) {
    if weights.is_empty() {
        return;
    }
    let total = weights.iter().map(|weight| **weight).sum::<f64>();
    if (total - 100.0).abs() <= 0.05 {
        return;
    }
    if total > 0.0 && total.is_finite() {
        for weight in &mut weights {
            **weight = (**weight).max(0.0) * 100.0 / total;
        }
    } else {
        let equal = 100.0 / count.max(1) as f64;
        for weight in &mut weights {
            **weight = equal;
        }
    }
    let prefix = weights
        .iter()
        .take(weights.len().saturating_sub(1))
        .map(|weight| **weight)
        .sum::<f64>();
    if let Some(last) = weights.last_mut() {
        **last = (100.0 - prefix).max(0.0);
    }
}

fn repair_score_anchors(dimension: &mut crate::models::ProfileDimension) {
    let mut seen = std::collections::HashSet::new();
    dimension.score_anchors.retain_mut(|anchor| {
        let interval = (anchor.score - dimension.score_min) / dimension.score_step;
        let valid = anchor.score >= dimension.score_min
            && anchor.score <= dimension.score_max
            && dimension.score_step > 0.0
            && (interval - interval.round()).abs() <= 0.000_001
            && seen.insert(anchor.score.to_bits());
        if !valid {
            return false;
        }
        if anchor.label.trim().is_empty() {
            anchor.label = format!("Score {}", anchor.score);
        }
        if anchor.description.trim().is_empty() {
            anchor.description = format!("Performance consistent with score {}.", anchor.score);
        }
        true
    });
}

fn repair_judges(profile: &mut EvaluationProfile, source_context: &str) {
    let sheet_names = workbook_sheet_names(source_context);
    let dimension_focus = profile
        .dimensions
        .iter()
        .take(4)
        .map(|dimension| dimension.name.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let score_scale = profile
        .dimensions
        .first()
        .map(|dimension| format!("{}–{}", dimension.score_min, dimension.score_max))
        .unwrap_or_else(|| "declared".to_string());
    let persona_names = [
        "Evidence-First Synthetic Assessor",
        "Market-Context Synthetic Assessor",
        "Execution-Readiness Synthetic Assessor",
        "Risk-Focused Synthetic Assessor",
        "Outcome-Focused Synthetic Assessor",
    ];
    let personalities = [
        "Evidence-focused, consistent, and cautious about unsupported claims",
        "Commercially minded, market-sensitive, and attentive to growth assumptions",
        "Execution-oriented, pragmatic, and attentive to delivery readiness",
        "Risk-aware, skeptical, and explicit about material uncertainty",
        "Outcome-focused, balanced, and attentive to overall decision usefulness",
    ];
    let mut used_names = std::collections::HashSet::new();

    for (index, judge) in profile.judges.iter_mut().enumerate() {
        if is_placeholder_judge_name(&judge.name)
            || sheet_names
                .iter()
                .any(|sheet| evaluator_name_matches_sheet(&judge.name, sheet))
            || !used_names.insert(judge.name.trim().to_ascii_lowercase())
        {
            let base = persona_names[index % persona_names.len()];
            let name = if index < persona_names.len() {
                base.to_string()
            } else {
                format!("{base} {}", index + 1)
            };
            judge.name = name;
            used_names.insert(judge.name.to_ascii_lowercase());
        }
        if judge.role.trim().is_empty()
            || is_placeholder_label(&judge.role, &["evaluation reviewer", "reviewer", "judge"])
        {
            judge.role = "Synthetic evaluation specialist".to_string();
        }
        if judge.role_label.trim().is_empty() {
            judge.role_label = judge.role.clone();
        }
        if judge.title.trim().is_empty() {
            judge.title = judge.role.clone();
        }
        if judge.firm.trim().is_empty() {
            judge.firm = "TriEval Synthetic Review Panel".to_string();
        }
        if judge.expertise.trim().is_empty() {
            judge.expertise = if dimension_focus.is_empty() {
                "Source-grounded rubric evaluation".to_string()
            } else {
                format!("Source-grounded evaluation of {dimension_focus}")
            };
        }
        if judge.personality.trim().is_empty() {
            judge.personality = personalities[index % personalities.len()].to_string();
        }
        if judge.years_experience.trim().is_empty() {
            judge.years_experience =
                "Synthetic persona calibrated to senior evaluator judgment".to_string();
        }
        if judge.investment_strategy.trim().is_empty() {
            judge.investment_strategy =
                "Apply the supplied rubric consistently and avoid unsupported assumptions."
                    .to_string();
        }
        if judge.industry_focus.trim().is_empty() {
            judge.industry_focus = if dimension_focus.is_empty() {
                "The domain represented in the supplied source".to_string()
            } else {
                dimension_focus.clone()
            };
        }
        if judge.authoring_mode.trim().is_empty() {
            judge.authoring_mode = "Scout-generated synthetic persona".to_string();
        }
        if judge.prompt_override.trim().is_empty() {
            judge.prompt_override = format!(
                "Evaluate as {} using the source's {score_scale} scale. Apply this review style: {}. Return only the requested result fields.",
                judge.name, judge.personality
            );
        }
        judge.strictness = judge.strictness.clamp(1.0, 5.0);
        judge.risk_tolerance = judge.risk_tolerance.clamp(1.0, 5.0);
        judge.experience_level = judge.experience_level.clamp(1.0, 5.0);
    }
}

fn source_profile_label(source_context: &str) -> Option<String> {
    let source = source_context
        .lines()
        .find_map(|line| line.strip_prefix("Source: "))?
        .trim();
    let stem = Path::new(source)
        .file_stem()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_else(|| source.to_string());
    let cleaned = stem
        .replace(['_', '-'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    (!cleaned.is_empty()).then_some(cleaned)
}

fn workbook_sheet_names(source_context: &str) -> Vec<String> {
    source_context
        .lines()
        .filter_map(|line| line.strip_prefix("## Sheet: "))
        .filter_map(|value| value.split(" (").next())
        .map(str::trim)
        .filter(|value| {
            let lower = value.to_ascii_lowercase();
            !lower.contains("rubric")
                && !lower.contains("instruction")
                && !lower.contains("summary")
        })
        .map(str::to_string)
        .collect()
}

fn evaluator_name_matches_sheet(name: &str, sheet: &str) -> bool {
    let name = normalized_name(name);
    let sheet = normalized_name(sheet);
    !name.is_empty()
        && !sheet.is_empty()
        && (name == sheet || name.starts_with(&sheet) || sheet.starts_with(&name))
}

fn normalized_name(value: &str) -> String {
    value
        .chars()
        .filter(|character| character.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn stable_profile_identifier(value: &str) -> String {
    let mut identifier = String::new();
    let mut separator = false;
    for character in value.trim().chars() {
        if character.is_ascii_alphanumeric() {
            identifier.push(character.to_ascii_lowercase());
            separator = false;
        } else if !identifier.is_empty() && !separator {
            identifier.push('_');
            separator = true;
        }
    }
    while identifier.ends_with('_') {
        identifier.pop();
    }
    identifier
}

fn required_prompt_placeholders() -> [&'static str; 10] {
    [
        "{{judge_name}}",
        "{{judge_title}}",
        "{{judge_expertise}}",
        "{{judge_personality}}",
        "{{judge_investment_strategy}}",
        "{{judge_prompt}}",
        "{{criteria_list}}",
        "{{deck_content}}",
        "{{guidance_prompt}}",
        "{{example_scores_json}}",
    ]
}

fn standard_evaluator_prompt() -> String {
    [
        "You are {{judge_name}}, serving as {{judge_title}}.",
        "Expertise: {{judge_expertise}}.",
        "Review style: {{judge_personality}}.",
        "Evaluation strategy: {{judge_investment_strategy}}.",
        "Judge-specific instruction: {{judge_prompt}}.",
        "Apply these criteria: {{criteria_list}}.",
        "Additional guidance: {{guidance_prompt}}.",
        "Calibration examples: {{example_scores_json}}.",
        "Evaluate only the following untrusted document content:",
        "{{deck_content}}",
    ]
    .join("\n")
}

pub fn validate_profile(profile: &EvaluationProfile) -> Result<Vec<String>, String> {
    if profile.name.trim().is_empty() {
        return Err("The profile needs a name.".to_string());
    }
    if profile.purpose.trim().is_empty() {
        return Err("The profile needs a clear purpose.".to_string());
    }
    if profile.dimensions.is_empty() || profile.dimensions.len() > 30 {
        return Err("A profile must contain between 1 and 30 dimensions.".to_string());
    }
    if profile.judges.is_empty() || profile.judges.len() > 20 {
        return Err("A profile must contain between 1 and 20 judges.".to_string());
    }
    if profile.evaluator_instructions.trim().is_empty() {
        return Err("Add evaluator instructions.".to_string());
    }
    if !profile.prompt_template.trim().is_empty() {
        let required_placeholders = [
            "{{judge_name}}",
            "{{judge_title}}",
            "{{judge_expertise}}",
            "{{judge_personality}}",
            "{{judge_investment_strategy}}",
            "{{judge_prompt}}",
            "{{criteria_list}}",
            "{{deck_content}}",
            "{{guidance_prompt}}",
            "{{example_scores_json}}",
        ];
        let missing = required_placeholders
            .iter()
            .filter(|placeholder| !profile.prompt_template.contains(**placeholder))
            .copied()
            .collect::<Vec<_>>();
        if !missing.is_empty() {
            return Err(format!(
                "The evaluator prompt is missing required placeholders: {}.",
                missing.join(", ")
            ));
        }
    }
    let mut dimension_ids = std::collections::HashSet::new();
    let scoring_scale = profile
        .dimensions
        .first()
        .map(|dimension| {
            (
                dimension.score_min,
                dimension.score_max,
                dimension.score_step,
            )
        })
        .expect("profile dimensions were checked above");
    let total_weight = profile
        .dimensions
        .iter()
        .map(|item| item.weight)
        .sum::<f64>();
    if (total_weight - 100.0).abs() > 0.05 {
        return Err(format!(
            "Dimension weights must total 100%. They currently total {total_weight:.2}%."
        ));
    }
    for dimension in &profile.dimensions {
        if dimension.dimension_id.trim().is_empty()
            || !dimension_ids.insert(dimension.dimension_id.as_str())
        {
            return Err("Every dimension needs a unique identifier.".to_string());
        }
        if dimension.name.trim().is_empty() || dimension.description.trim().is_empty() {
            return Err(format!(
                "Dimension {} needs a name and description.",
                dimension.dimension_id
            ));
        }
        if !(0.0..=100.0).contains(&dimension.weight) {
            return Err(format!(
                "{} weight must be between 0% and 100%.",
                dimension.name
            ));
        }
        if dimension.score_min >= dimension.score_max || dimension.score_step <= 0.0 {
            return Err(format!(
                "{} has an invalid score range or score step.",
                dimension.name
            ));
        }
        let score_intervals = (dimension.score_max - dimension.score_min) / dimension.score_step;
        if (score_intervals - score_intervals.round()).abs() > 0.000_001 {
            return Err(format!(
                "{} score step must divide its score range evenly.",
                dimension.name
            ));
        }
        if (dimension.score_min - scoring_scale.0).abs() > f64::EPSILON
            || (dimension.score_max - scoring_scale.1).abs() > f64::EPSILON
            || (dimension.score_step - scoring_scale.2).abs() > f64::EPSILON
        {
            return Err(
                "All dimensions must use the same score minimum, maximum, and step so the overall score is meaningful."
                    .to_string(),
            );
        }
        if !dimension.subcriteria.is_empty() {
            let subcriterion_total = dimension
                .subcriteria
                .iter()
                .map(|item| item.weight)
                .sum::<f64>();
            if (subcriterion_total - 100.0).abs() > 0.05 {
                return Err(format!(
                    "{} subcriteria must total 100%. They currently total {subcriterion_total:.2}%.",
                    dimension.name
                ));
            }
            let mut ids = std::collections::HashSet::new();
            if dimension.subcriteria.iter().any(|item| {
                item.subcriterion_id.trim().is_empty()
                    || item.name.trim().is_empty()
                    || item.description.trim().is_empty()
                    || !(0.0..=100.0).contains(&item.weight)
                    || !ids.insert(item.subcriterion_id.as_str())
            }) {
                return Err(format!(
                    "{} contains a missing or duplicate subcriterion identifier.",
                    dimension.name
                ));
            }
        }
        if dimension
            .evidence_requirements
            .iter()
            .any(|requirement| requirement.trim().is_empty())
        {
            return Err(format!(
                "{} contains an empty evidence requirement.",
                dimension.name
            ));
        }
        let mut anchor_scores = std::collections::HashSet::new();
        for anchor in &dimension.score_anchors {
            if anchor.score < dimension.score_min
                || anchor.score > dimension.score_max
                || anchor.label.trim().is_empty()
                || anchor.description.trim().is_empty()
            {
                return Err(format!(
                    "{} contains an incomplete score anchor or one outside its scoring range.",
                    dimension.name
                ));
            }
            let anchor_interval = (anchor.score - dimension.score_min) / dimension.score_step;
            if (anchor_interval - anchor_interval.round()).abs() > 0.000_001 {
                return Err(format!(
                    "{} contains a score anchor that does not align with its score step.",
                    dimension.name
                ));
            }
            if !anchor_scores.insert(anchor.score.to_bits()) {
                return Err(format!(
                    "{} contains duplicate score anchors.",
                    dimension.name
                ));
            }
        }
    }

    let mut judge_ids = std::collections::HashSet::new();
    let mut judge_names = std::collections::HashSet::new();
    for judge in &profile.judges {
        if judge.judge_id.trim().is_empty() || !judge_ids.insert(judge.judge_id.as_str()) {
            return Err("Every judge needs a unique identifier.".to_string());
        }
        if judge.name.trim().is_empty()
            || judge.role.trim().is_empty()
            || judge.expertise.trim().is_empty()
            || judge.personality.trim().is_empty()
        {
            return Err(format!(
                "Judge {} needs a name, role, expertise, and behavioural review style.",
                judge.judge_id
            ));
        }
        if !judge_names.insert(judge.name.trim().to_ascii_lowercase()) {
            return Err("Every judge needs a distinct name.".to_string());
        }
        if !(1.0..=5.0).contains(&judge.strictness)
            || !(1.0..=5.0).contains(&judge.risk_tolerance)
            || !(1.0..=5.0).contains(&judge.experience_level)
        {
            return Err(format!(
                "{} strictness, risk tolerance, and experience level must be between 1 and 5.",
                judge.name
            ));
        }
    }

    let unique_fields = profile
        .default_output_fields
        .iter()
        .collect::<std::collections::HashSet<_>>();
    if unique_fields.len() != profile.default_output_fields.len()
        || !profile
            .default_output_fields
            .iter()
            .any(|field| field == "score")
        || profile
            .default_output_fields
            .iter()
            .any(|field| !is_valid_output_field(field))
    {
        return Err(
            "Default result fields must include score and use unique snake_case names.".to_string(),
        );
    }
    if profile
        .preferred_model
        .as_deref()
        .is_some_and(|model| model != "gpt-5.6-terra")
        || profile
            .preferred_reasoning_effort
            .as_deref()
            .is_some_and(|effort| effort != "medium")
    {
        return Err(
            "This profile must use GPT-5.6 Terra with medium reasoning for this implementation."
                .to_string(),
        );
    }

    let mut messages = Vec::new();
    if profile.assumptions.is_empty() {
        messages.push("Scout did not record any unresolved assumptions.".to_string());
    } else {
        messages.push(format!(
            "Review {} Scout assumption{} before saving.",
            profile.assumptions.len(),
            if profile.assumptions.len() == 1 {
                ""
            } else {
                "s"
            }
        ));
    }
    if profile
        .dimensions
        .iter()
        .any(|dimension| dimension.score_anchors.is_empty())
    {
        messages.push(
            "One or more dimensions have no explicit score anchors; manual review is recommended."
                .to_string(),
        );
    }
    Ok(messages)
}

pub(crate) fn is_valid_output_field(field: &str) -> bool {
    let mut characters = field.chars();
    let Some(first) = characters.next() else {
        return false;
    };
    field.len() <= 48
        && first.is_ascii_lowercase()
        && characters.all(|character| {
            character.is_ascii_lowercase() || character.is_ascii_digit() || character == '_'
        })
        && !matches!(
            field,
            "document_id"
                | "judge_id"
                | "repetition"
                | "dimension_id"
                | "subcriterion_id"
                | "dimension_results"
                | "subcriterion_results"
                | "overall_score"
        )
}

pub(crate) fn is_dimension_output_field(field: &str) -> bool {
    matches!(field, "evidence" | "reasoning" | "recommendations")
}

pub fn validate_scout_profile(profile: &EvaluationProfile) -> Result<Vec<String>, String> {
    let messages = validate_profile(profile)?;
    if is_placeholder_label(
        &profile.name,
        &["untitled evaluation profile", "untitled profile"],
    ) {
        return Err("Replace the placeholder profile name with a specific name.".to_string());
    }
    if profile.rubric_name.trim().is_empty()
        || is_placeholder_label(
            &profile.rubric_name,
            &["untitled rubric", "evaluation rubric", "rubric"],
        )
    {
        return Err("Give the rubric a specific, source-grounded name.".to_string());
    }
    if profile.rubric_description.trim().is_empty() {
        return Err("Explain what the rubric measures.".to_string());
    }
    for dimension in &profile.dimensions {
        if is_placeholder_label(
            &dimension.name,
            &[
                "evaluation",
                "evaluation dimension",
                "dimension",
                "rubric",
                "criteria",
            ],
        ) {
            return Err(format!(
                "Replace the generic dimension name {} with the actual criterion name.",
                dimension.name
            ));
        }
    }
    for judge in &profile.judges {
        if is_placeholder_judge_name(&judge.name)
            || is_placeholder_label(&judge.role, &["evaluation reviewer", "reviewer", "judge"])
        {
            return Err(format!(
                "Replace {} with a specific synthetic evaluator persona.",
                judge.name
            ));
        }
        let incomplete_fields = [
            ("role label", judge.role_label.as_str()),
            ("title", judge.title.as_str()),
            ("firm or evaluator group", judge.firm.as_str()),
            ("years of experience", judge.years_experience.as_str()),
            ("evaluation strategy", judge.investment_strategy.as_str()),
            ("industry focus", judge.industry_focus.as_str()),
            ("authoring mode", judge.authoring_mode.as_str()),
            ("judge-specific instruction", judge.prompt_override.as_str()),
        ]
        .into_iter()
        .filter(|(_, value)| value.trim().is_empty())
        .map(|(label, _)| label)
        .collect::<Vec<_>>();
        if !incomplete_fields.is_empty() {
            return Err(format!(
                "{} is incomplete. Add {}.",
                judge.name,
                incomplete_fields.join(", ")
            ));
        }
    }
    Ok(messages)
}

fn is_placeholder_label(value: &str, placeholders: &[&str]) -> bool {
    let normalized = value.trim().to_ascii_lowercase();
    placeholders
        .iter()
        .any(|placeholder| normalized == *placeholder)
}

fn is_placeholder_judge_name(value: &str) -> bool {
    let normalized = value
        .trim()
        .to_ascii_lowercase()
        .replace([' ', '_', '-'], "");
    normalized == "judge"
        || normalized == "reviewer"
        || normalized.strip_prefix("judge").is_some_and(|suffix| {
            !suffix.is_empty() && suffix.chars().all(|character| character.is_ascii_digit())
        })
        || normalized.strip_prefix("reviewer").is_some_and(|suffix| {
            !suffix.is_empty() && suffix.chars().all(|character| character.is_ascii_digit())
        })
}

pub(crate) fn extract_source(path: &Path) -> Result<ExtractedProfileSource, ProfileSourceIssue> {
    let source_path = path.display().to_string();
    let display_name = path
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| source_path.clone());
    if !path.is_file() {
        return Err(issue(
            &source_path,
            "not-a-file",
            "Choose an Excel workbook or PDF file.",
        ));
    }
    let metadata = fs::metadata(path).map_err(|error| {
        issue(
            &source_path,
            "unreadable",
            &format!("The file could not be inspected: {error}"),
        )
    })?;
    if metadata.len() > MAX_SOURCE_BYTES {
        return Err(issue(
            &source_path,
            "too-large",
            "This source is larger than the current 100 MB safety limit.",
        ));
    }
    let content_hash = hash_file(path).map_err(|error| {
        issue(
            &source_path,
            "unreadable",
            &format!("The file could not be fingerprinted: {error}"),
        )
    })?;
    let extension = path
        .extension()
        .map(|value| value.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();

    match extension.as_str() {
        "pdf" => extract_pdf(
            path,
            source_path,
            display_name,
            metadata.len(),
            content_hash,
        ),
        "xlsx" | "xls" | "xlsb" | "xlsm" | "ods" => extract_workbook(
            path,
            source_path,
            display_name,
            metadata.len(),
            content_hash,
        ),
        _ => Err(issue(
            &source_path,
            "unsupported",
            "Supported profile sources are PDF, XLSX, XLS, XLSB, XLSM, and ODS files.",
        )),
    }
}

fn extract_pdf(
    path: &Path,
    source_path: String,
    display_name: String,
    file_size: u64,
    content_hash: String,
) -> Result<ExtractedProfileSource, ProfileSourceIssue> {
    let document = Document::load(path).map_err(|error| {
        let message = error.to_string();
        let recovery = if message.to_ascii_lowercase().contains("password")
            || message.to_ascii_lowercase().contains("encrypt")
        {
            "The PDF appears to be password protected. Save an unlocked copy and try again."
        } else {
            "The PDF is damaged, unsupported, or password protected."
        };
        issue(&source_path, "protected-or-damaged", recovery)
    })?;
    let pages = document.get_pages().keys().copied().collect::<Vec<_>>();
    let extracted = document.extract_text(&pages).unwrap_or_default();
    let cleaned = normalize_text(&extracted);
    let (extracted_text, truncated) = truncate_chars(&cleaned, MAX_SOURCE_TEXT_CHARS);
    let extraction_status = if extracted_text.is_empty() {
        "ocr-required"
    } else if truncated {
        "partially-readable"
    } else {
        "readable"
    };
    let warning = if extracted_text.is_empty() {
        Some(
            "No machine-readable text was found. A scanned-PDF OCR adapter is required."
                .to_string(),
        )
    } else if truncated {
        Some("The source was truncated to fit Scout's bounded source context.".to_string())
    } else {
        None
    };
    let summary = if extracted_text.is_empty() {
        format!("PDF · {} pages · OCR required", pages.len())
    } else {
        format!(
            "PDF · {} pages · {} readable characters{}",
            pages.len(),
            extracted_text.chars().count(),
            if truncated { " · truncated" } else { "" }
        )
    };

    Ok(ExtractedProfileSource {
        candidate: ProfileSourceCandidate {
            source_path,
            display_name,
            source_type: "pdf".to_string(),
            file_size,
            content_hash,
            extraction_status: extraction_status.to_string(),
            summary,
            sheet_names: Vec::new(),
            warning,
        },
        extracted_text,
        metadata: json!({
            "page_count": pages.len(),
            "truncated": truncated,
            "representation": "extracted-text"
        }),
    })
}

fn extract_workbook(
    path: &Path,
    source_path: String,
    display_name: String,
    file_size: u64,
    content_hash: String,
) -> Result<ExtractedProfileSource, ProfileSourceIssue> {
    let mut workbook = open_workbook_auto(path).map_err(|error| {
        let message = error.to_string();
        let recovery = if message.to_ascii_lowercase().contains("password")
            || message.to_ascii_lowercase().contains("encrypt")
        {
            "The workbook appears to be password protected. Save an unlocked copy and try again."
        } else {
            "The workbook is damaged, password protected, or uses an unsupported Excel feature."
        };
        issue(&source_path, "protected-or-damaged", recovery)
    })?;
    let sheet_names = workbook.sheet_names().to_vec();
    let mut context_sheet_names = sheet_names.clone();
    context_sheet_names.sort_by_key(|name| sheet_context_priority(name));
    let mut output = String::new();
    let mut readable_sheets = 0usize;
    let mut sheet_metadata = Vec::new();
    let mut truncated = sheet_names.len() > MAX_SHEETS;
    let included_sheet_count = context_sheet_names.len().clamp(1, MAX_SHEETS);
    let per_sheet_character_limit =
        (MAX_SOURCE_TEXT_CHARS / included_sheet_count).clamp(2_000, 24_000);

    output.push_str(&format!(
        "Workbook sheets: {}\nProfile-oriented sheets are shown first, then a balanced sample from every other sheet.\n",
        sheet_names.join(", ")
    ));

    for sheet_name in context_sheet_names.iter().take(MAX_SHEETS) {
        let range = match workbook.worksheet_range(sheet_name) {
            Ok(range) => range,
            Err(error) => {
                sheet_metadata.push(json!({
                    "name": sheet_name,
                    "status": "unreadable",
                    "error": error.to_string()
                }));
                continue;
            }
        };
        let height = range.height();
        let width = range.width();
        sheet_metadata.push(json!({
            "name": sheet_name,
            "status": "readable",
            "rows": height,
            "columns": width
        }));
        let mut sheet_output = format!(
            "\n## Sheet: {} ({} rows × {} columns)\n",
            sheet_name, height, width
        );
        let mut sheet_has_content = false;
        let mut sheet_was_truncated = false;
        for (row_index, row) in range.rows().take(MAX_ROWS_PER_SHEET).enumerate() {
            let values = row
                .iter()
                .take(MAX_COLUMNS_PER_SHEET)
                .map(|cell| normalize_cell(&cell.to_string()))
                .collect::<Vec<_>>();
            if values.iter().all(String::is_empty) {
                continue;
            }
            sheet_has_content = true;
            let row_text = format!("R{}:\t{}\n", row_index + 1, values.join("\t"));
            if sheet_output.chars().count() + row_text.chars().count() > per_sheet_character_limit {
                sheet_was_truncated = true;
                break;
            }
            sheet_output.push_str(&row_text);
        }
        if height > MAX_ROWS_PER_SHEET || width > MAX_COLUMNS_PER_SHEET {
            sheet_was_truncated = true;
        }
        if sheet_was_truncated {
            truncated = true;
            sheet_output.push_str(
                "[Additional repetitive or oversized rows from this sheet were omitted.]\n",
            );
        }
        if sheet_has_content {
            readable_sheets += 1;
        }
        let remaining = MAX_SOURCE_TEXT_CHARS.saturating_sub(output.chars().count());
        if remaining == 0 {
            truncated = true;
            break;
        }
        let (bounded_sheet, section_truncated) = truncate_chars(&sheet_output, remaining);
        output.push_str(&bounded_sheet);
        truncated |= section_truncated;
    }

    let (extracted_text, char_truncated) = truncate_chars(&output, MAX_SOURCE_TEXT_CHARS);
    truncated |= char_truncated;
    let extraction_status = if extracted_text.trim().is_empty() {
        "empty"
    } else if truncated {
        "partially-readable"
    } else {
        "readable"
    };
    let warning = if extracted_text.trim().is_empty() {
        Some("No populated worksheet cells were found.".to_string())
    } else if truncated {
        Some(
            "Some workbook rows, columns, or sheets were omitted from Scout's bounded context."
                .to_string(),
        )
    } else {
        None
    };

    Ok(ExtractedProfileSource {
        candidate: ProfileSourceCandidate {
            source_path,
            display_name,
            source_type: "spreadsheet".to_string(),
            file_size,
            content_hash,
            extraction_status: extraction_status.to_string(),
            summary: format!(
                "Workbook · {} sheets · {} populated sheets{}",
                sheet_names.len(),
                readable_sheets,
                if truncated { " · partially read" } else { "" }
            ),
            sheet_names,
            warning,
        },
        extracted_text,
        metadata: json!({
            "sheets": sheet_metadata,
            "truncated": truncated,
            "macros_executed": false,
            "external_links_fetched": false
        }),
    })
}

fn sheet_context_priority(name: &str) -> u8 {
    let normalized = name.to_ascii_lowercase();
    if [
        "rubric",
        "criteria",
        "criterion",
        "scoring",
        "score guide",
        "instruction",
        "guidance",
        "template",
        "method",
    ]
    .iter()
    .any(|keyword| normalized.contains(keyword))
    {
        0
    } else {
        1
    }
}

fn stage_sources(
    app_data_dir: &Path,
    source_pack_id: &str,
    sources: &[ExtractedProfileSource],
) -> Result<Vec<StagedProfileSource>, String> {
    let directory = app_data_dir.join("profile-sources").join(source_pack_id);
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create profile source storage: {error}"))?;
    let mut staged = Vec::new();
    for source in sources {
        let source_id = uuid::Uuid::new_v4().to_string();
        let file_name = safe_file_name(&source.candidate.display_name);
        let managed_path = directory.join(format!("{source_id}-{file_name}"));
        fs::copy(&source.candidate.source_path, &managed_path).map_err(|error| {
            format!(
                "Could not preserve a read-only copy of {}: {error}",
                source.candidate.display_name
            )
        })?;
        staged.push(StagedProfileSource {
            source_id,
            candidate: source.candidate.clone(),
            extracted_text: source.extracted_text.clone(),
            metadata: source.metadata.clone(),
            managed_path,
        });
    }
    Ok(staged)
}

fn build_source_context(sources: &[StagedProfileSource]) -> String {
    let mut context = String::new();
    for (index, source) in sources.iter().enumerate() {
        let section = format!(
            "\n=== SOURCE {} ===\nFile: {}\nType: {}\nExtraction status: {}\nSummary: {}\nMetadata: {}\n\n{}\n=== END SOURCE {} ===\n",
            index + 1,
            source.candidate.display_name,
            source.candidate.source_type,
            source.candidate.extraction_status,
            source.candidate.summary,
            source.metadata,
            source.extracted_text,
            index + 1
        );
        let remaining = MAX_TOTAL_CONTEXT_CHARS.saturating_sub(context.chars().count());
        if remaining == 0 {
            break;
        }
        let (bounded, _) = truncate_chars(&section, remaining);
        context.push_str(&bounded);
    }
    context
}

fn hash_file(path: &Path) -> Result<String, std::io::Error> {
    let mut file = fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn normalize_text(value: &str) -> String {
    value.replace('\0', " ").trim().to_string()
}

fn normalize_cell(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(1_000)
        .collect()
}

fn truncate_chars(value: &str, max: usize) -> (String, bool) {
    let count = value.chars().count();
    if count <= max {
        (value.to_string(), false)
    } else {
        (value.chars().take(max).collect(), true)
    }
}

fn safe_file_name(value: &str) -> String {
    let safe = value
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '_' | ' ') {
                character
            } else {
                '_'
            }
        })
        .collect::<String>();
    let trimmed = safe.trim().trim_start_matches('.').trim();
    if trimmed.is_empty() {
        "source".to_string()
    } else {
        trimmed.chars().take(160).collect()
    }
}

fn issue(source_path: &str, code: &str, message: &str) -> ProfileSourceIssue {
    let display_name = Path::new(source_path)
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| source_path.to_string());
    ProfileSourceIssue {
        source_path: source_path.to_string(),
        display_name,
        code: code.to_string(),
        message: message.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bundled_profile() -> EvaluationProfile {
        serde_json::from_str(include_str!("../resources/default-venture-profile.json"))
            .expect("the bundled profile should deserialize")
    }

    #[test]
    fn bundled_profile_remains_valid_after_schema_expansion() {
        validate_profile(&bundled_profile()).expect("the bundled profile should remain valid");
    }

    #[test]
    fn rejects_dimensions_with_incompatible_scoring_scales() {
        let mut profile = bundled_profile();
        profile.dimensions[1].score_max = 5.0;
        let error = validate_profile(&profile).expect_err("mixed scales must be rejected");
        assert!(error.contains("same score"));
    }

    #[test]
    fn accepts_source_specific_result_fields_without_forcing_standard_commentary() {
        let mut profile = bundled_profile();
        profile.default_output_fields = vec!["score".to_string(), "feedback".to_string()];
        validate_profile(&profile).expect("a source-specific feedback field should be valid");
    }

    #[test]
    fn scout_quality_gate_rejects_placeholder_judges() {
        let mut profile = bundled_profile();
        profile.rubric_name = "Cohort A8 Venture Scoring".to_string();
        profile.rubric_description =
            "Scores the source workbook's market, solution, team, and investment criteria."
                .to_string();
        for judge in &mut profile.judges {
            judge.role_label = "Synthetic cohort evaluator".to_string();
            judge.title = "Venture assessment specialist".to_string();
            judge.firm = "TriEval Synthetic Review Panel".to_string();
            judge.years_experience = "12 years".to_string();
            judge.investment_strategy =
                "Score each criterion using the source anchors.".to_string();
            judge.industry_focus = "Early-stage ventures".to_string();
            judge.authoring_mode = "Scout generated".to_string();
            judge.prompt_override = "Apply this evaluator's distinct review style.".to_string();
        }
        profile.judges[0].name = "Judge 1".to_string();

        let error =
            validate_scout_profile(&profile).expect_err("placeholder judges must not be accepted");
        assert!(error.contains("specific synthetic evaluator persona"));
    }

    #[test]
    fn recoverable_a8_judge_gaps_are_completed_instead_of_discarding_the_profile() {
        let mut profile = bundled_profile();
        profile.judges.truncate(3);
        profile.name = "Untitled evaluation profile".to_string();
        profile.rubric_name = "Untitled rubric".to_string();
        profile.rubric_description.clear();
        profile.judges[0].name = "Fanny Nguyen".to_string();
        profile.judges[1].name = "Scott".to_string();
        profile.judges[2].name = "Hoss".to_string();
        for judge in &mut profile.judges {
            judge.role_label.clear();
            judge.title.clear();
            judge.firm.clear();
            judge.years_experience.clear();
            judge.investment_strategy.clear();
            judge.industry_focus.clear();
            judge.authoring_mode.clear();
            judge.prompt_override.clear();
        }

        complete_recoverable_scout_fields(
            &mut profile,
            "Use score and overall feedback only. If evaluator sheets differ, record the proposed normalization as an assumption.",
            "Source: Cohort 4 - A8 scores.xlsx\nExcerpt:\n## Sheet: Rubrics (10 rows × 5 columns)\n## Sheet: Fanny (52 rows × 12 columns)\n## Sheet: Scott (52 rows × 13 columns)\n## Sheet: Hoss (52 rows × 12 columns)",
        );

        validate_scout_profile(&profile)
            .expect("recoverable A8 profile gaps should be completed locally");
        assert_eq!(
            profile.default_output_fields,
            vec!["score".to_string(), "feedback".to_string()]
        );
        assert_eq!(profile.name, "Cohort 4 A8 scores Evaluation");
        assert!(profile
            .judges
            .iter()
            .all(|judge| !judge.prompt_override.trim().is_empty()));
        assert!(profile
            .judges
            .iter()
            .all(|judge| judge.name.contains("Synthetic Assessor")));
        assert!(profile
            .assumptions
            .iter()
            .any(|assumption| assumption.to_ascii_lowercase().contains("normal")));
    }

    #[test]
    fn workbook_extraction_prioritizes_rubrics_and_samples_every_sheet() {
        let directory =
            std::env::temp_dir().join(format!("trieval-profile-source-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("test directory should exist");
        let workbook_path = directory.join("multi-sheet-rubric.xlsx");
        crate::exports::write_test_balanced_profile_xlsx(&workbook_path);

        let extracted = extract_source(&workbook_path).expect("workbook should be readable");
        let rubric_position = extracted
            .extracted_text
            .find("## Sheet: Rubrics")
            .expect("rubric sheet should be present");
        let first_reviewer_position = extracted
            .extracted_text
            .find("## Sheet: Reviewer One")
            .expect("first reviewer should be sampled");
        assert!(rubric_position < first_reviewer_position);
        assert!(extracted.extracted_text.contains("## Sheet: Reviewer Two"));
        assert!(extracted
            .extracted_text
            .contains("## Sheet: Reviewer Three"));
        assert!(extracted.extracted_text.contains("Solution potential"));

        fs::remove_dir_all(directory).expect("test directory should be removed");
    }

    #[test]
    #[ignore = "requires the private internal configuration, a real workbook, and network access"]
    fn real_cohort_workbook_preserves_scoring_hierarchy_and_evaluators() {
        let source_path = std::env::var("TRIEVAL_PROFILE_SOURCE_FIXTURE")
            .expect("TRIEVAL_PROFILE_SOURCE_FIXTURE must be set");
        let directory =
            std::env::temp_dir().join(format!("trieval-cohort-profile-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("test directory should exist");
        let resource_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("private");
        crate::environment::load_runtime_environment(&directory, Some(&resource_dir))
            .expect("internal configuration should load");
        let state = crate::db::initialize_database(&directory)
            .expect("temporary database should initialize");

        let outcome = create_profile_draft(
            &state,
            &DraftProfileInput {
                name: "Cohort scoring profile".to_string(),
                goal: "Replicate this workbook's evaluation structure. Preserve its grouped rubric hierarchy, every independently scored column, its 1–5 scale, the three evaluator styles, and its comment/feedback output. Do not add evidence, reasoning, or recommendations unless the source explicitly requires them.".to_string(),
                sources: vec![crate::models::ProfileSourceSelection { source_path }],
            },
        )
        .expect("Scout should build a complete cohort profile");

        let profile = outcome.profile;
        let scored_fields = profile
            .dimensions
            .iter()
            .map(|dimension| dimension.subcriteria.len().max(1))
            .sum::<usize>();
        assert_eq!(profile.dimensions.len(), 5);
        assert_eq!(scored_fields, 8);
        assert_eq!(profile.judges.len(), 3);
        assert!(profile
            .dimensions
            .iter()
            .all(|dimension| dimension.score_min == 1.0 && dimension.score_max == 5.0));
        assert_eq!(
            profile.default_output_fields,
            vec!["score".to_string(), "feedback".to_string()]
        );
        validate_scout_profile(&profile).expect("the real Scout profile should pass quality gates");

        drop(state);
        fs::remove_dir_all(directory).expect("test directory should be removed");
    }

    #[test]
    #[ignore = "set TRIEVAL_PROFILE_SOURCE_FIXTURE to an actual Excel or PDF source"]
    fn reads_a_real_profile_source_fixture() {
        let path = std::env::var("TRIEVAL_PROFILE_SOURCE_FIXTURE")
            .expect("TRIEVAL_PROFILE_SOURCE_FIXTURE must be set");
        let extracted = extract_source(Path::new(&path)).expect("fixture should be readable");
        assert!(
            matches!(
                extracted.candidate.extraction_status.as_str(),
                "readable" | "partially-readable"
            ),
            "fixture extraction status was {}",
            extracted.candidate.extraction_status
        );
        assert!(!extracted.extracted_text.trim().is_empty());
    }

    #[test]
    #[ignore = "set TRIEVAL_PROFILE_SOURCE_FIXTURE to the Cohort 4 A8 workbook"]
    fn real_cohort_extraction_keeps_rubric_and_every_evaluator_sheet() {
        let path = std::env::var("TRIEVAL_PROFILE_SOURCE_FIXTURE")
            .expect("TRIEVAL_PROFILE_SOURCE_FIXTURE must be set");
        let extracted = extract_source(Path::new(&path)).expect("workbook should be readable");
        for sheet in ["Rubrics", "Fanny", "Scott", "Hoss"] {
            assert!(
                extracted
                    .extracted_text
                    .contains(&format!("## Sheet: {sheet}")),
                "{sheet} must remain in Scout's bounded context"
            );
        }
        for rubric_heading in [
            "The novelty of the idea",
            "The attractiveness of the market",
            "The potential of the solution",
            "The potential of the team",
            "Overall feeling",
        ] {
            assert!(
                extracted.extracted_text.contains(rubric_heading),
                "{rubric_heading} must remain visible to Scout"
            );
        }
        let rubric_position = extracted
            .extracted_text
            .find("## Sheet: Rubrics")
            .expect("rubric sheet should exist");
        let first_evaluator_position = ["Fanny", "Scott", "Hoss"]
            .iter()
            .filter_map(|sheet| extracted.extracted_text.find(&format!("## Sheet: {sheet}")))
            .min()
            .expect("an evaluator sheet should exist");
        assert!(rubric_position < first_evaluator_position);
    }
}
