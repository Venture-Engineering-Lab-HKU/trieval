use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
};

use lopdf::{
    content::{Content, Operation},
    dictionary, Document, Object, Stream,
};
use serde_json::Value;

use crate::{
    db::AppState,
    models::{ExportData, ExportOutcome},
};

pub fn export_experiment(
    state: &AppState,
    experiment_id: &str,
    format: &str,
    download_directory: &Path,
) -> Result<ExportOutcome, String> {
    if !matches!(format, "xlsx" | "csv" | "json" | "pdf") {
        return Err("That export format is not supported.".to_string());
    }
    let data = state.export_data(experiment_id)?;
    if data.completed_tasks == 0 {
        return Err("This experiment does not have completed results to export.".to_string());
    }
    fs::create_dir_all(download_directory)
        .map_err(|error| format!("Could not access your Downloads folder: {error}"))?;
    let file_name = format!("{}-results.{format}", safe_file_stem(&data.experiment_name));
    let final_path = available_download_path(download_directory, &file_name);
    let temporary_path = download_directory.join(format!(".trieval-{}.tmp", uuid::Uuid::new_v4()));

    let write_result = match format {
        "json" => write_json(&temporary_path, &data),
        "csv" => write_csv(&temporary_path, &data),
        "xlsx" => write_xlsx(&temporary_path, &data),
        "pdf" => write_pdf(&temporary_path, &data),
        _ => unreachable!(),
    };
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temporary_path);
        return Err(error);
    }
    fs::rename(&temporary_path, &final_path)
        .map_err(|error| format!("Could not save the report to Downloads: {error}"))?;
    state.record_export(
        experiment_id,
        format,
        &final_path,
        &data.requested_output_fields,
    )?;
    Ok(ExportOutcome {
        format: format.to_string(),
        file_path: final_path.display().to_string(),
    })
}

fn available_download_path(download_directory: &Path, file_name: &str) -> PathBuf {
    let requested = download_directory.join(file_name);
    if !requested.exists() {
        return requested;
    }

    let path = Path::new(file_name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("trieval-results");
    let extension = path.extension().and_then(|value| value.to_str());
    for copy_number in 2..10_000 {
        let copy_name = match extension {
            Some(extension) => format!("{stem}-{copy_number}.{extension}"),
            None => format!("{stem}-{copy_number}"),
        };
        let candidate = download_directory.join(copy_name);
        if !candidate.exists() {
            return candidate;
        }
    }

    download_directory.join(format!(
        "{stem}-{}.{}",
        uuid::Uuid::new_v4(),
        extension.unwrap_or("report")
    ))
}

fn write_json(path: &Path, data: &ExportData) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(data)
        .map_err(|error| format!("Could not prepare the JSON export: {error}"))?;
    fs::write(path, bytes).map_err(|error| format!("Could not write the JSON export: {error}"))
}

fn write_csv(path: &Path, data: &ExportData) -> Result<(), String> {
    let mut file =
        File::create(path).map_err(|error| format!("Could not create the CSV export: {error}"))?;
    let rows = if is_team_composition_audit(data) {
        team_composition_table(data)
    } else if data.protocol_kind == "blind-a5-a8" {
        blind_review_table(data)
    } else {
        result_table(data)
    };
    for row in rows {
        writeln!(
            file,
            "{}",
            row.iter()
                .map(|value| csv_escape(&value.as_text()))
                .collect::<Vec<_>>()
                .join(",")
        )
        .map_err(|error| format!("Could not write the CSV report: {error}"))?;
    }
    file.flush()
        .map_err(|error| format!("Could not finish the CSV export: {error}"))
}

fn write_xlsx(path: &Path, data: &ExportData) -> Result<(), String> {
    if is_team_composition_audit(data) {
        let summary = team_composition_table(data);
        let people = team_composition_people_table(data);
        let sheets = [
            ("Team audit", sheet_xml(&summary)),
            ("People evidence", sheet_xml(&people)),
        ];
        let files = workbook_files(&sheets);
        return write_store_zip(path, &files);
    }
    let results = if data.protocol_kind == "blind-a5-a8" {
        blind_review_table(data)
    } else {
        result_table(data)
    };
    let sheet_name = if data.protocol_kind == "blind-a5-a8" {
        "Blind review"
    } else {
        "Results"
    };
    let sheets = [(sheet_name, sheet_xml(&results))];
    let files = workbook_files(&sheets);
    write_store_zip(path, &files)
}

#[cfg(test)]
pub(crate) fn write_test_profile_xlsx(path: &Path) {
    let rubric = vec![
        vec![
            Cell::text("Customer evidence rubric"),
            Cell::text("Weight"),
            Cell::text("Low anchor"),
            Cell::text("High anchor"),
        ],
        vec![
            Cell::text("Problem evidence"),
            Cell::number(50.0),
            Cell::text("1: unsupported assertion"),
            Cell::text("5: repeated customer proof with citations"),
        ],
        vec![
            Cell::text("Commercial evidence"),
            Cell::number(50.0),
            Cell::text("1: no commercial signal"),
            Cell::text("5: dated revenue or contract evidence"),
        ],
    ];
    let files = workbook_files(&[("Rubric", sheet_xml(&rubric))]);
    write_store_zip(path, &files).expect("synthetic workbook should save");
}

#[cfg(test)]
pub(crate) fn write_test_balanced_profile_xlsx(path: &Path) {
    let mut reviewer = vec![vec![
        Cell::text("Team"),
        Cell::text("Market gap"),
        Cell::text("Feedback"),
    ]];
    for index in 1..=100 {
        reviewer.push(vec![
            Cell::text(format!("Team {index}")),
            Cell::number(3.0),
            Cell::text("Long evaluator feedback ".repeat(80)),
        ]);
    }
    let compact_reviewer = vec![
        vec![Cell::text("Team"), Cell::text("Market gap")],
        vec![Cell::text("Team 1"), Cell::number(4.0)],
    ];
    let rubric = vec![
        vec![Cell::text("Rubrics"), Cell::text("")],
        vec![Cell::number(1.0), Cell::text("Market gap")],
        vec![
            Cell::text(""),
            Cell::text("Novelty and realism are independently scored."),
        ],
        vec![Cell::number(2.0), Cell::text("Solution potential")],
    ];
    let files = workbook_files(&[
        ("Reviewer One", sheet_xml(&reviewer)),
        ("Reviewer Two", sheet_xml(&compact_reviewer)),
        ("Reviewer Three", sheet_xml(&compact_reviewer)),
        ("Rubrics", sheet_xml(&rubric)),
    ]);
    write_store_zip(path, &files).expect("balanced synthetic workbook should save");
}

fn write_pdf(path: &Path, data: &ExportData) -> Result<(), String> {
    if is_team_composition_audit(data) {
        return write_team_composition_pdf(path, data);
    }
    if data.protocol_kind == "blind-a5-a8" {
        return write_blind_review_pdf(path, data);
    }
    let mut lines = vec![
        "TriEval Experiment Report".to_string(),
        String::new(),
        format!("Experiment: {}", data.experiment_name),
        format!("Status: {}", data.status),
        format!("Profile: {} v{}", data.profile_name, data.profile_version),
        format!(
            "Engine: {} / {}",
            data.engine,
            data.model.as_deref().unwrap_or("model not recorded")
        ),
        format!("Evaluation mode: {}", data.evaluation_mode),
        format!("Document representation: {}", data.document_representation),
        format!("Completed tasks: {}", data.completed_tasks),
        format!("Failed tasks: {}", data.failed_tasks),
        String::new(),
        "Results".to_string(),
    ];
    for row in score_rows(data) {
        lines.push(format!(
            "{} | {} | repetition {} | {} | score {}",
            row.document,
            row.judge,
            row.repetition,
            row.dimension,
            row.score
                .map(|score| format!("{score:.1}"))
                .unwrap_or_else(|| "—".to_string())
        ));
        for (field, value) in row
            .optional_fields
            .iter()
            .filter(|(_, value)| !value.trim().is_empty())
        {
            lines.extend(wrap_text(&format!("{}: {}", title_case(field), value), 92));
        }
        if !row.error.is_empty() {
            lines.extend(wrap_text(&format!("Error: {}", row.error), 92));
        }
        lines.push(String::new());
    }
    create_text_pdf(path, &lines)
}

fn is_team_composition_audit(data: &ExportData) -> bool {
    data.selected_dimensions.len() == 1
        && data.selected_dimensions[0].dimension_id == "team_composition_audit"
}

fn write_team_composition_pdf(path: &Path, data: &ExportData) -> Result<(), String> {
    let mut lines = vec![
        "TriEval Codex Team Composition Audit".to_string(),
        String::new(),
        format!("Experiment: {}", data.experiment_name),
        format!(
            "Engine: {} / {} / medium reasoning",
            data.engine,
            data.model.as_deref().unwrap_or("model not recorded")
        ),
        format!("Document representation: {}", data.document_representation),
        "Protocol: two independent full-page Codex passes; a third fresh-thread adjudication on disagreement.".to_string(),
        "Unknown or unverified team presence is reported as unknown, never zero.".to_string(),
        String::new(),
        "Deck results".to_string(),
    ];

    for task in &data.tasks {
        lines.push(String::new());
        lines.push(format!("{} | status {}", task.document_name, task.status));
        let Some(result) = task.result.as_ref() else {
            if let Some(error) = task.error_message.as_deref() {
                lines.extend(wrap_text(&format!("Error: {error}"), 92));
            }
            continue;
        };
        lines.push(format!(
            "Team page {} (pages {}) | total {} | founding {} | C-suite {} | female-presenting {}",
            value_text(result.get("team_page_status")),
            json_array_text(result.get("team_page_numbers")),
            nullable_number_text(result.get("total_team_member_count")),
            nullable_number_text(result.get("founding_team_count")),
            nullable_number_text(result.get("c_suite_count")),
            nullable_number_text(result.get("female_presenting_team_member_count")),
        ));
        lines.push(format!(
            "Advisor page {} (pages {}) | advisors {} | confidence {} | review required {}",
            value_text(result.get("advisor_page_status")),
            json_array_text(result.get("advisor_page_numbers")),
            nullable_number_text(result.get("advisor_count")),
            value_text(result.get("confidence")),
            value_text(result.get("requires_human_review")),
        ));
        if let Some(reasons) = result.get("review_reasons") {
            lines.extend(wrap_text(
                &format!("Review reasons: {}", json_array_text(Some(reasons))),
                92,
            ));
        }
        for (label, field) in [("Team", "team_members"), ("Advisor", "advisors")] {
            if let Some(people) = result.get(field).and_then(Value::as_array) {
                for person in people {
                    let name = value_text(person.get("name_as_printed"));
                    let title = value_text(person.get("title_as_printed"));
                    let page = nullable_number_text(person.get("page_number"));
                    let category = value_text(person.get("category"));
                    let c_suite = value_text(person.get("c_suite_title"));
                    let female = value_text(person.get("female_presentation"));
                    lines.extend(wrap_text(
                        &format!(
                            "  {label}: {name} | {title} | {category} | C-suite {c_suite} | female presentation {female} | page {page}"
                        ),
                        92,
                    ));
                    lines.extend(wrap_text(
                        &format!("    Evidence: {}", value_text(person.get("evidence"))),
                        92,
                    ));
                }
            }
        }
    }
    create_text_pdf(path, &lines)
}

fn write_blind_review_pdf(path: &Path, data: &ExportData) -> Result<(), String> {
    let rubric_completed = data
        .tasks
        .iter()
        .filter(|task| task.task_kind == "rubric" && task.status == "completed")
        .count();
    let classification_completed = data
        .tasks
        .iter()
        .filter(|task| task.task_kind == "classification" && task.status == "completed")
        .count();
    let pair_count = data
        .tasks
        .iter()
        .filter_map(|task| task.pair_id.as_deref())
        .collect::<std::collections::BTreeSet<_>>()
        .len();
    let mut lines = vec![
        "TriEval AI Blind A5/A8 Review".to_string(),
        String::new(),
        format!("Experiment: {}", data.experiment_name),
        format!("Pairs: {pair_count}"),
        format!("Engine: {} / {} / medium reasoning", data.engine, data.model.as_deref().unwrap_or("model not recorded")),
        format!("Document representation: {}", data.document_representation),
        format!("Rubric tasks sealed: {rubric_completed} of {}", pair_count * 8),
        format!("Score-blind classifications sealed: {classification_completed} of {pair_count}"),
        "Isolation: one fresh thread per rubric; classification received no scores or ground truth.".to_string(),
        String::new(),
        "Pair results".to_string(),
    ];

    let mut pairs = BTreeMap::<String, Vec<&crate::models::EvaluationTaskDetail>>::new();
    for task in &data.tasks {
        if let Some(pair_id) = task.pair_id.as_ref() {
            pairs.entry(pair_id.clone()).or_default().push(task);
        }
    }
    for (pair_id, tasks) in pairs {
        let classification = tasks
            .iter()
            .copied()
            .find(|task| task.task_kind == "classification")
            .and_then(|task| task.result.as_ref());
        let predicted = classification
            .and_then(|result| result.get("guessed_a8_deck_slot"))
            .and_then(Value::as_str)
            .unwrap_or("pending");
        let confidence = classification
            .and_then(|result| result.get("confidence_1to5"))
            .and_then(Value::as_i64)
            .map(|value| value.to_string())
            .unwrap_or_else(|| "-".to_string());
        let confidence_label = classification
            .and_then(|result| result.get("confidence_label"))
            .and_then(Value::as_str)
            .unwrap_or("pending");
        lines.push(String::new());
        lines.push(format!(
            "{pair_id} | predicted A8: {predicted} | confidence: {confidence}/5 ({confidence_label})"
        ));
        for slot in ["X", "Y"] {
            let score = |dimension_id: &str| {
                tasks.iter().copied().find_map(|task| {
                    if task.task_kind != "rubric" || task.blind_slot.as_deref() != Some(slot) {
                        return None;
                    }
                    task.result
                        .as_ref()
                        .and_then(|result| result.get("dimension_results"))
                        .and_then(Value::as_array)
                        .and_then(|dimensions| {
                            dimensions.iter().find(|dimension| {
                                dimension.get("dimension_id").and_then(Value::as_str)
                                    == Some(dimension_id)
                            })
                        })
                        .and_then(|dimension| dimension.get("score"))
                        .and_then(Value::as_f64)
                })
            };
            let show = |value: Option<f64>| {
                value
                    .map(|score| format!("{score:.0}"))
                    .unwrap_or_else(|| "-".to_string())
            };
            lines.push(format!(
                "  Deck {slot}: informational {} | logical {} | presentational {} | overall {}",
                show(score("informational")),
                show(score("logical")),
                show(score("presentational")),
                show(score("overall")),
            ));
        }
        if let Some(rationale) = classification
            .and_then(|result| result.get("rationale"))
            .and_then(Value::as_str)
        {
            lines.extend(wrap_text(&format!("  Rationale: {rationale}"), 92));
        }
    }
    lines.extend([
        String::new(),
        "Ground-truth fields are intentionally absent. Compare only after this export is sealed."
            .to_string(),
    ]);
    create_text_pdf(path, &lines)
}

#[derive(Clone)]
enum Cell {
    Text(String),
    Number(f64),
}

fn blind_review_table(data: &ExportData) -> Vec<Vec<Cell>> {
    let headers = [
        "study_id",
        "rater_id",
        "pair_id",
        "deck_id",
        "deck_slot",
        "informational_1to7",
        "logical_1to7",
        "presentational_1to7",
        "overall_1to7",
        "note_optional",
        "actual_wave",
        "guessed_wave",
        "actual_a8_deck_slot",
        "guessed_a8_deck_slot",
        "prediction_correct",
        "guess_confidence_1to5",
        "guess_confidence_label",
        "pair_status",
        "pair_updated_at",
        "pair_completed_at",
        "exported_at",
    ];
    let mut table = vec![headers.into_iter().map(Cell::text).collect::<Vec<_>>()];
    let mut pairs = BTreeMap::<String, Vec<&crate::models::EvaluationTaskDetail>>::new();
    for task in &data.tasks {
        if let Some(pair_id) = task.pair_id.as_ref() {
            pairs.entry(pair_id.clone()).or_default().push(task);
        }
    }
    let exported_at = chrono::Utc::now().to_rfc3339();
    let rater_id = format!(
        "AI: {} {} medium",
        data.engine,
        data.model.as_deref().unwrap_or("gpt-5.6-terra")
    );

    for (pair_id, tasks) in pairs {
        let classification = tasks
            .iter()
            .copied()
            .find(|task| task.task_kind == "classification");
        let classification_result = classification.and_then(|task| task.result.as_ref());
        let guessed_a8 = classification_result
            .and_then(|result| result.get("guessed_a8_deck_slot"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let confidence = classification_result
            .and_then(|result| result.get("confidence_1to5"))
            .and_then(Value::as_i64);
        let confidence_label = classification_result
            .and_then(|result| result.get("confidence_label"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let complete_rubrics = tasks
            .iter()
            .filter(|task| task.task_kind == "rubric" && task.status == "completed")
            .count();
        let pair_status = if complete_rubrics == 8
            && classification.is_some_and(|task| task.status == "completed")
        {
            "complete"
        } else {
            "incomplete"
        };
        let pair_completed_at = if pair_status == "complete" {
            data.completed_at.as_deref().unwrap_or("")
        } else {
            ""
        };

        for slot in ["X", "Y"] {
            let deck_tasks = tasks
                .iter()
                .copied()
                .filter(|task| {
                    task.task_kind == "rubric" && task.blind_slot.as_deref() == Some(slot)
                })
                .collect::<Vec<_>>();
            let deck_name = deck_tasks
                .first()
                .map(|task| task.document_name.as_str())
                .unwrap_or("");
            let deck_id = deck_name
                .strip_suffix(".pdf")
                .or_else(|| deck_name.strip_suffix(".PDF"))
                .unwrap_or(deck_name);
            let score = |dimension_id: &str| {
                deck_tasks.iter().find_map(|task| {
                    task.result
                        .as_ref()
                        .and_then(|result| result.get("dimension_results"))
                        .and_then(Value::as_array)
                        .and_then(|dimensions| {
                            dimensions.iter().find(|dimension| {
                                dimension.get("dimension_id").and_then(Value::as_str)
                                    == Some(dimension_id)
                            })
                        })
                        .and_then(|dimension| dimension.get("score"))
                        .and_then(Value::as_f64)
                })
            };
            let guessed_wave = if guessed_a8.is_empty() {
                ""
            } else if guessed_a8 == slot {
                "A8"
            } else {
                "A5"
            };
            table.push(vec![
                Cell::text("trieval-blind-official-162-v1"),
                Cell::text(&rater_id),
                Cell::text(&pair_id),
                Cell::text(deck_id),
                Cell::text(slot),
                score("informational")
                    .map(Cell::number)
                    .unwrap_or_else(|| Cell::text("")),
                score("logical")
                    .map(Cell::number)
                    .unwrap_or_else(|| Cell::text("")),
                score("presentational")
                    .map(Cell::number)
                    .unwrap_or_else(|| Cell::text("")),
                score("overall")
                    .map(Cell::number)
                    .unwrap_or_else(|| Cell::text("")),
                Cell::text(""),
                Cell::text(""),
                Cell::text(guessed_wave),
                Cell::text(""),
                Cell::text(guessed_a8),
                Cell::text(""),
                confidence
                    .map(|value| Cell::number(value as f64))
                    .unwrap_or_else(|| Cell::text("")),
                Cell::text(confidence_label),
                Cell::text(pair_status),
                Cell::text(data.completed_at.as_deref().unwrap_or(&data.created_at)),
                Cell::text(pair_completed_at),
                Cell::text(&exported_at),
            ]);
        }
    }
    table
}

fn team_composition_table(data: &ExportData) -> Vec<Vec<Cell>> {
    let headers = [
        "document",
        "task_status",
        "team_page_status",
        "team_page_numbers",
        "total_team_member_count",
        "founding_team_count",
        "team_members_and_titles",
        "founding_team_members_and_titles",
        "c_suite_count",
        "c_suite_members_and_titles",
        "advisor_page_status",
        "advisor_page_numbers",
        "advisor_count",
        "advisors_and_titles",
        "female_presenting_team_member_count",
        "female_presenting_team_members_and_titles",
        "confidence",
        "requires_human_review",
        "review_reasons",
        "verification",
        "source_pages_reviewed",
        "all_pages_reviewed",
        "audit_protocol_version",
        "model",
        "document_representation",
        "notes",
        "error",
    ];
    let mut table = vec![headers.into_iter().map(Cell::text).collect::<Vec<_>>()];
    for task in &data.tasks {
        let result = task.result.as_ref();
        let team_members = result
            .and_then(|value| value.get("team_members"))
            .and_then(Value::as_array);
        let advisors = result
            .and_then(|value| value.get("advisors"))
            .and_then(Value::as_array);
        let verification = result
            .and_then(|value| value.get("verification"))
            .and_then(|value| value.get("agreement"));
        table.push(vec![
            Cell::text(&task.document_name),
            Cell::text(&task.status),
            Cell::text(value_text(
                result.and_then(|value| value.get("team_page_status")),
            )),
            Cell::text(json_array_text(
                result.and_then(|value| value.get("team_page_numbers")),
            )),
            nullable_number_cell(result.and_then(|value| value.get("total_team_member_count"))),
            nullable_number_cell(result.and_then(|value| value.get("founding_team_count"))),
            Cell::text(people_text(team_members, |_| true)),
            Cell::text(people_text(team_members, |person| {
                person
                    .get("founding_team_member")
                    .and_then(Value::as_bool)
                    .unwrap_or(false)
            })),
            nullable_number_cell(result.and_then(|value| value.get("c_suite_count"))),
            Cell::text(people_text(team_members, |person| {
                person
                    .get("c_suite_title")
                    .and_then(Value::as_str)
                    .is_some_and(|value| !value.trim().is_empty())
            })),
            Cell::text(value_text(
                result.and_then(|value| value.get("advisor_page_status")),
            )),
            Cell::text(json_array_text(
                result.and_then(|value| value.get("advisor_page_numbers")),
            )),
            nullable_number_cell(result.and_then(|value| value.get("advisor_count"))),
            Cell::text(people_text(advisors, |_| true)),
            nullable_number_cell(
                result.and_then(|value| value.get("female_presenting_team_member_count")),
            ),
            Cell::text(people_text(team_members, |person| {
                person.get("female_presentation").and_then(Value::as_str) == Some("yes")
            })),
            Cell::text(value_text(result.and_then(|value| value.get("confidence")))),
            Cell::text(value_text(
                result.and_then(|value| value.get("requires_human_review")),
            )),
            Cell::text(json_array_text(
                result.and_then(|value| value.get("review_reasons")),
            )),
            Cell::text(value_text(verification)),
            nullable_number_cell(result.and_then(|value| value.get("source_pages_reviewed"))),
            Cell::text(value_text(
                result.and_then(|value| value.get("all_pages_reviewed")),
            )),
            Cell::text(value_text(
                result.and_then(|value| value.get("audit_protocol_version")),
            )),
            Cell::text(data.model.as_deref().unwrap_or("")),
            Cell::text(&data.document_representation),
            Cell::text(value_text(result.and_then(|value| value.get("notes")))),
            Cell::text(task.error_message.as_deref().unwrap_or("")),
        ]);
    }
    table
}

fn team_composition_people_table(data: &ExportData) -> Vec<Vec<Cell>> {
    let headers = [
        "document",
        "group",
        "name_as_printed",
        "title_as_printed",
        "category",
        "founding_team_member",
        "membership_basis",
        "c_suite_title",
        "female_presentation",
        "female_presentation_basis",
        "page_number",
        "evidence",
        "classification_reason",
        "requires_human_review",
        "verification",
    ];
    let mut table = vec![headers.into_iter().map(Cell::text).collect::<Vec<_>>()];
    for task in &data.tasks {
        let Some(result) = task.result.as_ref() else {
            continue;
        };
        let review = value_text(result.get("requires_human_review"));
        let verification = value_text(
            result
                .get("verification")
                .and_then(|value| value.get("agreement")),
        );
        for (group, field) in [("team", "team_members"), ("advisor", "advisors")] {
            let Some(people) = result.get(field).and_then(Value::as_array) else {
                continue;
            };
            for person in people {
                table.push(vec![
                    Cell::text(&task.document_name),
                    Cell::text(group),
                    Cell::text(value_text(person.get("name_as_printed"))),
                    Cell::text(value_text(person.get("title_as_printed"))),
                    Cell::text(value_text(person.get("category"))),
                    Cell::text(value_text(person.get("founding_team_member"))),
                    Cell::text(value_text(person.get("membership_basis"))),
                    Cell::text(value_text(person.get("c_suite_title"))),
                    Cell::text(value_text(person.get("female_presentation"))),
                    Cell::text(value_text(person.get("female_presentation_basis"))),
                    nullable_number_cell(person.get("page_number")),
                    Cell::text(value_text(person.get("evidence"))),
                    Cell::text(value_text(person.get("classification_reason"))),
                    Cell::text(&review),
                    Cell::text(&verification),
                ]);
            }
        }
    }
    table
}

fn nullable_number_cell(value: Option<&Value>) -> Cell {
    value
        .and_then(Value::as_f64)
        .map(Cell::number)
        .unwrap_or_else(|| Cell::text(""))
}

fn nullable_number_text(value: Option<&Value>) -> String {
    value
        .and_then(Value::as_i64)
        .map(|number| number.to_string())
        .unwrap_or_else(|| "unknown".to_string())
}

fn json_array_text(value: Option<&Value>) -> String {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|item| value_text(Some(item)))
                .collect::<Vec<_>>()
                .join("; ")
        })
        .unwrap_or_default()
}

fn people_text<F>(people: Option<&Vec<Value>>, include: F) -> String
where
    F: Fn(&Value) -> bool,
{
    people
        .into_iter()
        .flatten()
        .filter(|person| include(person))
        .map(|person| {
            let name = value_text(person.get("name_as_printed"));
            let title = value_text(person.get("title_as_printed"));
            if title.trim().is_empty() {
                name
            } else {
                format!("{name} — {title}")
            }
        })
        .collect::<Vec<_>>()
        .join("; ")
}

impl Cell {
    fn text(value: impl Into<String>) -> Self {
        Self::Text(value.into())
    }

    fn number(value: f64) -> Self {
        Self::Number(value)
    }

    fn as_text(&self) -> String {
        match self {
            Self::Text(value) => value.clone(),
            Self::Number(value) => value.to_string(),
        }
    }
}

#[derive(Default)]
struct ResultGroup {
    document: String,
    judge: String,
    repetition: i64,
    status: String,
    errors: Vec<String>,
    dimensions: BTreeMap<String, Value>,
    document_fields: BTreeMap<String, Vec<String>>,
}

fn result_table(data: &ExportData) -> Vec<Vec<Cell>> {
    let mut header = vec![
        Cell::text("Document"),
        Cell::text("Judge"),
        Cell::text("Repetition"),
    ];
    for dimension in &data.selected_dimensions {
        if dimension.subcriteria.is_empty() {
            header.push(Cell::text(&dimension.name));
        } else {
            for subcriterion in &dimension.subcriteria {
                header.push(Cell::text(format!(
                    "{} — {}",
                    dimension.name, subcriterion.name
                )));
            }
        }
    }
    for field in data
        .requested_output_fields
        .iter()
        .filter(|field| field.as_str() != "score")
    {
        if crate::profile_sources::is_dimension_output_field(field) {
            for dimension in &data.selected_dimensions {
                header.push(Cell::text(format!(
                    "{} — {}",
                    dimension.name,
                    title_case(field)
                )));
            }
        } else {
            header.push(Cell::text(title_case(field)));
        }
    }
    header.extend([
        Cell::text("Overall score"),
        Cell::text("Status"),
        Cell::text("Error"),
    ]);

    let mut table = vec![header];
    for group in result_groups(data).into_values() {
        let mut row = vec![
            Cell::text(group.document.clone()),
            Cell::text(group.judge.clone()),
            Cell::number(group.repetition as f64),
        ];
        for dimension in &data.selected_dimensions {
            let result = group.dimensions.get(&dimension.dimension_id);
            if dimension.subcriteria.is_empty() {
                row.push(
                    result
                        .and_then(|value| value.get("score"))
                        .and_then(Value::as_f64)
                        .map(Cell::number)
                        .unwrap_or_else(|| Cell::text("")),
                );
            } else {
                let subcriterion_results = result
                    .and_then(|value| value.get("subcriterion_results"))
                    .and_then(Value::as_array);
                for subcriterion in &dimension.subcriteria {
                    row.push(
                        subcriterion_results
                            .and_then(|results| {
                                results.iter().find(|value| {
                                    value.get("subcriterion_id").and_then(Value::as_str)
                                        == Some(subcriterion.subcriterion_id.as_str())
                                })
                            })
                            .and_then(|value| value.get("score"))
                            .and_then(Value::as_f64)
                            .map(Cell::number)
                            .unwrap_or_else(|| Cell::text("")),
                    );
                }
            }
        }
        for field in data
            .requested_output_fields
            .iter()
            .filter(|field| field.as_str() != "score")
        {
            if crate::profile_sources::is_dimension_output_field(field) {
                for dimension in &data.selected_dimensions {
                    row.push(Cell::text(value_text(
                        group
                            .dimensions
                            .get(&dimension.dimension_id)
                            .and_then(|value| value.get(field)),
                    )));
                }
            } else {
                row.push(Cell::text(
                    group
                        .document_fields
                        .get(field)
                        .map(|values| values.join("\n"))
                        .unwrap_or_default(),
                ));
            }
        }
        row.push(
            overall_score(data, &group)
                .map(Cell::number)
                .unwrap_or_else(|| Cell::text("")),
        );
        row.push(Cell::text(group.status));
        row.push(Cell::text(group.errors.join(" ")));
        table.push(row);
    }
    table
}

fn result_groups(data: &ExportData) -> BTreeMap<(String, String, i64), ResultGroup> {
    let mut groups = BTreeMap::new();
    for task in &data.tasks {
        let key = (
            task.document_id.clone(),
            task.judge_id.clone(),
            task.repetition,
        );
        let group = groups.entry(key).or_insert_with(|| ResultGroup {
            document: task.document_name.clone(),
            judge: task.judge_name.clone(),
            repetition: task.repetition,
            status: "completed".to_string(),
            ..ResultGroup::default()
        });
        if task.status != "completed" {
            group.status = task.status.clone();
        }
        if let Some(error) = task
            .error_message
            .as_deref()
            .filter(|error| !error.trim().is_empty())
        {
            group.errors.push(error.to_string());
        }
        if let Some(result) = &task.result {
            for field in data.requested_output_fields.iter().filter(|field| {
                field.as_str() != "score"
                    && !crate::profile_sources::is_dimension_output_field(field.as_str())
            }) {
                if let Some(value) = result
                    .get(field)
                    .and_then(Value::as_str)
                    .filter(|value| !value.trim().is_empty())
                {
                    let values = group.document_fields.entry(field.clone()).or_default();
                    if !values.iter().any(|existing| existing == value) {
                        values.push(value.to_string());
                    }
                }
            }
        }
        if let Some(dimensions) = task
            .result
            .as_ref()
            .and_then(|result| result.get("dimension_results"))
            .and_then(Value::as_array)
        {
            for dimension in dimensions {
                if let Some(dimension_id) = dimension.get("dimension_id").and_then(Value::as_str) {
                    group
                        .dimensions
                        .insert(dimension_id.to_string(), dimension.clone());
                }
            }
        }
    }
    groups
}

fn overall_score(data: &ExportData, group: &ResultGroup) -> Option<f64> {
    let mut weighted_score = 0.0;
    let mut total_weight = 0.0;
    for dimension in &data.selected_dimensions {
        let score = group
            .dimensions
            .get(&dimension.dimension_id)
            .and_then(|value| value.get("score"))
            .and_then(Value::as_f64);
        if let Some(score) = score {
            weighted_score += score * dimension.weight;
            total_weight += dimension.weight;
        }
    }
    (total_weight > 0.0).then_some(weighted_score / total_weight)
}

fn title_case(value: &str) -> String {
    let mut title = String::new();
    for (index, word) in value
        .split(['_', '-'])
        .filter(|word| !word.is_empty())
        .enumerate()
    {
        if index > 0 {
            title.push(' ');
        }
        let mut characters = word.chars();
        if let Some(first) = characters.next() {
            title.extend(first.to_uppercase());
            title.push_str(characters.as_str());
        }
    }
    title
}

#[derive(Clone)]
struct ScoreRow {
    document: String,
    judge: String,
    repetition: i64,
    dimension: String,
    score: Option<f64>,
    optional_fields: Vec<(String, String)>,
    error: String,
}

fn score_rows(data: &ExportData) -> Vec<ScoreRow> {
    let mut rows = Vec::new();
    for task in &data.tasks {
        let Some(result) = &task.result else {
            rows.push(ScoreRow {
                document: task.document_name.clone(),
                judge: task.judge_name.clone(),
                repetition: task.repetition,
                dimension: task
                    .dimension_ids
                    .iter()
                    .map(|dimension_id| {
                        data.selected_dimensions
                            .iter()
                            .find(|dimension| &dimension.dimension_id == dimension_id)
                            .map(|dimension| dimension.name.as_str())
                            .unwrap_or(dimension_id)
                    })
                    .collect::<Vec<_>>()
                    .join("; "),
                score: None,
                optional_fields: Vec::new(),
                error: task.error_message.clone().unwrap_or_default(),
            });
            continue;
        };
        if let Some(dimensions) = result.get("dimension_results").and_then(Value::as_array) {
            for dimension in dimensions {
                let dimension_id = dimension
                    .get("dimension_id")
                    .and_then(Value::as_str)
                    .unwrap_or("unknown");
                let definition = data
                    .selected_dimensions
                    .iter()
                    .find(|candidate| candidate.dimension_id == dimension_id);
                let subcriterion_results = dimension
                    .get("subcriterion_results")
                    .and_then(Value::as_array);
                if definition.is_some_and(|definition| !definition.subcriteria.is_empty()) {
                    for subcriterion in definition
                        .map(|definition| definition.subcriteria.as_slice())
                        .unwrap_or_default()
                    {
                        let score = subcriterion_results
                            .and_then(|results| {
                                results.iter().find(|value| {
                                    value.get("subcriterion_id").and_then(Value::as_str)
                                        == Some(subcriterion.subcriterion_id.as_str())
                                })
                            })
                            .and_then(|value| value.get("score"))
                            .and_then(Value::as_f64);
                        rows.push(ScoreRow {
                            document: task.document_name.clone(),
                            judge: task.judge_name.clone(),
                            repetition: task.repetition,
                            dimension: format!(
                                "{} — {}",
                                definition
                                    .map(|definition| definition.name.as_str())
                                    .unwrap_or(dimension_id),
                                subcriterion.name
                            ),
                            score,
                            optional_fields: optional_field_values(data, result, dimension),
                            error: task.error_message.clone().unwrap_or_default(),
                        });
                    }
                } else {
                    rows.push(ScoreRow {
                        document: task.document_name.clone(),
                        judge: task.judge_name.clone(),
                        repetition: task.repetition,
                        dimension: definition
                            .map(|definition| definition.name.clone())
                            .unwrap_or_else(|| dimension_id.to_string()),
                        score: dimension.get("score").and_then(Value::as_f64),
                        optional_fields: optional_field_values(data, result, dimension),
                        error: task.error_message.clone().unwrap_or_default(),
                    });
                }
            }
        }
    }
    rows
}

fn optional_field_values(
    data: &ExportData,
    result: &Value,
    dimension: &Value,
) -> Vec<(String, String)> {
    data.requested_output_fields
        .iter()
        .filter(|field| field.as_str() != "score")
        .map(|field| {
            let value = if crate::profile_sources::is_dimension_output_field(field) {
                dimension.get(field)
            } else {
                result.get(field)
            };
            (field.clone(), value_text(value))
        })
        .collect()
}

fn value_text(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Null) => String::new(),
        Some(value) => value.to_string(),
        None => String::new(),
    }
}

fn sheet_xml(rows: &[Vec<Cell>]) -> String {
    let mut xml = String::from(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>"#,
    );
    for (row_index, row) in rows.iter().enumerate() {
        xml.push_str(&format!(r#"<row r="{}">"#, row_index + 1));
        for (column_index, cell) in row.iter().enumerate() {
            let reference = format!("{}{}", excel_column(column_index + 1), row_index + 1);
            match cell {
                Cell::Text(value) => {
                    xml.push_str(&format!(
                        r#"<c r="{reference}" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c>"#,
                        xml_escape(value)
                    ));
                }
                Cell::Number(value) => {
                    xml.push_str(&format!(r#"<c r="{reference}"><v>{value}</v></c>"#));
                }
            }
        }
        xml.push_str("</row>");
    }
    xml.push_str("</sheetData></worksheet>");
    xml
}

fn workbook_files(sheets: &[(&str, String)]) -> Vec<(String, Vec<u8>)> {
    let content_types = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>{}</Types>"#,
        (1..=sheets.len())
            .map(|index| format!(r#"<Override PartName="/xl/worksheets/sheet{index}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>"#))
            .collect::<String>()
    );
    let root_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#;
    let workbook = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>{}</sheets></workbook>"#,
        sheets
            .iter()
            .enumerate()
            .map(|(index, (name, _))| format!(
                r#"<sheet name="{}" sheetId="{}" r:id="rId{}"/>"#,
                xml_escape(name),
                index + 1,
                index + 1
            ))
            .collect::<String>()
    );
    let workbook_rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{}</Relationships>"#,
        (1..=sheets.len())
            .map(|index| format!(r#"<Relationship Id="rId{index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{index}.xml"/>"#))
            .collect::<String>()
    );
    let mut files = vec![
        (
            "[Content_Types].xml".to_string(),
            content_types.into_bytes(),
        ),
        ("_rels/.rels".to_string(), root_rels.as_bytes().to_vec()),
        ("xl/workbook.xml".to_string(), workbook.into_bytes()),
        (
            "xl/_rels/workbook.xml.rels".to_string(),
            workbook_rels.into_bytes(),
        ),
    ];
    for (index, (_, xml)) in sheets.iter().enumerate() {
        files.push((
            format!("xl/worksheets/sheet{}.xml", index + 1),
            xml.as_bytes().to_vec(),
        ));
    }
    files
}

fn write_store_zip(path: &Path, files: &[(String, Vec<u8>)]) -> Result<(), String> {
    let mut output = Vec::new();
    let mut entries = Vec::new();
    for (name, data) in files {
        let offset = output.len() as u32;
        let crc = crc32(data);
        write_u32(&mut output, 0x04034b50);
        write_u16(&mut output, 20);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u32(&mut output, crc);
        write_u32(&mut output, data.len() as u32);
        write_u32(&mut output, data.len() as u32);
        write_u16(&mut output, name.len() as u16);
        write_u16(&mut output, 0);
        output.extend_from_slice(name.as_bytes());
        output.extend_from_slice(data);
        entries.push((name, data.len() as u32, crc, offset));
    }
    let central_offset = output.len() as u32;
    for (name, size, crc, offset) in &entries {
        write_u32(&mut output, 0x02014b50);
        write_u16(&mut output, 20);
        write_u16(&mut output, 20);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u32(&mut output, *crc);
        write_u32(&mut output, *size);
        write_u32(&mut output, *size);
        write_u16(&mut output, name.len() as u16);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u16(&mut output, 0);
        write_u32(&mut output, 0);
        write_u32(&mut output, *offset);
        output.extend_from_slice(name.as_bytes());
    }
    let central_size = output.len() as u32 - central_offset;
    write_u32(&mut output, 0x06054b50);
    write_u16(&mut output, 0);
    write_u16(&mut output, 0);
    write_u16(&mut output, entries.len() as u16);
    write_u16(&mut output, entries.len() as u16);
    write_u32(&mut output, central_size);
    write_u32(&mut output, central_offset);
    write_u16(&mut output, 0);
    fs::write(path, output).map_err(|error| format!("Could not write the Excel export: {error}"))
}

fn create_text_pdf(path: &Path, lines: &[String]) -> Result<(), String> {
    let mut document = Document::with_version("1.5");
    let pages_id = document.new_object_id();
    let font_id = document.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });
    let mut page_ids = Vec::new();
    for page_lines in lines.chunks(48) {
        let mut operations = vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 10.into()]),
            Operation::new("Td", vec![48.into(), 790.into()]),
        ];
        for (index, line) in page_lines.iter().enumerate() {
            if index > 0 {
                operations.push(Operation::new("Td", vec![0.into(), (-15).into()]));
            }
            operations.push(Operation::new(
                "Tj",
                vec![Object::string_literal(ascii_safe(line))],
            ));
        }
        operations.push(Operation::new("ET", vec![]));
        let content = Content { operations }
            .encode()
            .map_err(|error| format!("Could not encode the PDF report: {error}"))?;
        let content_id = document.add_object(Stream::new(dictionary! {}, content));
        let page_id = document.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
            "Resources" => dictionary! {
                "Font" => dictionary! { "F1" => font_id },
            },
            "Contents" => content_id,
        });
        page_ids.push(page_id);
    }
    document.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => page_ids.iter().copied().map(Object::Reference).collect::<Vec<_>>(),
            "Count" => page_ids.len() as i64,
        }),
    );
    let catalog_id = document.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    document.trailer.set("Root", catalog_id);
    document.compress();
    document
        .save(path)
        .map_err(|error| format!("Could not write the PDF summary: {error}"))?;
    Ok(())
}

fn wrap_text(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        if !current.is_empty() && current.len() + word.len() + 1 > width {
            lines.push(current);
            current = String::new();
        }
        if !current.is_empty() {
            current.push(' ');
        }
        current.push_str(word);
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

fn safe_file_stem(value: &str) -> String {
    let stem = value
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() {
                character.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>();
    let compact = stem
        .split('-')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if compact.is_empty() {
        "trieval-experiment".to_string()
    } else {
        compact.chars().take(80).collect()
    }
}

fn csv_escape(value: &str) -> String {
    let cleaned = value.replace('\0', "");
    if cleaned.contains([',', '"', '\r', '\n']) {
        format!("\"{}\"", cleaned.replace('"', "\"\""))
    } else {
        cleaned
    }
}

fn xml_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
        .replace('\0', "")
}

fn excel_column(mut index: usize) -> String {
    let mut column = String::new();
    while index > 0 {
        index -= 1;
        column.insert(0, (b'A' + (index % 26) as u8) as char);
        index /= 26;
    }
    column
}

fn ascii_safe(value: &str) -> String {
    value
        .chars()
        .map(|character| {
            if character.is_ascii() && !character.is_control() {
                character
            } else if character.is_whitespace() {
                ' '
            } else {
                '?'
            }
        })
        .collect()
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xffff_ffff_u32;
    for byte in data {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            let mask = if crc & 1 == 1 { 0xedb8_8320 } else { 0 };
            crc = (crc >> 1) ^ mask;
        }
    }
    !crc
}

fn write_u16(output: &mut Vec<u8>, value: u16) {
    output.extend_from_slice(&value.to_le_bytes());
}

fn write_u32(output: &mut Vec<u8>, value: u32) {
    output.extend_from_slice(&value.to_le_bytes());
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{EvaluationTaskDetail, ExportDimension, ExportSubcriterion};
    use serde_json::json;

    fn export_fixture() -> ExportData {
        ExportData {
            experiment_id: "experiment-1".to_string(),
            experiment_name: "Evidence test".to_string(),
            status: "completed".to_string(),
            profile_name: "Venture Pitch Review".to_string(),
            profile_version: 1,
            engine: "Codex".to_string(),
            model: Some("gpt-test".to_string()),
            evaluation_mode: "efficient".to_string(),
            document_representation: "extracted-text".to_string(),
            protocol_kind: "standard".to_string(),
            selected_dimensions: vec![ExportDimension {
                dimension_id: "evidence_traction".to_string(),
                name: "Evidence & Traction".to_string(),
                weight: 100.0,
                subcriteria: Vec::new(),
            }],
            selected_judges: vec!["Lina".to_string()],
            repetitions: 1,
            requested_output_fields: vec!["score".to_string(), "evidence".to_string()],
            completed_tasks: 1,
            failed_tasks: 0,
            created_at: "2026-07-28T00:00:00Z".to_string(),
            completed_at: Some("2026-07-28T00:01:00Z".to_string()),
            tasks: vec![EvaluationTaskDetail {
                task_id: "task-1".to_string(),
                document_id: "document-1".to_string(),
                document_name: "Company.pdf".to_string(),
                judge_id: "data_metrics".to_string(),
                judge_name: "Lina".to_string(),
                dimension_ids: vec!["evidence_traction".to_string()],
                repetition: 1,
                status: "completed".to_string(),
                attempt_count: 1,
                progress_message: Some("Completed".to_string()),
                error_message: None,
                result: Some(json!({
                    "document_id": "document-1",
                    "judge_id": "data_metrics",
                    "repetition": 1,
                    "dimension_results": [{
                        "dimension_id": "evidence_traction",
                        "score": 7.2,
                        "subcriterion_results": [],
                        "evidence": "Twelve paying customers."
                    }],
                    "overall_score": 7.2
                })),
                engine_metadata: Some(json!({ "model": "gpt-test" })),
                task_kind: "rubric".to_string(),
                phase: 1,
                pair_id: None,
                blind_slot: None,
            }],
        }
    }

    fn team_export_fixture() -> ExportData {
        let mut data = export_fixture();
        data.experiment_name = "Team evidence audit".to_string();
        data.profile_name = "Team Composition Audit".to_string();
        data.evaluation_mode = "detailed".to_string();
        data.document_representation = "ordered-rendered-pages-plus-extracted-text".to_string();
        data.selected_dimensions = vec![ExportDimension {
            dimension_id: "team_composition_audit".to_string(),
            name: "Team Composition Audit".to_string(),
            weight: 100.0,
            subcriteria: Vec::new(),
        }];
        data.selected_judges = vec!["Codex Team Auditor".to_string()];
        data.requested_output_fields = vec!["score".to_string()];
        data.tasks[0].judge_id = "codex_team_auditor".to_string();
        data.tasks[0].judge_name = "Codex Team Auditor".to_string();
        data.tasks[0].dimension_ids = vec!["team_composition_audit".to_string()];
        data.tasks[0].result = Some(json!({
            "audit_protocol_version": "team-composition-codex-v1",
            "document_id": "document-1",
            "document_name": "Company.pdf",
            "source_pages_reviewed": 8,
            "all_pages_reviewed": true,
            "team_page_status": "present",
            "team_page_numbers": [6],
            "advisor_page_status": "present",
            "advisor_page_numbers": [7],
            "total_team_member_count": 2,
            "founding_team_count": 1,
            "c_suite_count": 1,
            "advisor_count": 1,
            "female_presenting_team_member_count": 1,
            "team_members": [
                {
                    "name_as_printed": "Ada Lee",
                    "title_as_printed": "Co-Founder & CEO",
                    "category": "co-founder",
                    "founding_team_member": true,
                    "membership_basis": "explicit-founder-title",
                    "c_suite_title": "CEO",
                    "female_presentation": "yes",
                    "female_presentation_basis": "visible-presentation",
                    "page_number": 6,
                    "evidence": "Ada Lee — Co-Founder & CEO",
                    "classification_reason": "Explicit startup title."
                },
                {
                    "name_as_printed": "Ben Wong",
                    "title_as_printed": "Engineering Lead",
                    "category": "team-member",
                    "founding_team_member": false,
                    "membership_basis": "team-page-placement",
                    "c_suite_title": null,
                    "female_presentation": "no",
                    "female_presentation_basis": "visible-presentation",
                    "page_number": 6,
                    "evidence": "Ben Wong — Engineering Lead",
                    "classification_reason": "Listed on the team page."
                }
            ],
            "advisors": [{
                "name_as_printed": "Cara Ng",
                "title_as_printed": "Advisor; CEO at OtherCo",
                "category": "advisor",
                "founding_team_member": false,
                "membership_basis": "explicit-advisor-title",
                "c_suite_title": null,
                "female_presentation": "yes",
                "female_presentation_basis": "visible-presentation",
                "page_number": 7,
                "evidence": "Cara Ng — Advisor",
                "classification_reason": "Advisor only."
            }],
            "confidence": "medium",
            "requires_human_review": true,
            "review_reasons": ["Independent passes disagreed."],
            "notes": "Review page 7.",
            "verification": {
                "agreement": "adjudicated-disagreement",
                "independentPasses": 2,
                "adjudicationPasses": 1,
                "coreFieldsMatchedBeforeAdjudication": false
            }
        }));
        data
    }

    #[test]
    fn creates_valid_excel_zip_and_pdf_files() {
        let directory =
            std::env::temp_dir().join(format!("trieval-export-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("test directory should exist");
        let xlsx = directory.join("report.xlsx");
        write_xlsx(&xlsx, &export_fixture()).expect("xlsx should save");
        let bytes = fs::read(&xlsx).expect("xlsx should read");
        assert_eq!(&bytes[..4], b"PK\x03\x04");
        assert!(bytes
            .windows(b"Results".len())
            .any(|window| window == b"Results"));
        assert!(!bytes
            .windows(b"Experiment Configuration".len())
            .any(|window| window == b"Experiment Configuration"));

        let pdf = directory.join("report.pdf");
        write_pdf(&pdf, &export_fixture()).expect("pdf should save");
        Document::load(&pdf).expect("generated PDF should open");
        fs::remove_dir_all(directory).expect("test directory should be removed");
    }

    #[test]
    fn csv_matches_standard_unquoted_headers_and_quotes_only_when_required() {
        assert_eq!(csv_escape("study_id"), "study_id");
        assert_eq!(
            csv_escape("AI: Codex gpt-5.6-terra medium"),
            "AI: Codex gpt-5.6-terra medium"
        );
        assert_eq!(csv_escape("evidence, rationale"), "\"evidence, rationale\"");
        assert_eq!(csv_escape("quoted \"text\""), "\"quoted \"\"text\"\"\"");
    }

    #[test]
    fn result_table_uses_profile_hierarchy_and_only_requested_fields() {
        let mut data = export_fixture();
        data.requested_output_fields = vec!["score".to_string(), "feedback".to_string()];
        data.selected_dimensions[0].subcriteria = vec![
            ExportSubcriterion {
                subcriterion_id: "novelty".to_string(),
                name: "Novelty".to_string(),
            },
            ExportSubcriterion {
                subcriterion_id: "realism".to_string(),
                name: "Realism".to_string(),
            },
        ];
        data.tasks[0].result = Some(json!({
            "document_id": "document-1",
            "judge_id": "data_metrics",
            "repetition": 1,
            "dimension_results": [{
                "dimension_id": "evidence_traction",
                "score": 6.5,
                "subcriterion_results": [
                    { "subcriterion_id": "novelty", "score": 7.0 },
                    { "subcriterion_id": "realism", "score": 6.0 }
                ]
            }],
            "overall_score": 6.5,
            "feedback": "Promising, but validate willingness to pay."
        }));

        let table = result_table(&data);
        let header = table[0].iter().map(Cell::as_text).collect::<Vec<_>>();
        assert!(header.contains(&"Evidence & Traction — Novelty".to_string()));
        assert!(header.contains(&"Evidence & Traction — Realism".to_string()));
        assert!(!header.contains(&"Evidence & Traction — Evidence".to_string()));
        assert!(header.contains(&"Feedback".to_string()));
        assert!(!header.contains(&"Evidence & Traction — Feedback".to_string()));
        assert_eq!(table[1][3].as_text(), "7");
        assert_eq!(table[1][4].as_text(), "6");
        assert_eq!(
            table[1][5].as_text(),
            "Promising, but validate willingness to pay."
        );
    }

    #[test]
    fn team_audit_exports_summary_and_person_level_evidence_without_scores() {
        let data = team_export_fixture();
        let summary = team_composition_table(&data);
        let headers = summary[0].iter().map(Cell::as_text).collect::<Vec<_>>();
        assert!(headers.contains(&"founding_team_count".to_string()));
        assert!(headers.contains(&"c_suite_members_and_titles".to_string()));
        assert!(headers.contains(&"female_presenting_team_members_and_titles".to_string()));
        assert!(!headers.contains(&"Overall score".to_string()));
        assert!(summary[1]
            .iter()
            .map(Cell::as_text)
            .any(|value| value.contains("Ada Lee — Co-Founder & CEO")));

        let people = team_composition_people_table(&data);
        assert_eq!(people.len(), 4);
        let advisor = people
            .iter()
            .find(|row| row.iter().any(|cell| cell.as_text() == "Cara Ng"))
            .expect("advisor row should be exported");
        assert_eq!(advisor[7].as_text(), "");

        let directory =
            std::env::temp_dir().join(format!("trieval-team-export-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("test directory should exist");
        let xlsx = directory.join("team.xlsx");
        write_xlsx(&xlsx, &data).expect("team workbook should save");
        let bytes = fs::read(&xlsx).expect("team workbook should read");
        assert!(bytes
            .windows(b"People evidence".len())
            .any(|window| window == b"People evidence"));
        let pdf = directory.join("team.pdf");
        write_pdf(&pdf, &data).expect("team PDF should save");
        Document::load(&pdf).expect("team PDF should open");
        fs::remove_dir_all(directory).expect("test directory should be removed");
    }

    #[test]
    fn preserves_existing_downloads_instead_of_overwriting_them() {
        let directory =
            std::env::temp_dir().join(format!("trieval-download-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("test directory should exist");
        fs::write(directory.join("evidence-results.xlsx"), b"existing")
            .expect("existing report should save");

        assert_eq!(
            available_download_path(&directory, "evidence-results.xlsx"),
            directory.join("evidence-results-2.xlsx")
        );

        fs::remove_dir_all(directory).expect("test directory should be removed");
    }
}
