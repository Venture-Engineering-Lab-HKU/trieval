use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::representation::RepresentationArtifact;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSelection {
    pub source_path: String,
    pub source_type: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentCandidate {
    pub source_path: String,
    pub source_type: String,
    pub display_name: String,
    pub file_size: u64,
    pub page_count: u64,
    pub content_hash: String,
    pub validation_status: String,
    pub warning: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentIssue {
    pub source_path: String,
    pub display_name: String,
    pub code: String,
    pub message: String,
}

impl DocumentIssue {
    pub fn new(
        source_path: impl Into<String>,
        code: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        let source_path = source_path.into();
        let display_name = std::path::Path::new(&source_path)
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| source_path.clone());

        Self {
            source_path,
            display_name,
            code: code.into(),
            message: message.into(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentInspection {
    pub documents: Vec<DocumentCandidate>,
    pub issues: Vec<DocumentIssue>,
    pub discovered_count: usize,
    pub ready_count: usize,
    pub duplicate_count: usize,
    pub rejected_count: usize,
}

impl DocumentInspection {
    pub fn empty() -> Self {
        Self::new(Vec::new(), Vec::new())
    }

    pub fn new(documents: Vec<DocumentCandidate>, issues: Vec<DocumentIssue>) -> Self {
        let ready_count = documents
            .iter()
            .filter(|document| document.validation_status == "ready")
            .count();
        let duplicate_count = documents
            .iter()
            .filter(|document| document.validation_status == "duplicate")
            .count();
        let rejected_count = issues.len();

        Self {
            discovered_count: documents.len() + rejected_count,
            documents,
            issues,
            ready_count,
            duplicate_count,
            rejected_count,
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateExperimentInput {
    pub name: String,
    pub profile_version_id: String,
    pub execution_engine: String,
    pub source_type: String,
    pub output_formats: Vec<String>,
    pub documents: Vec<DocumentSelection>,
    pub selected_dimension_ids: Vec<String>,
    pub selected_judge_ids: Vec<String>,
    pub repetitions: i64,
    pub evaluation_mode: String,
    pub requested_output_fields: Vec<String>,
    pub custom_output_instruction: Option<String>,
    pub concurrency: i64,
    #[serde(default)]
    pub document_representation: Option<String>,
    #[serde(default = "default_protocol_kind")]
    pub protocol_kind: String,
}

fn default_protocol_kind() -> String {
    "standard".to_string()
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct EvaluationProfile {
    pub profile_id: String,
    pub name: String,
    pub purpose: String,
    pub version: i64,
    pub read_only: bool,
    pub dimensions: Vec<ProfileDimension>,
    pub judges: Vec<ProfileJudge>,
    pub evaluator_instructions: String,
    pub default_output_fields: Vec<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub guidance: String,
    #[serde(default)]
    pub assumptions: Vec<String>,
    #[serde(default)]
    pub preferred_model: Option<String>,
    #[serde(default)]
    pub preferred_reasoning_effort: Option<String>,
    #[serde(default)]
    pub source_pack_id: Option<String>,
    #[serde(default)]
    pub rubric_name: String,
    #[serde(default)]
    pub rubric_description: String,
    #[serde(default)]
    pub rejection_reasons: Vec<String>,
    #[serde(default)]
    pub prompt_name: String,
    #[serde(default)]
    pub prompt_description: String,
    #[serde(default)]
    pub prompt_template: String,
    #[serde(default)]
    pub visual_prompt_template: String,
    #[serde(default)]
    pub guidance_prompt: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ProfileDimension {
    pub dimension_id: String,
    pub name: String,
    pub description: String,
    pub weight: f64,
    pub score_min: f64,
    pub score_max: f64,
    pub score_step: f64,
    #[serde(default)]
    pub subcriteria: Vec<ProfileSubcriterion>,
    #[serde(default)]
    pub evidence_requirements: Vec<String>,
    #[serde(default)]
    pub score_anchors: Vec<ProfileScoreAnchor>,
    #[serde(default)]
    pub order: i64,
    #[serde(default)]
    pub calibration_examples: Vec<ProfileCalibrationExample>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ProfileSubcriterion {
    #[serde(alias = "id")]
    pub subcriterion_id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub weight: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ProfileScoreAnchor {
    pub score: f64,
    pub label: String,
    pub description: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ProfileCalibrationExample {
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub example: String,
    pub expected_score: f64,
    #[serde(default)]
    pub reasoning: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ProfileJudge {
    pub judge_id: String,
    pub name: String,
    pub role: String,
    pub expertise: String,
    pub personality: String,
    pub strictness: f64,
    pub risk_tolerance: f64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub firm: String,
    #[serde(default)]
    pub years_experience: String,
    #[serde(default)]
    pub investment_strategy: String,
    #[serde(default)]
    pub industry_focus: String,
    #[serde(default = "default_experience_level")]
    pub experience_level: f64,
    #[serde(default)]
    pub prompt_override: String,
    #[serde(default)]
    pub role_label: String,
    #[serde(default)]
    pub authoring_mode: String,
}

fn default_experience_level() -> f64 {
    3.0
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSourceSelection {
    pub source_path: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSourceCandidate {
    pub source_path: String,
    pub display_name: String,
    pub source_type: String,
    pub file_size: u64,
    pub content_hash: String,
    pub extraction_status: String,
    pub summary: String,
    pub sheet_names: Vec<String>,
    pub warning: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSourceIssue {
    pub source_path: String,
    pub display_name: String,
    pub code: String,
    pub message: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSourceInspection {
    pub sources: Vec<ProfileSourceCandidate>,
    pub issues: Vec<ProfileSourceIssue>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftProfileInput {
    pub name: String,
    pub goal: String,
    pub sources: Vec<ProfileSourceSelection>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileDraftOutcome {
    pub draft_id: String,
    pub source_pack_id: String,
    pub profile: EvaluationProfile,
    pub sources: Vec<ProfileSourceCandidate>,
    pub validation_messages: Vec<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProfileInput {
    pub draft_id: String,
    pub source_pack_id: String,
    pub profile: EvaluationProfile,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveEvaluationProfileInput {
    pub profile: EvaluationProfile,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutAttachmentSelection {
    pub source_path: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutTurnInput {
    pub session_id: Option<String>,
    pub message: String,
    pub profile: EvaluationProfile,
    #[serde(default)]
    pub attachments: Vec<ScoutAttachmentSelection>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutApprovalInput {
    pub session_id: String,
    pub approval_id: String,
    pub decision: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutMessage {
    pub message_id: String,
    pub role: String,
    pub content: String,
    pub attachments: Vec<String>,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutSourceSummary {
    pub source_id: String,
    pub display_name: String,
    pub source_type: String,
    pub extraction_status: String,
    pub summary: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutApprovalRequest {
    pub approval_id: String,
    pub tool_name: String,
    pub title: String,
    pub summary: String,
    pub proposed_profile: EvaluationProfile,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutSessionSnapshot {
    pub session_id: String,
    pub profile_id: Option<String>,
    pub messages: Vec<ScoutMessage>,
    pub sources: Vec<ScoutSourceSummary>,
    pub pending_approval: Option<ScoutApprovalRequest>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutTurnOutcome {
    pub session: ScoutSessionSnapshot,
    pub trace_id: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutApprovalOutcome {
    pub session: ScoutSessionSnapshot,
    pub applied_profile: Option<EvaluationProfile>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProfileOutcome {
    pub profile_version_id: String,
    pub snapshot: DashboardSnapshot,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSummary {
    pub profile_id: String,
    pub profile_version_id: String,
    pub name: String,
    pub purpose: String,
    pub version: i64,
    pub dimension_count: i64,
    pub judge_count: i64,
    pub is_system: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExperimentSummary {
    pub experiment_id: String,
    pub name: String,
    pub profile_name: String,
    pub status: String,
    pub execution_engine: Option<String>,
    pub engine_model: Option<String>,
    pub evaluation_mode: String,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub failed_tasks: i64,
    pub waiting_tasks: i64,
    pub running_tasks: i64,
    pub document_count: i64,
    pub progress_percent: f64,
    pub error_message: Option<String>,
    pub started_at: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionSummary {
    pub connection_id: String,
    pub provider: String,
    pub status: String,
    pub authentication_category: Option<String>,
    pub account_label: Option<String>,
    pub last_checked_at: Option<String>,
    pub model: Option<String>,
    pub resolved_model: Option<String>,
    pub available_models: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerSummary {
    pub name: String,
    pub platform: String,
    pub connection_status: String,
    pub last_seen_at: String,
    pub remote_transport: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardSnapshot {
    pub schema_version: i64,
    pub data_source: String,
    pub database_path: String,
    pub runner: RunnerSummary,
    pub experiments: Vec<ExperimentSummary>,
    pub profiles: Vec<ProfileSummary>,
    pub connections: Vec<ConnectionSummary>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateExperimentOutcome {
    pub experiment_id: String,
    pub snapshot: DashboardSnapshot,
}

#[derive(Clone, Debug)]
pub struct EvaluationTaskPackage {
    pub task_id: String,
    pub experiment_id: String,
    pub execution_engine: String,
    pub model: Option<String>,
    pub document_id: String,
    pub document_name: String,
    pub document_path: String,
    pub secondary_document_id: Option<String>,
    pub secondary_document_name: Option<String>,
    pub secondary_document_path: Option<String>,
    pub task_kind: String,
    pub protocol_kind: String,
    pub pair_id: Option<String>,
    pub blind_slot: Option<String>,
    pub judge: ProfileJudge,
    pub dimensions: Vec<ProfileDimension>,
    pub repetition: i64,
    pub evaluator_instructions: String,
    pub requested_output_fields: Vec<String>,
    pub custom_output_instruction: Option<String>,
    pub representation: Option<RepresentationArtifact>,
    pub secondary_representation: Option<RepresentationArtifact>,
    pub representation_id: String,
    pub representation_version: String,
    pub representation_hash: Option<String>,
    pub source_sha256: Option<String>,
    pub prompt_version: String,
    pub rubric_version: String,
    pub judge_version: String,
}

#[derive(Clone, Debug)]
pub struct StoredEvaluation {
    pub result: Value,
    pub engine_metadata: Value,
    pub model: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExperimentDocumentDetail {
    pub document_id: String,
    pub display_name: String,
    pub page_count: Option<i64>,
    pub file_size: Option<i64>,
    pub validation_status: String,
    pub pair_id: Option<String>,
    pub blind_slot: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaluationTaskDetail {
    pub task_id: String,
    pub document_id: String,
    pub document_name: String,
    pub judge_id: String,
    pub judge_name: String,
    pub dimension_ids: Vec<String>,
    pub repetition: i64,
    pub status: String,
    pub attempt_count: i64,
    pub progress_message: Option<String>,
    pub error_message: Option<String>,
    pub result: Option<Value>,
    pub engine_metadata: Option<Value>,
    pub task_kind: String,
    pub phase: i64,
    pub pair_id: Option<String>,
    pub blind_slot: Option<String>,
    pub representation_id: String,
    pub representation_version: String,
    pub representation_hash: Option<String>,
    pub source_sha256: Option<String>,
    pub prompt_version: String,
    pub rubric_version: String,
    pub judge_version: String,
    pub latency_ms: Option<i64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSummary {
    pub export_id: String,
    pub format: String,
    pub file_path: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExperimentDetail {
    pub experiment: ExperimentSummary,
    pub profile: EvaluationProfile,
    pub selected_dimension_ids: Vec<String>,
    pub selected_judge_ids: Vec<String>,
    pub repetitions: i64,
    pub requested_output_fields: Vec<String>,
    pub planned_exports: Vec<String>,
    pub concurrency: i64,
    pub document_representation: String,
    pub document_representation_version: String,
    pub protocol_kind: String,
    pub documents: Vec<ExperimentDocumentDetail>,
    pub tasks: Vec<EvaluationTaskDetail>,
    pub exports: Vec<ExportSummary>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexLoginStart {
    pub auth_url: String,
    pub login_id: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOutcome {
    pub format: String,
    pub file_path: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSubcriterion {
    pub subcriterion_id: String,
    pub name: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportDimension {
    pub dimension_id: String,
    pub name: String,
    pub weight: f64,
    pub subcriteria: Vec<ExportSubcriterion>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportData {
    pub experiment_id: String,
    pub experiment_name: String,
    pub status: String,
    pub profile_name: String,
    pub profile_version: i64,
    pub engine: String,
    pub model: Option<String>,
    pub evaluation_mode: String,
    pub document_representation: String,
    pub document_representation_version: String,
    pub protocol_kind: String,
    pub selected_dimensions: Vec<ExportDimension>,
    pub selected_judges: Vec<String>,
    pub repetitions: i64,
    pub requested_output_fields: Vec<String>,
    pub completed_tasks: i64,
    pub failed_tasks: i64,
    pub created_at: String,
    pub completed_at: Option<String>,
    pub tasks: Vec<EvaluationTaskDetail>,
}
