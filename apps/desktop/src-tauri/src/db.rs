use std::{
    collections::{BTreeMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

use crate::{
    documents,
    models::{
        ConnectionSummary, CreateExperimentInput, DashboardSnapshot, EvaluationProfile,
        EvaluationTaskDetail, EvaluationTaskPackage, ExperimentDetail, ExperimentDocumentDetail,
        ExperimentSummary, ExportData, ExportSummary, ProfileSummary, RunnerSummary,
        SaveEvaluationProfileInput, SaveProfileInput, StoredEvaluation,
    },
    profile_sources::StagedProfileSource,
    representation::{self, DocumentRepresentation, LEGACY_UNCONTROLLED},
};

const INITIAL_MIGRATION: &str = include_str!("../migrations/0001_initial.sql");
const DOCUMENT_INTAKE_MIGRATION: &str = include_str!("../migrations/0002_document_intake.sql");
const REAL_EXECUTION_MIGRATION: &str = include_str!("../migrations/0003_real_execution.sql");
const PROFILE_SOURCE_PACK_MIGRATION: &str =
    include_str!("../migrations/0004_profile_source_packs.sql");
const SCOUT_WORKSPACE_MIGRATION: &str = include_str!("../migrations/0005_scout_workspace.sql");
const PROVIDER_EXECUTION_MIGRATION: &str =
    include_str!("../migrations/0006_provider_execution.sql");
const BLIND_REVIEW_PROTOCOL_MIGRATION: &str =
    include_str!("../migrations/0007_blind_review_protocol.sql");
const CONTROLLED_REPRESENTATIONS_MIGRATION: &str =
    include_str!("../migrations/0008_controlled_document_representations.sql");
const DEFAULT_PROFILE: &str = include_str!("../resources/default-venture-profile.json");
const BLIND_A5_A8_PROFILE: &str = include_str!("../resources/blind-a5-a8-profile.json");
const CURRENT_SCHEMA_VERSION: i64 = 8;
const MAX_REPETITIONS: i64 = 20;
const MAX_CONCURRENCY: i64 = 20;
const CONTROLLED_PROMPT_VERSION: &str = "desktop-evaluation-prompt-v1";
const CONTROLLED_JUDGE_VERSION: &str = "profile-judge-v1";

#[derive(Clone)]
pub struct AppState {
    connection: Arc<Mutex<Connection>>,
    database_path: PathBuf,
    app_data_dir: PathBuf,
}

impl AppState {
    pub fn new(connection: Connection, database_path: PathBuf, app_data_dir: PathBuf) -> Self {
        Self {
            connection: Arc::new(Mutex::new(connection)),
            database_path,
            app_data_dir,
        }
    }

    pub fn app_data_dir(&self) -> &Path {
        &self.app_data_dir
    }

    pub fn snapshot(&self) -> Result<DashboardSnapshot, String> {
        let connection = self.lock_connection()?;
        let experiments = query_experiments(&connection)?;
        let profiles = query_profiles(&connection)?;
        let connections = query_connections(&connection)?;

        Ok(DashboardSnapshot {
            schema_version: CURRENT_SCHEMA_VERSION,
            data_source: "local-sqlite".to_string(),
            database_path: self.database_path.display().to_string(),
            runner: RunnerSummary {
                name: "This Mac".to_string(),
                platform: std::env::consts::OS.to_string(),
                connection_status: "local".to_string(),
                last_seen_at: Utc::now().to_rfc3339(),
                remote_transport: "not-configured".to_string(),
            },
            experiments,
            profiles,
            connections,
        })
    }

    pub fn profile_definition(
        &self,
        profile_version_id: &str,
    ) -> Result<EvaluationProfile, String> {
        let connection = self.lock_connection()?;
        load_profile(&connection, profile_version_id)
    }

    pub fn persist_profile_source_pack(
        &self,
        source_pack_id: &str,
        name: &str,
        goal: &str,
        sources: &[StagedProfileSource],
    ) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start the source-pack transaction: {error}"))?;
        transaction
            .execute(
                r#"
                INSERT INTO profile_source_packs (
                    source_pack_id, name, goal, status, created_at, updated_at
                ) VALUES (?1, ?2, ?3, 'processing', ?4, ?4)
                "#,
                params![source_pack_id, name, goal, now],
            )
            .map_err(|error| format!("Could not save the profile source pack: {error}"))?;
        for source in sources {
            transaction
                .execute(
                    r#"
                    INSERT INTO profile_sources (
                        source_id, source_pack_id, source_type, source_locator,
                        display_name, content_hash, file_size, managed_path,
                        extraction_status, extracted_text, metadata_json, warning,
                        created_at
                    ) VALUES (
                        ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
                    )
                    "#,
                    params![
                        source.source_id,
                        source_pack_id,
                        source.candidate.source_type,
                        source.candidate.source_path,
                        source.candidate.display_name,
                        source.candidate.content_hash,
                        source.candidate.file_size as i64,
                        source.managed_path.display().to_string(),
                        source.candidate.extraction_status,
                        source.extracted_text,
                        source.metadata.to_string(),
                        source.candidate.warning,
                        now,
                    ],
                )
                .map_err(|error| {
                    format!(
                        "Could not save source metadata for {}: {error}",
                        source.candidate.display_name
                    )
                })?;
        }
        transaction
            .commit()
            .map_err(|error| format!("Could not finish the source-pack transaction: {error}"))
    }

    pub fn mark_profile_source_pack_failed(
        &self,
        source_pack_id: &str,
        message: &str,
    ) -> Result<(), String> {
        let connection = self.lock_connection()?;
        connection
            .execute(
                r#"
                UPDATE profile_source_packs
                SET status = 'failed', error_message = ?2, updated_at = ?3
                WHERE source_pack_id = ?1
                "#,
                params![source_pack_id, message, Utc::now().to_rfc3339()],
            )
            .map_err(|error| format!("Could not record the Scout failure: {error}"))?;
        Ok(())
    }

    pub fn persist_profile_draft(
        &self,
        draft_id: &str,
        source_pack_id: &str,
        profile: &EvaluationProfile,
        validation_messages: &[String],
    ) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let profile_json = serde_json::to_string(profile)
            .map_err(|error| format!("Could not serialize the Scout profile: {error}"))?;
        let validation_json = serde_json::to_string(validation_messages)
            .map_err(|error| format!("Could not serialize profile validation: {error}"))?;
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start the profile-draft transaction: {error}"))?;
        transaction
            .execute(
                r#"
                INSERT INTO profile_drafts (
                    draft_id, source_pack_id, status, draft_json,
                    validation_json, created_at, updated_at
                ) VALUES (?1, ?2, 'editable', ?3, ?4, ?5, ?5)
                "#,
                params![draft_id, source_pack_id, profile_json, validation_json, now],
            )
            .map_err(|error| format!("Could not save the editable profile draft: {error}"))?;
        transaction
            .execute(
                r#"
                UPDATE profile_source_packs
                SET status = 'draft-ready', error_message = NULL, updated_at = ?2
                WHERE source_pack_id = ?1
                "#,
                params![source_pack_id, now],
            )
            .map_err(|error| format!("Could not finish source analysis: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not finish the profile-draft transaction: {error}"))
    }

    pub fn save_profile_draft(&self, input: &SaveProfileInput) -> Result<String, String> {
        crate::profile_sources::validate_profile(&input.profile)?;
        if input.profile.profile_id.trim().is_empty() {
            return Err("The profile draft is missing its identifier.".to_string());
        }
        if input.profile.source_pack_id.as_deref() != Some(input.source_pack_id.as_str()) {
            return Err("The profile draft does not match its source pack.".to_string());
        }

        let now = Utc::now().to_rfc3339();
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start the profile-save transaction: {error}"))?;
        let draft_exists: i64 = transaction
            .query_row(
                r#"
                SELECT COUNT(*) FROM profile_drafts
                WHERE draft_id = ?1 AND source_pack_id = ?2 AND status = 'editable'
                "#,
                params![input.draft_id, input.source_pack_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not verify the editable profile draft: {error}"))?;
        if draft_exists != 1 {
            return Err("This profile draft is no longer editable.".to_string());
        }

        let existing_system: Option<i64> = transaction
            .query_row(
                "SELECT is_system FROM profiles WHERE profile_id = ?1",
                params![input.profile.profile_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("Could not inspect the existing profile: {error}"))?;
        if existing_system == Some(1) {
            return Err("Duplicate the system profile before editing it.".to_string());
        }
        let next_version: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(version), 0) + 1 FROM profile_versions WHERE profile_id = ?1",
                params![input.profile.profile_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not calculate the profile version: {error}"))?;

        let mut profile = input.profile.clone();
        profile.version = next_version;
        profile.read_only = false;
        profile.source_pack_id = Some(input.source_pack_id.clone());
        let snapshot_json = serde_json::to_string(&profile)
            .map_err(|error| format!("Could not serialize the profile snapshot: {error}"))?;
        let profile_version_id = uuid::Uuid::new_v4().to_string();

        transaction
            .execute(
                r#"
                INSERT INTO profiles (
                    profile_id, name, purpose, is_system, source_pack_id,
                    created_at, updated_at
                ) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?5)
                ON CONFLICT(profile_id) DO UPDATE SET
                    name = excluded.name,
                    purpose = excluded.purpose,
                    source_pack_id = excluded.source_pack_id,
                    updated_at = excluded.updated_at
                "#,
                params![
                    profile.profile_id,
                    profile.name,
                    profile.purpose,
                    input.source_pack_id,
                    now
                ],
            )
            .map_err(|error| format!("Could not save the profile: {error}"))?;
        transaction
            .execute(
                r#"
                INSERT INTO profile_versions (
                    profile_version_id, profile_id, version, dimension_count,
                    judge_count, snapshot_json, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                "#,
                params![
                    profile_version_id,
                    profile.profile_id,
                    next_version,
                    profile.dimensions.len() as i64,
                    profile.judges.len() as i64,
                    snapshot_json,
                    now
                ],
            )
            .map_err(|error| format!("Could not save the profile version: {error}"))?;
        transaction
            .execute(
                "UPDATE profile_drafts SET status = 'saved', draft_json = ?2, updated_at = ?3 WHERE draft_id = ?1",
                params![input.draft_id, snapshot_json, now],
            )
            .map_err(|error| format!("Could not finalize the profile draft: {error}"))?;
        transaction
            .execute(
                "UPDATE profile_source_packs SET status = 'saved', updated_at = ?2 WHERE source_pack_id = ?1",
                params![input.source_pack_id, now],
            )
            .map_err(|error| format!("Could not finalize the profile source pack: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not finish the profile-save transaction: {error}"))?;
        Ok(profile_version_id)
    }

    pub fn save_evaluation_profile(
        &self,
        input: &SaveEvaluationProfileInput,
    ) -> Result<String, String> {
        crate::profile_sources::validate_profile(&input.profile)?;

        let now = Utc::now().to_rfc3339();
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start the profile-save transaction: {error}"))?;
        let profile_id = if input.profile.profile_id.trim().is_empty() {
            uuid::Uuid::new_v4().to_string()
        } else {
            input.profile.profile_id.trim().to_string()
        };
        let existing_system: Option<i64> = transaction
            .query_row(
                "SELECT is_system FROM profiles WHERE profile_id = ?1",
                params![profile_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("Could not inspect the existing profile: {error}"))?;
        if existing_system == Some(1) {
            return Err("Duplicate the system profile before editing it.".to_string());
        }

        let next_version: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(version), 0) + 1 FROM profile_versions WHERE profile_id = ?1",
                params![profile_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not calculate the profile version: {error}"))?;
        let mut profile = input.profile.clone();
        profile.profile_id = profile_id;
        profile.version = next_version;
        profile.read_only = false;
        if profile.prompt_template.trim().is_empty() {
            profile.prompt_template = profile.evaluator_instructions.clone();
        }
        profile.evaluator_instructions = profile.prompt_template.clone();
        if profile.rubric_name.trim().is_empty() {
            profile.rubric_name = format!("{} rubric", profile.name.trim());
        }
        if profile.prompt_name.trim().is_empty() {
            profile.prompt_name = format!("{} evaluator prompt", profile.name.trim());
        }

        let snapshot_json = serde_json::to_string(&profile)
            .map_err(|error| format!("Could not serialize the profile snapshot: {error}"))?;
        let profile_version_id = uuid::Uuid::new_v4().to_string();
        transaction
            .execute(
                r#"
                INSERT INTO profiles (
                    profile_id, name, purpose, is_system, source_pack_id,
                    created_at, updated_at
                ) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?5)
                ON CONFLICT(profile_id) DO UPDATE SET
                    name = excluded.name,
                    purpose = excluded.purpose,
                    source_pack_id = excluded.source_pack_id,
                    updated_at = excluded.updated_at
                "#,
                params![
                    profile.profile_id,
                    profile.name,
                    profile.purpose,
                    profile.source_pack_id,
                    now
                ],
            )
            .map_err(|error| format!("Could not save the profile: {error}"))?;
        transaction
            .execute(
                r#"
                INSERT INTO profile_versions (
                    profile_version_id, profile_id, version, dimension_count,
                    judge_count, snapshot_json, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                "#,
                params![
                    profile_version_id,
                    profile.profile_id,
                    next_version,
                    profile.dimensions.len() as i64,
                    profile.judges.len() as i64,
                    snapshot_json,
                    now
                ],
            )
            .map_err(|error| format!("Could not save the profile version: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not finish the profile-save transaction: {error}"))?;
        Ok(profile_version_id)
    }

    pub fn create_experiment(&self, input: &CreateExperimentInput) -> Result<String, String> {
        validate_create_input(input)?;
        let requested_representation = requested_representation(input)?;
        let engine_model = self.connection_model_for_experiment(&input.execution_engine)?;

        let name = input.name.trim();
        let inspection = documents::inspect_document_selections(&input.documents)?;
        if let Some(issue) = inspection.issues.first() {
            return Err(format!(
                "{} could not be added: {}",
                issue.display_name, issue.message
            ));
        }
        let ready_documents = inspection
            .documents
            .into_iter()
            .filter(|document| document.validation_status == "ready")
            .collect::<Vec<_>>();
        if ready_documents.is_empty() {
            return Err("Choose at least one valid, unique PDF.".to_string());
        }
        if input.protocol_kind == "blind-a5-a8" {
            validate_blind_pair_documents(&ready_documents)?;
        }

        let (profile, profile_snapshot) = {
            let connection = self.lock_connection()?;
            let snapshot: String = connection
                .query_row(
                    "SELECT snapshot_json FROM profile_versions WHERE profile_version_id = ?1",
                    params![input.profile_version_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|error| format!("Could not read the evaluation profile: {error}"))?
                .ok_or_else(|| "The selected evaluation profile was not found.".to_string())?;
            let parsed = serde_json::from_str::<EvaluationProfile>(&snapshot)
                .map_err(|error| format!("The evaluation profile is invalid: {error}"))?;
            (parsed, snapshot)
        };
        validate_profile_selections(&profile, input)?;
        let task_representation = TaskRepresentationPlan {
            representation_id: requested_representation
                .map(|representation| representation.id().to_string())
                .unwrap_or_else(|| LEGACY_UNCONTROLLED.to_string()),
            representation_version: requested_representation
                .map(|representation| representation.version().to_string())
                .unwrap_or_else(|| "legacy".to_string()),
            prompt_version: requested_representation
                .map(|_| CONTROLLED_PROMPT_VERSION.to_string())
                .unwrap_or_else(|| "legacy".to_string()),
            rubric_version: requested_representation
                .map(|_| profile.version.to_string())
                .unwrap_or_else(|| "legacy".to_string()),
            judge_version: requested_representation
                .map(|_| CONTROLLED_JUDGE_VERSION.to_string())
                .unwrap_or_else(|| "legacy".to_string()),
        };

        let experiment_id = uuid::Uuid::new_v4().to_string();
        let managed_documents = self.stage_documents(&experiment_id, &ready_documents)?;
        let now = Utc::now().to_rfc3339();
        let planned_exports_json = to_json(&input.output_formats, "export plan")?;
        let dimensions_json = to_json(&input.selected_dimension_ids, "dimension selection")?;
        let judges_json = to_json(&input.selected_judge_ids, "judge selection")?;
        let output_fields_json = to_json(&input.requested_output_fields, "output selection")?;
        let tasks_per_document = if input.evaluation_mode == "detailed" {
            input.selected_judge_ids.len()
                * input.selected_dimension_ids.len()
                * input.repetitions as usize
        } else {
            input.selected_judge_ids.len() * input.repetitions as usize
        };
        let total_tasks = if input.protocol_kind == "blind-a5-a8" {
            (managed_documents.len() * input.selected_dimension_ids.len()
                + managed_documents.len() / 2) as i64
        } else {
            (managed_documents.len() * tasks_per_document) as i64
        };
        let protocol_manifest_json = if input.protocol_kind == "blind-a5-a8" {
            json!({
                "studyId": "trieval-blind-official-162-v1",
                "rubricPhase": {
                    "taskCountPerDeck": 4,
                    "threadIsolation": "fresh-ephemeral-thread-per-rubric",
                    "scoreRange": [1, 7]
                },
                "classificationPhase": {
                    "startsAfterAllRubricTasksComplete": true,
                    "scoreAccess": "none",
                    "truthAccess": "none",
                    "confidenceRange": [1, 5]
                },
                "truthImported": false
            })
            .to_string()
        } else {
            "{}".to_string()
        };

        let database_result = (|| {
            let mut connection = self.lock_connection()?;
            let transaction = connection
                .transaction()
                .map_err(|error| format!("Could not start the experiment transaction: {error}"))?;

            transaction
                .execute(
                    r#"
                    INSERT INTO experiments (
                        experiment_id, name, profile_version_id, status,
                        execution_engine, evaluation_mode, draft_source_type,
                        planned_exports_json, is_demo, total_tasks, completed_tasks,
                        failed_tasks, created_at, updated_at, profile_snapshot_json,
                        selected_dimension_ids_json, selected_judge_ids_json, repetitions,
                        requested_output_fields_json, custom_output_instruction, concurrency,
                        document_representation, document_representation_version,
                        protocol_kind, protocol_manifest_json, engine_model
                    )
                    VALUES (
                        ?1, ?2, ?3, 'queued', ?4, ?5, ?6, ?7, 0, ?8, 0, 0,
                        ?9, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16,
                        ?17, ?18, ?19, ?20, ?21
                    )
                    "#,
                    params![
                        experiment_id,
                        name,
                        input.profile_version_id,
                        input.execution_engine,
                        input.evaluation_mode,
                        input.source_type,
                        planned_exports_json,
                        total_tasks,
                        now,
                        profile_snapshot,
                        dimensions_json,
                        judges_json,
                        input.repetitions,
                        output_fields_json,
                        input.custom_output_instruction.as_deref(),
                        input.concurrency,
                        task_representation.representation_id,
                        task_representation.representation_version,
                        input.protocol_kind,
                        protocol_manifest_json,
                        engine_model,
                    ],
                )
                .map_err(|error| format!("Could not create the experiment: {error}"))?;

            let mut document_records = Vec::new();
            for managed_document in &managed_documents {
                let document_id = uuid::Uuid::new_v4().to_string();
                let blind_identity = if input.protocol_kind == "blind-a5-a8" {
                    Some(parse_blind_deck_name(
                        &managed_document.document.display_name,
                    )?)
                } else {
                    None
                };
                transaction
                    .execute(
                        r#"
                        INSERT INTO experiment_documents (
                            document_id, experiment_id, source_type, source_locator,
                            display_name, content_hash, mime_type, file_size, page_count,
                            local_cache_path, validation_status, created_at,
                            pair_id, blind_slot
                        )
                        VALUES (
                            ?1, ?2, ?3, ?4, ?5, ?6, 'application/pdf', ?7, ?8,
                            ?9, 'ready', ?10, ?11, ?12
                        )
                        "#,
                        params![
                            document_id,
                            experiment_id,
                            managed_document.document.source_type,
                            managed_document.document.source_path,
                            managed_document.document.display_name,
                            managed_document.document.content_hash,
                            managed_document.document.file_size as i64,
                            managed_document.document.page_count as i64,
                            managed_document.managed_path.display().to_string(),
                            now,
                            blind_identity
                                .as_ref()
                                .map(|identity| identity.pair_id.as_str()),
                            blind_identity
                                .as_ref()
                                .map(|identity| identity.slot.as_str()),
                        ],
                    )
                    .map_err(|error| format!("Could not save a document record: {error}"))?;
                document_records.push(PlannedDocument {
                    document_id,
                    pair_id: blind_identity
                        .as_ref()
                        .map(|identity| identity.pair_id.clone()),
                    blind_slot: blind_identity
                        .as_ref()
                        .map(|identity| identity.slot.clone()),
                    managed_path: managed_document.managed_path.clone(),
                });
            }

            if let Some(representation) = requested_representation {
                for document in &document_records {
                    let artifact_root = self
                        .app_data_dir
                        .join("experiments")
                        .join(&experiment_id)
                        .join("representations")
                        .join(&document.document_id);
                    let artifact = representation::build_representation(
                        &document.managed_path,
                        &artifact_root,
                        representation,
                    )?;
                    representation::ensure_provider_capability(
                        &input.execution_engine,
                        Some(&artifact),
                    )?;
                    insert_representation_artifact(
                        &transaction,
                        &document.document_id,
                        &artifact,
                        &now,
                    )?;
                }
            }

            if input.protocol_kind == "blind-a5-a8" {
                let judge_id = &input.selected_judge_ids[0];
                for document in &document_records {
                    for dimension_id in &input.selected_dimension_ids {
                        insert_task(
                            &transaction,
                            &experiment_id,
                            &document.document_id,
                            judge_id,
                            std::slice::from_ref(dimension_id),
                            1,
                            TaskPlan {
                                task_kind: "rubric",
                                phase: 1,
                                pair_id: document.pair_id.as_deref(),
                                blind_slot: document.blind_slot.as_deref(),
                                secondary_document_id: None,
                            },
                            &task_representation,
                        )?;
                    }
                }
                let mut pairs = BTreeMap::<String, (Option<String>, Option<String>)>::new();
                for document in &document_records {
                    let pair_id = document.pair_id.as_ref().ok_or_else(|| {
                        "A blind-review document is missing its pair identifier.".to_string()
                    })?;
                    let entry = pairs.entry(pair_id.clone()).or_default();
                    match document.blind_slot.as_deref() {
                        Some("X") => entry.0 = Some(document.document_id.clone()),
                        Some("Y") => entry.1 = Some(document.document_id.clone()),
                        _ => return Err("A blind-review document has an invalid slot.".to_string()),
                    }
                }
                for (pair_id, (x_document_id, y_document_id)) in pairs {
                    let x_document_id =
                        x_document_id.ok_or_else(|| format!("{pair_id} is missing deck X."))?;
                    let y_document_id =
                        y_document_id.ok_or_else(|| format!("{pair_id} is missing deck Y."))?;
                    insert_task(
                        &transaction,
                        &experiment_id,
                        &x_document_id,
                        judge_id,
                        &[],
                        1,
                        TaskPlan {
                            task_kind: "classification",
                            phase: 2,
                            pair_id: Some(&pair_id),
                            blind_slot: None,
                            secondary_document_id: Some(&y_document_id),
                        },
                        &task_representation,
                    )?;
                }
            } else {
                for document in document_records {
                    for judge_id in &input.selected_judge_ids {
                        for repetition in 1..=input.repetitions {
                            if input.evaluation_mode == "detailed" {
                                for dimension_id in &input.selected_dimension_ids {
                                    insert_task(
                                        &transaction,
                                        &experiment_id,
                                        &document.document_id,
                                        judge_id,
                                        std::slice::from_ref(dimension_id),
                                        repetition,
                                        TaskPlan::standard(),
                                        &task_representation,
                                    )?;
                                }
                            } else {
                                insert_task(
                                    &transaction,
                                    &experiment_id,
                                    &document.document_id,
                                    judge_id,
                                    &input.selected_dimension_ids,
                                    repetition,
                                    TaskPlan::standard(),
                                    &task_representation,
                                )?;
                            }
                        }
                    }
                }
            }

            if requested_representation.is_some() {
                transaction
                    .execute(
                        r#"
                        UPDATE evaluation_tasks
                        SET representation_hash = (
                                SELECT artifact_sha256 FROM representation_artifacts ra
                                WHERE ra.document_id = evaluation_tasks.document_id
                                  AND ra.representation_id = evaluation_tasks.representation_id
                                  AND ra.representation_version = evaluation_tasks.representation_version
                                ORDER BY ra.created_at DESC LIMIT 1
                            ),
                            source_sha256 = (
                                SELECT source_sha256 FROM representation_artifacts ra
                                WHERE ra.document_id = evaluation_tasks.document_id
                                  AND ra.representation_id = evaluation_tasks.representation_id
                                  AND ra.representation_version = evaluation_tasks.representation_version
                                ORDER BY ra.created_at DESC LIMIT 1
                            )
                        WHERE experiment_id = ?1
                        "#,
                        params![experiment_id],
                    )
                    .map_err(|error| {
                        format!("Could not link task metadata to representation artifacts: {error}")
                    })?;
            }

            transaction
                .commit()
                .map_err(|error| format!("Could not finish creating the experiment: {error}"))
        })();

        if database_result.is_err() {
            let experiment_directory = self.app_data_dir.join("experiments").join(&experiment_id);
            let _ = fs::remove_dir_all(experiment_directory);
        }
        database_result?;
        Ok(experiment_id)
    }

    fn stage_documents(
        &self,
        experiment_id: &str,
        documents: &[crate::models::DocumentCandidate],
    ) -> Result<Vec<ManagedDocument>, String> {
        let experiments_directory = self.app_data_dir.join("experiments");
        let staging_directory = experiments_directory.join(format!(".{experiment_id}.staging"));
        let staging_documents_directory = staging_directory.join("documents");
        let final_directory = experiments_directory.join(experiment_id);
        let final_documents_directory = final_directory.join("documents");

        if staging_directory.exists() || final_directory.exists() {
            return Err("A local experiment folder already exists for this run.".to_string());
        }
        fs::create_dir_all(&staging_documents_directory)
            .map_err(|error| format!("Could not prepare managed document storage: {error}"))?;

        let copy_result = documents
            .iter()
            .map(|document| {
                let file_name = format!("{}.pdf", document.content_hash);
                let staging_path = staging_documents_directory.join(&file_name);
                let final_path = final_documents_directory.join(file_name);
                fs::copy(&document.source_path, &staging_path)
                    .map_err(|error| format!("Could not copy {}: {error}", document.display_name))
                    .map(|_| ManagedDocument {
                        document: document.clone(),
                        managed_path: final_path,
                    })
            })
            .collect::<Result<Vec<_>, _>>();

        let managed_documents = match copy_result {
            Ok(documents) => documents,
            Err(error) => {
                let _ = fs::remove_dir_all(&staging_directory);
                return Err(error);
            }
        };
        if let Err(error) = fs::rename(&staging_directory, &final_directory) {
            let _ = fs::remove_dir_all(&staging_directory);
            return Err(format!(
                "Could not finalize managed document storage: {error}"
            ));
        }
        Ok(managed_documents)
    }

    pub fn set_experiment_status(
        &self,
        experiment_id: &str,
        requested_status: &str,
    ) -> Result<(), String> {
        if !matches!(requested_status, "running" | "paused" | "cancelled") {
            return Err("That experiment action is not supported.".to_string());
        }
        let connection = self.lock_connection()?;
        let current: Option<String> = connection
            .query_row(
                "SELECT status FROM experiments WHERE experiment_id = ?1",
                params![experiment_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("Could not read the experiment: {error}"))?;
        let current = current.ok_or_else(|| "The experiment could not be found.".to_string())?;

        let allowed = match requested_status {
            "running" => matches!(current.as_str(), "queued" | "paused" | "failed"),
            "paused" => current == "running",
            "cancelled" => matches!(current.as_str(), "queued" | "running" | "paused"),
            _ => false,
        };
        if !allowed {
            return Err(format!(
                "A {current} experiment cannot be changed to {requested_status}."
            ));
        }

        let now = Utc::now().to_rfc3339();
        connection
            .execute(
                r#"
                UPDATE experiments
                SET status = ?1,
                    started_at = CASE WHEN ?1 = 'running' THEN COALESCE(started_at, ?2) ELSE started_at END,
                    completed_at = CASE WHEN ?1 = 'cancelled' THEN ?2 ELSE completed_at END,
                    updated_at = ?2,
                    error_message = CASE WHEN ?1 = 'running' THEN NULL ELSE error_message END
                WHERE experiment_id = ?3
                "#,
                params![requested_status, now, experiment_id],
            )
            .map_err(|error| format!("Could not update the experiment: {error}"))?;
        if requested_status == "cancelled" {
            connection
                .execute(
                    "UPDATE evaluation_tasks SET status = 'cancelled', completed_at = ?1 WHERE experiment_id = ?2 AND status = 'queued'",
                    params![now, experiment_id],
                )
                .map_err(|error| format!("Could not cancel waiting tasks: {error}"))?;
        }
        Ok(())
    }

    pub fn experiment_status(&self, experiment_id: &str) -> Result<String, String> {
        self.lock_connection()?
            .query_row(
                "SELECT status FROM experiments WHERE experiment_id = ?1",
                params![experiment_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("Could not check experiment status: {error}"))?
            .ok_or_else(|| "The experiment could not be found.".to_string())
    }

    pub fn experiment_concurrency(&self, experiment_id: &str) -> Result<usize, String> {
        let value: i64 = self
            .lock_connection()?
            .query_row(
                "SELECT concurrency FROM experiments WHERE experiment_id = ?1",
                params![experiment_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not read experiment concurrency: {error}"))?;
        Ok(value.clamp(1, MAX_CONCURRENCY) as usize)
    }

    pub fn claim_next_task(
        &self,
        experiment_id: &str,
    ) -> Result<Option<EvaluationTaskPackage>, String> {
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not claim the next evaluation task: {error}"))?;
        let experiment_status: String = transaction
            .query_row(
                "SELECT status FROM experiments WHERE experiment_id = ?1",
                params![experiment_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not read experiment status: {error}"))?;
        if experiment_status != "running" {
            return Ok(None);
        }

        let row = transaction
            .query_row(
                r#"
                SELECT
                    t.task_id, t.document_id, d.display_name, d.local_cache_path,
                    t.judge_id, t.dimension_ids_json, t.repetition,
                    e.profile_snapshot_json, e.requested_output_fields_json,
                    e.custom_output_instruction, e.execution_engine,
                    t.task_kind, e.protocol_kind, t.pair_id, t.blind_slot,
                    t.secondary_document_id, d2.display_name, d2.local_cache_path,
                    e.engine_model, t.representation_id, t.representation_version,
                    t.representation_hash, t.source_sha256, t.prompt_version,
                    t.rubric_version, t.judge_version,
                    (
                        SELECT artifact_json FROM representation_artifacts ra
                        WHERE ra.document_id = t.document_id
                          AND ra.representation_id = t.representation_id
                          AND ra.representation_version = t.representation_version
                        ORDER BY ra.created_at DESC LIMIT 1
                    ),
                    (
                        SELECT artifact_json FROM representation_artifacts ra
                        WHERE ra.document_id = t.secondary_document_id
                          AND ra.representation_id = t.representation_id
                          AND ra.representation_version = t.representation_version
                        ORDER BY ra.created_at DESC LIMIT 1
                    )
                FROM evaluation_tasks t
                JOIN experiment_documents d ON d.document_id = t.document_id
                JOIN experiments e ON e.experiment_id = t.experiment_id
                LEFT JOIN experiment_documents d2 ON d2.document_id = t.secondary_document_id
                WHERE t.experiment_id = ?1 AND t.status = 'queued'
                  AND (
                    t.phase = 1 OR NOT EXISTS (
                        SELECT 1 FROM evaluation_tasks rubric
                        WHERE rubric.experiment_id = t.experiment_id
                          AND rubric.phase = 1
                          AND rubric.status <> 'completed'
                    )
                  )
                ORDER BY t.phase, d.display_name, t.judge_id, t.repetition, t.task_id
                LIMIT 1
                "#,
                params![experiment_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                        row.get::<_, String>(5)?,
                        row.get::<_, i64>(6)?,
                        row.get::<_, String>(7)?,
                        row.get::<_, String>(8)?,
                        row.get::<_, Option<String>>(9)?,
                        row.get::<_, String>(10)?,
                        row.get::<_, String>(11)?,
                        row.get::<_, String>(12)?,
                        row.get::<_, Option<String>>(13)?,
                        row.get::<_, Option<String>>(14)?,
                        row.get::<_, Option<String>>(15)?,
                        row.get::<_, Option<String>>(16)?,
                        row.get::<_, Option<String>>(17)?,
                        row.get::<_, Option<String>>(18)?,
                        row.get::<_, String>(19)?,
                        row.get::<_, String>(20)?,
                        row.get::<_, Option<String>>(21)?,
                        row.get::<_, Option<String>>(22)?,
                        row.get::<_, String>(23)?,
                        row.get::<_, String>(24)?,
                        row.get::<_, String>(25)?,
                        row.get::<_, Option<String>>(26)?,
                        row.get::<_, Option<String>>(27)?,
                    ))
                },
            )
            .optional()
            .map_err(|error| format!("Could not read the next evaluation task: {error}"))?;

        let Some((
            task_id,
            document_id,
            document_name,
            document_path,
            judge_id,
            dimension_ids_json,
            repetition,
            profile_json,
            output_fields_json,
            custom_output_instruction,
            execution_engine,
            task_kind,
            protocol_kind,
            pair_id,
            blind_slot,
            secondary_document_id,
            secondary_document_name,
            secondary_document_path,
            model,
            representation_id,
            representation_version,
            representation_hash,
            source_sha256,
            prompt_version,
            rubric_version,
            judge_version,
            representation_json,
            secondary_representation_json,
        )) = row
        else {
            return Ok(None);
        };

        transaction
            .execute(
                r#"
                UPDATE evaluation_tasks
                SET status = 'running',
                    attempt_count = attempt_count + 1,
                    started_at = ?1,
                    completed_at = NULL,
                    error_json = NULL,
                    progress_message = CASE
                        WHEN task_kind = 'classification' THEN 'Preparing score-blind pair classification'
                        ELSE 'Rendering ordered PDF pages'
                    END
                WHERE task_id = ?2 AND status = 'queued'
                "#,
                params![Utc::now().to_rfc3339(), task_id],
            )
            .map_err(|error| format!("Could not start the evaluation task: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not checkpoint the task start: {error}"))?;

        let profile = serde_json::from_str::<EvaluationProfile>(&profile_json)
            .map_err(|error| format!("The profile snapshot is invalid: {error}"))?;
        let dimension_ids = parse_string_list(&dimension_ids_json, "task dimensions")?;
        let requested_output_fields =
            parse_string_list(&output_fields_json, "requested output fields")?;
        let judge = profile
            .judges
            .iter()
            .find(|judge| judge.judge_id == judge_id)
            .cloned()
            .ok_or_else(|| "The task judge is missing from the profile snapshot.".to_string())?;
        let dimensions = dimension_ids
            .iter()
            .map(|dimension_id| {
                profile
                    .dimensions
                    .iter()
                    .find(|dimension| &dimension.dimension_id == dimension_id)
                    .cloned()
                    .ok_or_else(|| {
                        format!("Dimension {dimension_id} is missing from the profile snapshot.")
                    })
            })
            .collect::<Result<Vec<_>, _>>()?;
        let representation = representation_json
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(|error| format!("The stored document representation is invalid: {error}"))?;
        let secondary_representation = secondary_representation_json
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(|error| {
                format!("The stored secondary document representation is invalid: {error}")
            })?;

        Ok(Some(EvaluationTaskPackage {
            task_id,
            experiment_id: experiment_id.to_string(),
            execution_engine,
            model,
            document_id,
            document_name,
            document_path,
            secondary_document_id,
            secondary_document_name,
            secondary_document_path,
            task_kind,
            protocol_kind,
            pair_id,
            blind_slot,
            judge,
            dimensions,
            repetition,
            evaluator_instructions: profile.evaluator_instructions,
            requested_output_fields,
            custom_output_instruction,
            representation,
            secondary_representation,
            representation_id,
            representation_version,
            representation_hash,
            source_sha256,
            prompt_version,
            rubric_version,
            judge_version,
        }))
    }

    pub fn update_task_progress(&self, task_id: &str, message: &str) -> Result<(), String> {
        self.lock_connection()?
            .execute(
                "UPDATE evaluation_tasks SET progress_message = ?1 WHERE task_id = ?2",
                params![message, task_id],
            )
            .map_err(|error| format!("Could not checkpoint task progress: {error}"))?;
        Ok(())
    }

    pub fn complete_task(
        &self,
        task_id: &str,
        evaluation: &StoredEvaluation,
    ) -> Result<(), String> {
        let result_json = serde_json::to_string(&evaluation.result)
            .map_err(|error| format!("Could not serialize the result: {error}"))?;
        let engine_metadata_json = serde_json::to_string(&evaluation.engine_metadata)
            .map_err(|error| format!("Could not serialize engine metadata: {error}"))?;
        let latency_ms = evaluation
            .engine_metadata
            .get("latencyMs")
            .and_then(Value::as_i64)
            .or_else(|| {
                evaluation
                    .engine_metadata
                    .get("durationMs")
                    .and_then(Value::as_i64)
            });
        let now = Utc::now().to_rfc3339();
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not checkpoint the result: {error}"))?;
        transaction
            .execute(
                r#"
                INSERT OR REPLACE INTO evaluation_results (
                    result_id, task_id, result_json, validation_status,
                    engine_metadata_json, created_at
                )
                VALUES (?1, ?2, ?3, 'valid', ?4, ?5)
                "#,
                params![
                    uuid::Uuid::new_v4().to_string(),
                    task_id,
                    result_json,
                    engine_metadata_json,
                    now
                ],
            )
            .map_err(|error| format!("Could not save the evaluation result: {error}"))?;
        transaction
            .execute(
                r#"
                UPDATE evaluation_tasks
                SET status = 'completed', completed_at = ?1, progress_message = 'Completed',
                    engine_model = ?2, latency_ms = ?3
                WHERE task_id = ?4
                "#,
                params![now, evaluation.model, latency_ms, task_id],
            )
            .map_err(|error| format!("Could not finish the evaluation task: {error}"))?;
        update_experiment_counts(&transaction, task_id, &now)?;
        transaction
            .commit()
            .map_err(|error| format!("Could not commit the evaluation result: {error}"))
    }

    pub fn fail_task(&self, task_id: &str, message: &str) -> Result<(), String> {
        let safe_message = message.chars().take(2_000).collect::<String>();
        let error_json = serde_json::to_string(&json!({ "message": safe_message }))
            .map_err(|error| format!("Could not serialize the task error: {error}"))?;
        let now = Utc::now().to_rfc3339();
        let mut connection = self.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not checkpoint the task failure: {error}"))?;
        transaction
            .execute(
                r#"
                UPDATE evaluation_tasks
                SET status = 'failed', completed_at = ?1, error_json = ?2,
                    progress_message = 'Failed'
                WHERE task_id = ?3
                "#,
                params![now, error_json, task_id],
            )
            .map_err(|error| format!("Could not save the task failure: {error}"))?;
        let phase_error_json = serde_json::to_string(&json!({
            "message": "Classification was not run because one or more prerequisite rubric tasks failed. Retry failed tasks to preserve the phase barrier."
        }))
        .map_err(|error| format!("Could not serialize the phase-barrier error: {error}"))?;
        transaction
            .execute(
                r#"
                UPDATE evaluation_tasks
                SET status = 'failed', completed_at = ?1, error_json = ?2,
                    progress_message = 'Blocked by failed rubric task'
                WHERE experiment_id = (
                    SELECT experiment_id FROM evaluation_tasks WHERE task_id = ?3
                )
                  AND task_kind = 'classification'
                  AND status = 'queued'
                  AND EXISTS (
                    SELECT 1 FROM evaluation_tasks failed_rubric
                    WHERE failed_rubric.task_id = ?3
                      AND failed_rubric.task_kind = 'rubric'
                  )
                "#,
                params![now, phase_error_json, task_id],
            )
            .map_err(|error| format!("Could not enforce the rubric phase barrier: {error}"))?;
        update_experiment_counts(&transaction, task_id, &now)?;
        transaction
            .commit()
            .map_err(|error| format!("Could not commit the task failure: {error}"))
    }

    pub fn retry_failed_tasks(&self, experiment_id: &str) -> Result<i64, String> {
        let connection = self.lock_connection()?;
        let changed = connection
            .execute(
                r#"
                UPDATE evaluation_tasks
                SET status = 'queued', error_json = NULL, completed_at = NULL,
                    progress_message = 'Waiting to retry'
                WHERE experiment_id = ?1 AND status = 'failed'
                "#,
                params![experiment_id],
            )
            .map_err(|error| format!("Could not prepare failed tasks for retry: {error}"))?;
        if changed == 0 {
            return Err("There are no failed tasks to retry.".to_string());
        }
        connection
            .execute(
                r#"
                UPDATE experiments
                SET status = 'running', failed_tasks = 0, completed_at = NULL,
                    error_message = NULL, updated_at = ?1
                WHERE experiment_id = ?2
                "#,
                params![Utc::now().to_rfc3339(), experiment_id],
            )
            .map_err(|error| format!("Could not resume the experiment: {error}"))?;
        Ok(changed as i64)
    }

    pub fn has_pending_or_running_tasks(&self, experiment_id: &str) -> Result<bool, String> {
        let count: i64 = self
            .lock_connection()?
            .query_row(
                "SELECT COUNT(*) FROM evaluation_tasks WHERE experiment_id = ?1 AND status IN ('queued', 'running')",
                params![experiment_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not count pending tasks: {error}"))?;
        Ok(count > 0)
    }

    pub fn finalize_experiment(&self, experiment_id: &str) -> Result<(), String> {
        let connection = self.lock_connection()?;
        let (total, completed, failed, active): (i64, i64, i64, i64) = connection
            .query_row(
                r#"
                SELECT
                    COUNT(*),
                    SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END),
                    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END),
                    SUM(CASE WHEN status IN ('queued', 'running') THEN 1 ELSE 0 END)
                FROM evaluation_tasks
                WHERE experiment_id = ?1
                "#,
                params![experiment_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .map_err(|error| format!("Could not finalize the experiment: {error}"))?;
        if active > 0 {
            return Ok(());
        }
        let status = if completed > 0 {
            "completed"
        } else if failed > 0 {
            "failed"
        } else {
            "cancelled"
        };
        let error_message = if failed > 0 {
            Some(format!(
                "{failed} of {total} evaluation tasks failed. You can retry them."
            ))
        } else {
            None
        };
        let now = Utc::now().to_rfc3339();
        connection
            .execute(
                r#"
                UPDATE experiments
                SET status = ?1, completed_tasks = ?2, failed_tasks = ?3,
                    completed_at = ?4, updated_at = ?4, error_message = ?5
                WHERE experiment_id = ?6 AND status <> 'cancelled'
                "#,
                params![status, completed, failed, now, error_message, experiment_id],
            )
            .map_err(|error| format!("Could not save final experiment state: {error}"))?;
        Ok(())
    }

    pub fn experiment_detail(&self, experiment_id: &str) -> Result<ExperimentDetail, String> {
        let connection = self.lock_connection()?;
        let experiment = query_experiment(&connection, experiment_id)?;
        let (
            profile_json,
            dimension_ids_json,
            judge_ids_json,
            repetitions,
            output_fields_json,
            planned_exports_json,
            concurrency,
            representation,
            representation_version,
            protocol_kind,
        ): (
            String,
            String,
            String,
            i64,
            String,
            String,
            i64,
            String,
            String,
            String,
        ) = connection
            .query_row(
                r#"
                SELECT profile_snapshot_json, selected_dimension_ids_json,
                       selected_judge_ids_json, repetitions,
                       requested_output_fields_json, planned_exports_json,
                       concurrency, document_representation, document_representation_version,
                       protocol_kind
                FROM experiments WHERE experiment_id = ?1
                "#,
                params![experiment_id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get(6)?,
                        row.get(7)?,
                        row.get(8)?,
                        row.get(9)?,
                    ))
                },
            )
            .map_err(|error| format!("Could not read experiment configuration: {error}"))?;
        let profile = serde_json::from_str(&profile_json)
            .map_err(|error| format!("The profile snapshot is invalid: {error}"))?;
        let documents = query_documents(&connection, experiment_id)?;
        let tasks = query_task_details(&connection, experiment_id, &profile)?;
        let exports = query_exports(&connection, experiment_id)?;

        Ok(ExperimentDetail {
            experiment,
            profile,
            selected_dimension_ids: parse_string_list(&dimension_ids_json, "selected dimensions")?,
            selected_judge_ids: parse_string_list(&judge_ids_json, "selected judges")?,
            repetitions,
            requested_output_fields: parse_string_list(&output_fields_json, "requested outputs")?,
            planned_exports: parse_string_list(&planned_exports_json, "planned exports")?,
            concurrency,
            document_representation: representation,
            document_representation_version: representation_version,
            protocol_kind,
            documents,
            tasks,
            exports,
        })
    }

    pub fn export_data(&self, experiment_id: &str) -> Result<ExportData, String> {
        let detail = self.experiment_detail(experiment_id)?;
        let connection = self.lock_connection()?;
        let (created_at, completed_at): (String, Option<String>) = connection
            .query_row(
                "SELECT created_at, completed_at FROM experiments WHERE experiment_id = ?1",
                params![experiment_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(|error| format!("Could not read export timestamps: {error}"))?;
        let selected_dimensions = detail
            .profile
            .dimensions
            .iter()
            .filter(|dimension| {
                detail
                    .selected_dimension_ids
                    .contains(&dimension.dimension_id)
            })
            .map(|dimension| crate::models::ExportDimension {
                dimension_id: dimension.dimension_id.clone(),
                name: dimension.name.clone(),
                weight: dimension.weight,
                subcriteria: dimension
                    .subcriteria
                    .iter()
                    .map(|subcriterion| crate::models::ExportSubcriterion {
                        subcriterion_id: subcriterion.subcriterion_id.clone(),
                        name: subcriterion.name.clone(),
                    })
                    .collect(),
            })
            .collect();
        let selected_judges = detail
            .profile
            .judges
            .iter()
            .filter(|judge| detail.selected_judge_ids.contains(&judge.judge_id))
            .map(|judge| format!("{} — {}", judge.name, judge.role))
            .collect();

        Ok(ExportData {
            experiment_id: experiment_id.to_string(),
            experiment_name: detail.experiment.name,
            status: detail.experiment.status,
            profile_name: detail.profile.name,
            profile_version: detail.profile.version,
            engine: detail
                .experiment
                .execution_engine
                .unwrap_or_else(|| "Codex".to_string()),
            model: detail.experiment.engine_model,
            evaluation_mode: detail.experiment.evaluation_mode,
            document_representation: detail.document_representation,
            document_representation_version: detail.document_representation_version,
            protocol_kind: detail.protocol_kind,
            selected_dimensions,
            selected_judges,
            repetitions: detail.repetitions,
            requested_output_fields: detail.requested_output_fields,
            completed_tasks: detail.experiment.completed_tasks,
            failed_tasks: detail.experiment.failed_tasks,
            created_at,
            completed_at,
            tasks: detail.tasks,
        })
    }

    pub fn record_export(
        &self,
        experiment_id: &str,
        format: &str,
        file_path: &Path,
        fields: &[String],
    ) -> Result<(), String> {
        self.lock_connection()?
            .execute(
                r#"
                INSERT INTO exports (
                    export_id, experiment_id, format, file_path, fields_json, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                "#,
                params![
                    uuid::Uuid::new_v4().to_string(),
                    experiment_id,
                    format,
                    file_path.display().to_string(),
                    to_json(fields, "export fields")?,
                    Utc::now().to_rfc3339(),
                ],
            )
            .map_err(|error| format!("Could not record the export: {error}"))?;
        Ok(())
    }

    pub fn update_codex_connection(
        &self,
        status: &str,
        authentication_category: Option<&str>,
        account_label: Option<&str>,
        resolved_model: Option<&str>,
        available_models: Option<&[String]>,
    ) -> Result<(), String> {
        self.update_connection_state(
            "Codex",
            status,
            authentication_category,
            account_label,
            resolved_model,
            available_models,
        )
    }

    pub fn update_claude_connection(
        &self,
        status: &str,
        authentication_category: Option<&str>,
        account_label: Option<&str>,
        resolved_model: Option<&str>,
    ) -> Result<(), String> {
        self.update_connection_state(
            "Claude",
            status,
            authentication_category,
            account_label,
            resolved_model,
            None,
        )
    }

    pub fn update_antigravity_connection(
        &self,
        status: &str,
        authentication_category: Option<&str>,
        account_label: Option<&str>,
        resolved_model: Option<&str>,
        available_models: Option<&[String]>,
    ) -> Result<(), String> {
        self.update_connection_state(
            "Antigravity",
            status,
            authentication_category,
            account_label,
            resolved_model,
            available_models,
        )
    }

    pub fn selected_connection_model(&self, provider: &str) -> Result<Option<String>, String> {
        let connection = self.lock_connection()?;
        let metadata = read_connection_metadata(&connection, provider)?;
        Ok(selected_model_from_metadata(provider, &metadata))
    }

    pub fn set_connection_model(&self, provider: &str, model: Option<&str>) -> Result<(), String> {
        validate_connection_provider(provider)?;
        let selected_model = normalize_connection_model(provider, model)?;
        let connection = self.lock_connection()?;
        let mut metadata = read_connection_metadata(&connection, provider)?;
        set_json_field(
            &mut metadata,
            "selectedModel",
            selected_model
                .as_deref()
                .map(Value::from)
                .unwrap_or(Value::Null),
        );
        set_json_field(
            &mut metadata,
            "model",
            selected_model
                .as_deref()
                .map(Value::from)
                .unwrap_or(Value::Null),
        );
        set_json_field(&mut metadata, "resolvedModel", Value::Null);
        let metadata_json = serde_json::to_string(&metadata)
            .map_err(|error| format!("Could not prepare the model setting: {error}"))?;
        connection
            .execute(
                r#"
                UPDATE connection_metadata
                SET status = 'not-checked', last_checked_at = NULL, metadata_json = ?1
                WHERE provider = ?2
                "#,
                params![metadata_json, provider],
            )
            .map_err(|error| format!("Could not save the {provider} model setting: {error}"))?;
        Ok(())
    }

    fn connection_model_for_experiment(&self, provider: &str) -> Result<Option<String>, String> {
        let connection = self.lock_connection()?;
        let metadata = read_connection_metadata(&connection, provider)?;
        Ok(json_string_field(&metadata, "resolvedModel")
            .or_else(|| selected_model_from_metadata(provider, &metadata)))
    }

    fn update_connection_state(
        &self,
        provider: &str,
        status: &str,
        authentication_category: Option<&str>,
        account_label: Option<&str>,
        resolved_model: Option<&str>,
        available_models: Option<&[String]>,
    ) -> Result<(), String> {
        validate_connection_provider(provider)?;
        let connection = self.lock_connection()?;
        let mut metadata = read_connection_metadata(&connection, provider)?;
        if !metadata
            .as_object()
            .is_some_and(|object| object.contains_key("selectedModel"))
        {
            let selected = selected_model_from_metadata(provider, &metadata);
            set_json_field(
                &mut metadata,
                "selectedModel",
                selected.as_deref().map(Value::from).unwrap_or(Value::Null),
            );
        }
        if let Some(model) = resolved_model {
            set_json_field(&mut metadata, "resolvedModel", Value::from(model));
            set_json_field(&mut metadata, "model", Value::from(model));
        }
        if let Some(models) = available_models {
            set_json_field(&mut metadata, "availableModels", json!(models));
        }
        let metadata_json = serde_json::to_string(&metadata)
            .map_err(|error| format!("Could not prepare connection metadata: {error}"))?;
        connection
            .execute(
                r#"
                UPDATE connection_metadata
                SET status = ?1, authentication_category = ?2, account_label = ?3,
                    last_checked_at = ?4, metadata_json = ?5
                WHERE provider = ?6
                "#,
                params![
                    status,
                    authentication_category,
                    account_label,
                    Utc::now().to_rfc3339(),
                    metadata_json,
                    provider,
                ],
            )
            .map_err(|error| format!("Could not save {provider} connection state: {error}"))?;
        Ok(())
    }

    pub(crate) fn lock_connection(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.connection
            .lock()
            .map_err(|_| "The local database is busy.".to_string())
    }
}

fn validate_connection_provider(provider: &str) -> Result<(), String> {
    if matches!(provider, "Codex" | "Claude" | "Antigravity") {
        Ok(())
    } else {
        Err("Choose Codex, Claude Code, or Antigravity CLI before changing the model.".to_string())
    }
}

fn normalize_connection_model(
    provider: &str,
    model: Option<&str>,
) -> Result<Option<String>, String> {
    let model = model.map(str::trim).filter(|value| !value.is_empty());
    if provider == "Codex" && model.is_none() {
        return Err("Choose a Codex model.".to_string());
    }
    if let Some(model) = model {
        if model.len() > 120
            || !model.chars().all(|character| {
                character.is_ascii_alphanumeric()
                    || matches!(character, '-' | '_' | '.' | ':' | '/')
            })
        {
            return Err(
                "Model names may contain only letters, numbers, hyphens, underscores, dots, colons, and slashes."
                    .to_string(),
            );
        }
        return Ok(Some(model.to_string()));
    }
    Ok(None)
}

fn read_connection_metadata(connection: &Connection, provider: &str) -> Result<Value, String> {
    validate_connection_provider(provider)?;
    let metadata: String = connection
        .query_row(
            "SELECT metadata_json FROM connection_metadata WHERE provider = ?1",
            params![provider],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("Could not read {provider} model settings: {error}"))?
        .ok_or_else(|| format!("The {provider} connection could not be found."))?;
    serde_json::from_str(&metadata)
        .ok()
        .filter(Value::is_object)
        .ok_or_else(|| format!("The saved {provider} model settings are invalid."))
}

fn json_string_field(metadata: &Value, field: &str) -> Option<String> {
    metadata
        .get(field)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn selected_model_from_metadata(provider: &str, metadata: &Value) -> Option<String> {
    if metadata
        .as_object()
        .is_some_and(|object| object.contains_key("selectedModel"))
    {
        return json_string_field(metadata, "selectedModel");
    }
    let legacy = json_string_field(metadata, "model")
        .filter(|model| model != "Claude Code default" && model != "Checked after sign-in");
    legacy.or_else(|| (provider == "Codex").then(|| crate::codex::DEFAULT_MODEL.to_string()))
}

fn set_json_field(metadata: &mut Value, field: &str, value: Value) {
    if let Some(object) = metadata.as_object_mut() {
        object.insert(field.to_string(), value);
    }
}

struct ManagedDocument {
    document: crate::models::DocumentCandidate,
    managed_path: PathBuf,
}

struct PlannedDocument {
    document_id: String,
    pair_id: Option<String>,
    blind_slot: Option<String>,
    managed_path: PathBuf,
}

struct BlindDeckIdentity {
    pair_id: String,
    slot: String,
}

struct TaskPlan<'a> {
    task_kind: &'a str,
    phase: i64,
    pair_id: Option<&'a str>,
    blind_slot: Option<&'a str>,
    secondary_document_id: Option<&'a str>,
}

struct TaskRepresentationPlan {
    representation_id: String,
    representation_version: String,
    prompt_version: String,
    rubric_version: String,
    judge_version: String,
}

impl TaskPlan<'_> {
    fn standard() -> Self {
        Self {
            task_kind: "rubric",
            phase: 1,
            pair_id: None,
            blind_slot: None,
            secondary_document_id: None,
        }
    }
}

pub fn initialize_database(app_data_dir: &Path) -> Result<AppState, String> {
    fs::create_dir_all(app_data_dir)
        .map_err(|error| format!("Could not create application storage: {error}"))?;
    fs::create_dir_all(app_data_dir.join("experiments"))
        .map_err(|error| format!("Could not create experiment storage: {error}"))?;
    fs::create_dir_all(app_data_dir.join("profile-exports"))
        .map_err(|error| format!("Could not create profile storage: {error}"))?;
    fs::create_dir_all(app_data_dir.join("profile-sources"))
        .map_err(|error| format!("Could not create profile source storage: {error}"))?;

    let database_path = app_data_dir.join("trieval.sqlite3");
    let mut connection = Connection::open(&database_path)
        .map_err(|error| format!("Could not open the local database: {error}"))?;
    run_migrations(&connection)?;
    seed_initial_data(&mut connection)?;
    recover_interrupted_work(&connection)?;

    Ok(AppState::new(
        connection,
        database_path,
        app_data_dir.to_path_buf(),
    ))
}

fn run_migrations(connection: &Connection) -> Result<(), String> {
    let schema_version = connection
        .query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))
        .map_err(|error| format!("Could not read the database version: {error}"))?;
    if schema_version > CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "This database was created by a newer TriEval version (schema {schema_version})."
        ));
    }
    if schema_version < 1 {
        connection
            .execute_batch(INITIAL_MIGRATION)
            .map_err(|error| format!("Could not create the initial database: {error}"))?;
    }
    if schema_version < 2 {
        connection
            .execute_batch(DOCUMENT_INTAKE_MIGRATION)
            .map_err(|error| format!("Could not add document intake support: {error}"))?;
    }
    if schema_version < 3 {
        connection
            .execute_batch(REAL_EXECUTION_MIGRATION)
            .map_err(|error| format!("Could not add real execution support: {error}"))?;
    }
    if schema_version < 4 {
        connection
            .execute_batch(PROFILE_SOURCE_PACK_MIGRATION)
            .map_err(|error| format!("Could not add Scout profile sources: {error}"))?;
    }
    if schema_version < 5 {
        connection
            .execute_batch(SCOUT_WORKSPACE_MIGRATION)
            .map_err(|error| format!("Could not add the Scout workspace: {error}"))?;
    }
    if schema_version < 6 {
        connection
            .execute_batch(PROVIDER_EXECUTION_MIGRATION)
            .map_err(|error| format!("Could not add selectable provider execution: {error}"))?;
    }
    if schema_version < 7 {
        connection
            .execute_batch(BLIND_REVIEW_PROTOCOL_MIGRATION)
            .map_err(|error| format!("Could not add the blind-review protocol: {error}"))?;
    }
    if schema_version < 8 {
        connection
            .execute_batch(CONTROLLED_REPRESENTATIONS_MIGRATION)
            .map_err(|error| format!("Could not add controlled document representations: {error}"))?;
    }
    Ok(())
}

fn seed_initial_data(connection: &mut Connection) -> Result<(), String> {
    let now = Utc::now().to_rfc3339();
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Could not start database setup: {error}"))?;
    transaction
        .execute(
            r#"
            INSERT OR IGNORE INTO profiles (
                profile_id, name, purpose, is_system, created_at, updated_at
            ) VALUES (
                'venture-pitch-review', 'Venture Pitch Review',
                'Evaluate investor readiness, evidence, narrative, execution risk, and visual deck quality.',
                1, ?1, ?1
            )
            "#,
            params![now],
        )
        .map_err(|error| format!("Could not seed the default profile: {error}"))?;
    transaction
        .execute(
            r#"
            INSERT OR IGNORE INTO profile_versions (
                profile_version_id, profile_id, version, dimension_count,
                judge_count, snapshot_json, created_at
            ) VALUES (
                'venture-pitch-review-v1', 'venture-pitch-review', 1, 5, 10, ?1, ?2
            )
            "#,
            params![DEFAULT_PROFILE, now],
        )
        .map_err(|error| format!("Could not seed the default profile version: {error}"))?;
    transaction
        .execute(
            r#"
            INSERT OR IGNORE INTO profiles (
                profile_id, name, purpose, is_system, created_at, updated_at
            ) VALUES (
                'blind-a5-a8-review', 'Blind A5/A8 Pitch Deck Review',
                'Mirror the official human blind review with four independent 1-7 deck scores before a separate A5/A8 classification.',
                1, ?1, ?1
            )
            "#,
            params![now],
        )
        .map_err(|error| format!("Could not seed the blind-review profile: {error}"))?;
    transaction
        .execute(
            r#"
            INSERT OR IGNORE INTO profile_versions (
                profile_version_id, profile_id, version, dimension_count,
                judge_count, snapshot_json, created_at
            ) VALUES (
                'blind-a5-a8-review-v1', 'blind-a5-a8-review', 1, 4, 1, ?1, ?2
            )
            "#,
            params![BLIND_A5_A8_PROFILE, now],
        )
        .map_err(|error| format!("Could not seed the blind-review profile version: {error}"))?;

    transaction
        .execute(
            "UPDATE connection_metadata SET connection_id = 'antigravity', provider = 'Antigravity', authentication_category = 'Antigravity CLI user configuration' WHERE connection_id = 'gemini' AND NOT EXISTS (SELECT 1 FROM connection_metadata WHERE connection_id = 'antigravity')",
            [],
        )
        .map_err(|error| format!("Could not migrate the Gemini CLI connection: {error}"))?;

    for (id, provider, auth) in [
        ("codex", "Codex", "ChatGPT account"),
        ("scout", "Scout", "Groq API key"),
        ("opik", "Opik", "Opik API key"),
        ("claude", "Claude", "Provider browser sign-in"),
        ("antigravity", "Antigravity", "Antigravity CLI user configuration"),
        ("google-drive", "Google Drive", "Google OAuth and Picker"),
    ] {
        transaction
            .execute(
                r#"
                INSERT OR IGNORE INTO connection_metadata (
                    connection_id, provider, status, authentication_category, metadata_json
                ) VALUES (?1, ?2, 'not-checked', ?3, '{}')
                "#,
                params![id, provider, auth],
            )
            .map_err(|error| format!("Could not seed connection metadata: {error}"))?;
    }
    let scout_model = crate::scout_llm::configured_model();
    let scout_ready = crate::scout_llm::api_key_is_configured();
    transaction
        .execute(
            r#"
            UPDATE connection_metadata
            SET status = ?1, account_label = ?2, last_checked_at = ?3,
                metadata_json = ?4
            WHERE connection_id = 'scout'
            "#,
            params![
                if scout_ready {
                    "ready"
                } else {
                    "setup-required"
                },
                if scout_ready {
                    "GROQ_API_KEY configured"
                } else {
                    "GROQ_API_KEY missing"
                },
                now,
                json!({ "model": scout_model, "keyEnvironmentVariable": "GROQ_API_KEY" })
                    .to_string()
            ],
        )
        .map_err(|error| format!("Could not update Scout connection metadata: {error}"))?;

    let opik_key_ready = std::env::var("OPIK_API_KEY")
        .ok()
        .is_some_and(|value| !value.trim().is_empty());
    let opik_url = std::env::var("OPIK_URL_OVERRIDE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "https://www.comet.com/opik/api".to_string());
    let opik_workspace = std::env::var("OPIK_WORKSPACE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "hku".to_string());
    transaction
        .execute(
            r#"
            UPDATE connection_metadata
            SET status = ?1, account_label = ?2, last_checked_at = ?3,
                metadata_json = ?4
            WHERE connection_id = 'opik'
            "#,
            params![
                if opik_key_ready {
                    "ready"
                } else {
                    "setup-required"
                },
                opik_workspace,
                now,
                json!({
                    "endpointConfigured": true,
                    "endpoint": opik_url,
                    "project": "trieval-scout",
                    "keyEnvironmentVariable": "OPIK_API_KEY"
                })
                .to_string()
            ],
        )
        .map_err(|error| format!("Could not seed Opik connection metadata: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Could not finish database setup: {error}"))
}

fn recover_interrupted_work(connection: &Connection) -> Result<(), String> {
    connection
        .execute(
            "UPDATE evaluation_tasks SET status = 'queued', progress_message = 'Recovered after app restart' WHERE status = 'running'",
            [],
        )
        .map_err(|error| format!("Could not recover interrupted tasks: {error}"))?;
    connection
        .execute(
            "UPDATE experiments SET status = 'paused', updated_at = ?1 WHERE status = 'running'",
            params![Utc::now().to_rfc3339()],
        )
        .map_err(|error| format!("Could not pause interrupted experiments: {error}"))?;
    Ok(())
}

fn validate_create_input(input: &CreateExperimentInput) -> Result<(), String> {
    if input.name.trim().is_empty() {
        return Err("Enter an experiment name.".to_string());
    }
    if !matches!(input.execution_engine.as_str(), "Codex" | "Claude" | "Antigravity") {
        return Err("Choose Codex, Claude Code, or Antigravity CLI as the evaluation engine.".to_string());
    }
    if !matches!(input.protocol_kind.as_str(), "standard" | "blind-a5-a8") {
        return Err("Choose a supported experiment protocol.".to_string());
    }
    if input.protocol_kind == "blind-a5-a8" {
        let required_dimensions = ["informational", "logical", "presentational", "overall"];
        if input.execution_engine != "Codex"
            || input.profile_version_id != "blind-a5-a8-review-v1"
            || input.evaluation_mode != "detailed"
            || input.repetitions != 1
            || input.selected_judge_ids.as_slice() != ["neutral_blind_reviewer"]
            || input.selected_dimension_ids.as_slice() != required_dimensions
        {
            return Err(
                "Blind A5/A8 review requires Codex, the locked blind-review profile, all four dimensions in order, one neutral judge, Detailed mode, and one repetition."
                    .to_string(),
            );
        }
    }
    if !matches!(
        input.source_type.as_str(),
        "local-files" | "folder" | "drive"
    ) {
        return Err("Choose local PDF files or import a public Google Drive folder.".to_string());
    }
    if input.documents.is_empty() {
        return Err("Choose at least one PDF.".to_string());
    }
    if input.output_formats.is_empty()
        || input
            .output_formats
            .iter()
            .any(|format| !matches!(format.as_str(), "xlsx" | "csv" | "json" | "pdf"))
    {
        return Err("Choose one or more supported export formats.".to_string());
    }
    if input.selected_dimension_ids.is_empty() {
        return Err("Choose at least one evaluation dimension.".to_string());
    }
    if input.selected_judge_ids.is_empty() {
        return Err("Choose at least one judge.".to_string());
    }
    if !(1..=MAX_REPETITIONS).contains(&input.repetitions) {
        return Err(format!(
            "Repetitions must be between 1 and {MAX_REPETITIONS}."
        ));
    }
    if !matches!(input.evaluation_mode.as_str(), "efficient" | "detailed") {
        return Err("Choose Efficient or Detailed evaluation mode.".to_string());
    }
    if !(1..=MAX_CONCURRENCY).contains(&input.concurrency) {
        return Err(format!(
            "Concurrency must be between 1 and {MAX_CONCURRENCY}."
        ));
    }
    if !input
        .requested_output_fields
        .iter()
        .any(|field| field == "score")
    {
        return Err("Score is required so results can be compared.".to_string());
    }
    let unique_output_fields = input
        .requested_output_fields
        .iter()
        .collect::<std::collections::HashSet<_>>();
    if unique_output_fields.len() != input.requested_output_fields.len()
        || input
            .requested_output_fields
            .iter()
            .any(|field| !crate::profile_sources::is_valid_output_field(field))
    {
        return Err("Result field names must use unique snake_case names.".to_string());
    }
    Ok(())
}

fn requested_representation(
    input: &CreateExperimentInput,
) -> Result<Option<DocumentRepresentation>, String> {
    DocumentRepresentation::parse(
        input
            .document_representation
            .as_deref()
            .unwrap_or(LEGACY_UNCONTROLLED),
    )
}

fn parse_blind_deck_name(display_name: &str) -> Result<BlindDeckIdentity, String> {
    let stem = display_name
        .strip_suffix(".pdf")
        .or_else(|| display_name.strip_suffix(".PDF"))
        .ok_or_else(|| format!("{display_name} is not a PDF filename."))?;
    let (pair_id, slot) = stem
        .rsplit_once('-')
        .ok_or_else(|| format!("{display_name} must use the name P###-X.pdf or P###-Y.pdf."))?;
    let valid_pair = pair_id.len() == 4
        && pair_id.starts_with('P')
        && pair_id[1..]
            .chars()
            .all(|character| character.is_ascii_digit());
    if !valid_pair || !matches!(slot, "X" | "Y") {
        return Err(format!(
            "{display_name} must use the name P###-X.pdf or P###-Y.pdf."
        ));
    }
    Ok(BlindDeckIdentity {
        pair_id: pair_id.to_string(),
        slot: slot.to_string(),
    })
}

fn validate_blind_pair_documents(
    documents: &[crate::models::DocumentCandidate],
) -> Result<(), String> {
    let mut slots = BTreeMap::<String, HashSet<String>>::new();
    for document in documents {
        let identity = parse_blind_deck_name(&document.display_name)?;
        if !slots
            .entry(identity.pair_id.clone())
            .or_default()
            .insert(identity.slot.clone())
        {
            return Err(format!(
                "{} contains more than one deck in slot {}.",
                identity.pair_id, identity.slot
            ));
        }
    }
    for (pair_id, pair_slots) in &slots {
        if pair_slots.len() != 2 || !pair_slots.contains("X") || !pair_slots.contains("Y") {
            return Err(format!(
                "{pair_id} must include exactly one X deck and one Y deck."
            ));
        }
    }
    Ok(())
}

fn validate_profile_selections(
    profile: &EvaluationProfile,
    input: &CreateExperimentInput,
) -> Result<(), String> {
    if input.selected_dimension_ids.iter().any(|id| {
        !profile
            .dimensions
            .iter()
            .any(|item| &item.dimension_id == id)
    }) {
        return Err("A selected dimension is not part of this profile.".to_string());
    }
    if input
        .selected_judge_ids
        .iter()
        .any(|id| !profile.judges.iter().any(|item| &item.judge_id == id))
    {
        return Err("A selected judge is not part of this profile.".to_string());
    }
    Ok(())
}

fn insert_task(
    transaction: &rusqlite::Transaction<'_>,
    experiment_id: &str,
    document_id: &str,
    judge_id: &str,
    dimensions: &[String],
    repetition: i64,
    plan: TaskPlan<'_>,
    representation: &TaskRepresentationPlan,
) -> Result<(), String> {
    transaction
        .execute(
            r#"
            INSERT INTO evaluation_tasks (
                task_id, experiment_id, document_id, judge_id,
                dimension_ids_json, repetition, status, attempt_count,
                progress_message, task_kind, phase, pair_id, blind_slot,
                secondary_document_id, representation_id, representation_version,
                prompt_version, rubric_version, judge_version
            ) VALUES (
                ?1, ?2, ?3, ?4, ?5, ?6, 'queued', 0, 'Waiting',
                ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16
            )
            "#,
            params![
                uuid::Uuid::new_v4().to_string(),
                experiment_id,
                document_id,
                judge_id,
                to_json(dimensions, "task dimensions")?,
                repetition,
                plan.task_kind,
                plan.phase,
                plan.pair_id,
                plan.blind_slot,
                plan.secondary_document_id,
                representation.representation_id,
                representation.representation_version,
                representation.prompt_version,
                representation.rubric_version,
                representation.judge_version,
            ],
        )
        .map_err(|error| format!("Could not plan an evaluation task: {error}"))?;
    Ok(())
}

fn insert_representation_artifact(
    transaction: &rusqlite::Transaction<'_>,
    document_id: &str,
    artifact: &representation::RepresentationArtifact,
    created_at: &str,
) -> Result<(), String> {
    let metadata = &artifact.metadata;
    let artifact_json = serde_json::to_string(artifact)
        .map_err(|error| format!("Could not serialize the representation artifact: {error}"))?;
    let component_hashes_json = serde_json::to_string(&metadata.component_hashes)
        .map_err(|error| format!("Could not serialize representation component hashes: {error}"))?;
    let render_settings_json = metadata
        .render_settings
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|error| format!("Could not serialize representation render settings: {error}"))?;
    let generation_parameters_json = serde_json::to_string(&metadata.generation_parameters)
        .map_err(|error| format!("Could not serialize representation generation parameters: {error}"))?;
    let artifact_id = format!(
        "{document_id}-{}-{}",
        metadata.representation_id,
        &metadata.artifact_sha256[..16]
    );
    transaction
        .execute(
            r#"
            INSERT INTO representation_artifacts (
                artifact_id, document_id, representation_id, representation_version,
                source_sha256, artifact_sha256, component_hashes_json, page_count,
                character_count, render_settings_json, truncation_status,
                generation_parameters_json, artifact_json, created_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
            ON CONFLICT(document_id, representation_id, representation_version, artifact_sha256)
            DO UPDATE SET artifact_json = excluded.artifact_json
            "#,
            params![
                artifact_id,
                document_id,
                metadata.representation_id,
                metadata.representation_version,
                metadata.source_sha256,
                metadata.artifact_sha256,
                component_hashes_json,
                metadata.page_count as i64,
                metadata.character_count as i64,
                render_settings_json,
                serde_json::to_string(&metadata.truncation_status)
                    .map_err(|error| format!("Could not serialize truncation status: {error}"))?,
                generation_parameters_json,
                artifact_json,
                created_at,
            ],
        )
        .map_err(|error| format!("Could not persist the representation artifact: {error}"))?;
    Ok(())
}

fn update_experiment_counts(
    transaction: &rusqlite::Transaction<'_>,
    task_id: &str,
    now: &str,
) -> Result<(), String> {
    transaction
        .execute(
            r#"
            UPDATE experiments
            SET completed_tasks = (
                    SELECT COUNT(*) FROM evaluation_tasks
                    WHERE experiment_id = experiments.experiment_id AND status = 'completed'
                ),
                failed_tasks = (
                    SELECT COUNT(*) FROM evaluation_tasks
                    WHERE experiment_id = experiments.experiment_id AND status = 'failed'
                ),
                engine_model = COALESCE(
                    (SELECT engine_model FROM evaluation_tasks WHERE task_id = ?1),
                    engine_model
                ),
                updated_at = ?2
            WHERE experiment_id = (
                SELECT experiment_id FROM evaluation_tasks WHERE task_id = ?1
            )
            "#,
            params![task_id, now],
        )
        .map_err(|error| format!("Could not update experiment progress: {error}"))?;
    Ok(())
}

fn load_profile(
    connection: &Connection,
    profile_version_id: &str,
) -> Result<EvaluationProfile, String> {
    let snapshot: String = connection
        .query_row(
            "SELECT snapshot_json FROM profile_versions WHERE profile_version_id = ?1",
            params![profile_version_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("Could not read the profile: {error}"))?
        .ok_or_else(|| "The selected profile was not found.".to_string())?;
    serde_json::from_str(&snapshot).map_err(|error| format!("The profile is invalid: {error}"))
}

fn query_profiles(connection: &Connection) -> Result<Vec<ProfileSummary>, String> {
    let mut statement = connection
        .prepare(
            r#"
            SELECT p.profile_id, pv.profile_version_id, p.name, p.purpose, pv.version,
                   pv.dimension_count, pv.judge_count, p.is_system
            FROM profiles p
            JOIN profile_versions pv ON pv.profile_id = p.profile_id
            WHERE p.archived_at IS NULL
              AND pv.version = (
                  SELECT MAX(latest.version) FROM profile_versions latest
                  WHERE latest.profile_id = p.profile_id
              )
            ORDER BY p.is_system DESC, p.updated_at DESC
            "#,
        )
        .map_err(|error| format!("Could not read profiles: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok(ProfileSummary {
                profile_id: row.get(0)?,
                profile_version_id: row.get(1)?,
                name: row.get(2)?,
                purpose: row.get(3)?,
                version: row.get(4)?,
                dimension_count: row.get(5)?,
                judge_count: row.get(6)?,
                is_system: row.get::<_, i64>(7)? == 1,
            })
        })
        .map_err(|error| format!("Could not map profiles: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not load profiles: {error}"))
}

fn experiment_query() -> &'static str {
    r#"
    SELECT
        e.experiment_id, e.name, p.name, e.status, e.execution_engine,
        e.engine_model, e.evaluation_mode, e.total_tasks, e.completed_tasks,
        e.failed_tasks, e.started_at, e.updated_at,
        (SELECT COUNT(*) FROM experiment_documents d WHERE d.experiment_id = e.experiment_id),
        (SELECT COUNT(*) FROM evaluation_tasks t WHERE t.experiment_id = e.experiment_id AND t.status = 'running'),
        e.error_message
    FROM experiments e
    JOIN profile_versions pv ON pv.profile_version_id = e.profile_version_id
    JOIN profiles p ON p.profile_id = pv.profile_id
    "#
}

fn map_experiment(row: &rusqlite::Row<'_>) -> rusqlite::Result<ExperimentSummary> {
    let total_tasks: i64 = row.get(7)?;
    let completed_tasks: i64 = row.get(8)?;
    let failed_tasks: i64 = row.get(9)?;
    let running_tasks: i64 = row.get(13)?;
    let terminal_tasks = completed_tasks + failed_tasks;
    Ok(ExperimentSummary {
        experiment_id: row.get(0)?,
        name: row.get(1)?,
        profile_name: row.get(2)?,
        status: row.get(3)?,
        execution_engine: row.get(4)?,
        engine_model: row.get(5)?,
        evaluation_mode: row.get(6)?,
        total_tasks,
        completed_tasks,
        failed_tasks,
        waiting_tasks: (total_tasks - terminal_tasks - running_tasks).max(0),
        running_tasks,
        document_count: row.get(12)?,
        progress_percent: if total_tasks > 0 {
            (terminal_tasks as f64 / total_tasks as f64) * 100.0
        } else {
            0.0
        },
        error_message: row.get(14)?,
        started_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

fn query_experiments(connection: &Connection) -> Result<Vec<ExperimentSummary>, String> {
    let sql = format!(
        "{} ORDER BY CASE e.status WHEN 'running' THEN 0 WHEN 'paused' THEN 1 WHEN 'queued' THEN 2 ELSE 3 END, e.updated_at DESC",
        experiment_query()
    );
    let mut statement = connection
        .prepare(&sql)
        .map_err(|error| format!("Could not read experiments: {error}"))?;
    let rows = statement
        .query_map([], map_experiment)
        .map_err(|error| format!("Could not map experiments: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not load experiments: {error}"))
}

fn query_experiment(
    connection: &Connection,
    experiment_id: &str,
) -> Result<ExperimentSummary, String> {
    let sql = format!("{} WHERE e.experiment_id = ?1", experiment_query());
    connection
        .query_row(&sql, params![experiment_id], map_experiment)
        .optional()
        .map_err(|error| format!("Could not read the experiment: {error}"))?
        .ok_or_else(|| "The experiment could not be found.".to_string())
}

fn query_connections(connection: &Connection) -> Result<Vec<ConnectionSummary>, String> {
    let mut statement = connection
        .prepare(
            r#"
            SELECT connection_id, provider, status, authentication_category,
                   account_label, last_checked_at, metadata_json
            FROM connection_metadata
            WHERE connection_id IN ('codex', 'claude', 'antigravity')
            ORDER BY CASE provider
                WHEN 'Codex' THEN 1
                WHEN 'Claude' THEN 2
                WHEN 'Antigravity' THEN 3
                ELSE 4
            END
            "#,
        )
        .map_err(|error| format!("Could not read connections: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            let provider: String = row.get(1)?;
            let metadata_json: String = row.get(6)?;
            let metadata = serde_json::from_str::<Value>(&metadata_json)
                .ok()
                .filter(Value::is_object)
                .unwrap_or_else(|| json!({}));
            let model = selected_model_from_metadata(&provider, &metadata);
            let resolved_model = if metadata
                .as_object()
                .is_some_and(|object| object.contains_key("resolvedModel"))
            {
                json_string_field(&metadata, "resolvedModel")
            } else {
                json_string_field(&metadata, "model")
            };
            let available_models = metadata
                .get("availableModels")
                .and_then(Value::as_array)
                .map(|models| {
                    models
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_default();
            Ok(ConnectionSummary {
                connection_id: row.get(0)?,
                provider,
                status: row.get(2)?,
                authentication_category: row.get(3)?,
                account_label: row.get(4)?,
                last_checked_at: row.get(5)?,
                model,
                resolved_model,
                available_models,
            })
        })
        .map_err(|error| format!("Could not map connections: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not load connections: {error}"))
}

fn query_documents(
    connection: &Connection,
    experiment_id: &str,
) -> Result<Vec<ExperimentDocumentDetail>, String> {
    let mut statement = connection
        .prepare(
            r#"
            SELECT document_id, display_name, page_count, file_size, validation_status,
                   pair_id, blind_slot
            FROM experiment_documents WHERE experiment_id = ?1 ORDER BY display_name
            "#,
        )
        .map_err(|error| format!("Could not read experiment documents: {error}"))?;
    let rows = statement
        .query_map(params![experiment_id], |row| {
            Ok(ExperimentDocumentDetail {
                document_id: row.get(0)?,
                display_name: row.get(1)?,
                page_count: row.get(2)?,
                file_size: row.get(3)?,
                validation_status: row.get(4)?,
                pair_id: row.get(5)?,
                blind_slot: row.get(6)?,
            })
        })
        .map_err(|error| format!("Could not map experiment documents: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not load experiment documents: {error}"))
}

fn query_task_details(
    connection: &Connection,
    experiment_id: &str,
    profile: &EvaluationProfile,
) -> Result<Vec<EvaluationTaskDetail>, String> {
    let mut statement = connection
        .prepare(
            r#"
            SELECT t.task_id, t.document_id, d.display_name, t.judge_id,
                   t.dimension_ids_json, t.repetition, t.status, t.attempt_count,
                   t.progress_message, t.error_json, r.result_json, r.engine_metadata_json,
                   t.task_kind, t.phase, t.pair_id, t.blind_slot,
                   t.representation_id, t.representation_version, t.representation_hash,
                   t.source_sha256, t.prompt_version, t.rubric_version, t.judge_version,
                   t.latency_ms
            FROM evaluation_tasks t
            JOIN experiment_documents d ON d.document_id = t.document_id
            LEFT JOIN evaluation_results r ON r.task_id = t.task_id
            WHERE t.experiment_id = ?1
            ORDER BY d.display_name, t.judge_id, t.repetition, t.task_id
            "#,
        )
        .map_err(|error| format!("Could not read evaluation tasks: {error}"))?;
    let rows = statement
        .query_map(params![experiment_id], |row| {
            let judge_id: String = row.get(3)?;
            let dimension_json: String = row.get(4)?;
            let error_json: Option<String> = row.get(9)?;
            let result_json: Option<String> = row.get(10)?;
            let metadata_json: Option<String> = row.get(11)?;
            Ok(EvaluationTaskDetail {
                task_id: row.get(0)?,
                document_id: row.get(1)?,
                document_name: row.get(2)?,
                judge_name: profile
                    .judges
                    .iter()
                    .find(|judge| judge.judge_id == judge_id)
                    .map(|judge| judge.name.clone())
                    .unwrap_or_else(|| judge_id.clone()),
                judge_id,
                dimension_ids: serde_json::from_str(&dimension_json).unwrap_or_default(),
                repetition: row.get(5)?,
                status: row.get(6)?,
                attempt_count: row.get(7)?,
                progress_message: row.get(8)?,
                error_message: error_json.and_then(|raw| {
                    serde_json::from_str::<Value>(&raw).ok().and_then(|value| {
                        value
                            .get("message")
                            .and_then(Value::as_str)
                            .map(str::to_string)
                    })
                }),
                result: result_json.and_then(|raw| serde_json::from_str(&raw).ok()),
                engine_metadata: metadata_json.and_then(|raw| serde_json::from_str(&raw).ok()),
                task_kind: row.get(12)?,
                phase: row.get(13)?,
                pair_id: row.get(14)?,
                blind_slot: row.get(15)?,
                representation_id: row.get(16)?,
                representation_version: row.get(17)?,
                representation_hash: row.get(18)?,
                source_sha256: row.get(19)?,
                prompt_version: row.get(20)?,
                rubric_version: row.get(21)?,
                judge_version: row.get(22)?,
                latency_ms: row.get(23)?,
            })
        })
        .map_err(|error| format!("Could not map evaluation tasks: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not load evaluation tasks: {error}"))
}

fn query_exports(
    connection: &Connection,
    experiment_id: &str,
) -> Result<Vec<ExportSummary>, String> {
    let mut statement = connection
        .prepare(
            r#"
            SELECT export_id, format, file_path, created_at
            FROM exports WHERE experiment_id = ?1 ORDER BY created_at DESC
            "#,
        )
        .map_err(|error| format!("Could not read exports: {error}"))?;
    let rows = statement
        .query_map(params![experiment_id], |row| {
            Ok(ExportSummary {
                export_id: row.get(0)?,
                format: row.get(1)?,
                file_path: row.get(2)?,
                created_at: row.get(3)?,
            })
        })
        .map_err(|error| format!("Could not map exports: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not load exports: {error}"))
}

fn parse_string_list(raw: &str, label: &str) -> Result<Vec<String>, String> {
    serde_json::from_str(raw).map_err(|error| format!("Could not read {label}: {error}"))
}

fn to_json<T: serde::Serialize + ?Sized>(value: &T, label: &str) -> Result<String, String> {
    serde_json::to_string(value).map_err(|error| format!("Could not prepare {label}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        DocumentSelection, DraftProfileInput, ProfileSourceSelection, SaveEvaluationProfileInput,
        SaveProfileInput,
    };

    fn temporary_database_directory() -> PathBuf {
        std::env::temp_dir().join(format!("trieval-db-test-{}", uuid::Uuid::new_v4()))
    }

    fn input_for(pdf_path: &Path) -> CreateExperimentInput {
        CreateExperimentInput {
            name: "Real local run".to_string(),
            profile_version_id: "venture-pitch-review-v1".to_string(),
            execution_engine: "Codex".to_string(),
            source_type: "local-files".to_string(),
            output_formats: vec!["xlsx".to_string(), "json".to_string()],
            documents: vec![DocumentSelection {
                source_path: pdf_path.display().to_string(),
                source_type: "local-files".to_string(),
            }],
            selected_dimension_ids: vec!["evidence_traction".to_string()],
            selected_judge_ids: vec!["data_metrics".to_string()],
            repetitions: 1,
            evaluation_mode: "efficient".to_string(),
            requested_output_fields: vec!["score".to_string(), "evidence".to_string()],
            custom_output_instruction: None,
            concurrency: 1,
            document_representation: None,
            protocol_kind: "standard".to_string(),
        }
    }

    #[test]
    fn saves_editable_provider_model_defaults() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary database directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");

        state
            .set_connection_model("Codex", Some("gpt-custom"))
            .expect("a Codex model should be saved");
        state
            .set_connection_model("Claude", Some("sonnet"))
            .expect("a Claude alias should be saved");
        state
            .update_codex_connection(
                "ready",
                Some("ChatGPT account"),
                Some("test@example.com"),
                Some("gpt-custom"),
                Some(&["gpt-custom".to_string(), "gpt-other".to_string()]),
            )
            .expect("the Codex model should be verified");
        state
            .update_claude_connection(
                "ready",
                Some("Claude subscription"),
                Some("Connection verified"),
                Some("claude-sonnet-test"),
            )
            .expect("the Claude model should be verified");

        let snapshot = state.snapshot().expect("connections should be readable");
        let codex = snapshot
            .connections
            .iter()
            .find(|connection| connection.provider == "Codex")
            .expect("Codex should be present");
        assert_eq!(codex.model.as_deref(), Some("gpt-custom"));
        assert_eq!(codex.resolved_model.as_deref(), Some("gpt-custom"));
        assert_eq!(codex.available_models, ["gpt-custom", "gpt-other"]);
        let claude = snapshot
            .connections
            .iter()
            .find(|connection| connection.provider == "Claude")
            .expect("Claude should be present");
        assert_eq!(claude.model.as_deref(), Some("sonnet"));
        assert_eq!(claude.resolved_model.as_deref(), Some("claude-sonnet-test"));

        state
            .set_connection_model("Claude", None)
            .expect("Claude should allow its provider default");
        assert_eq!(
            state
                .selected_connection_model("Claude")
                .expect("the Claude selection should be readable"),
            None
        );
        assert!(state.set_connection_model("Codex", None).is_err());
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn snapshots_the_selected_model_before_tasks_are_queued() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary database directory should exist");
        let pdf_path = directory.join("source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Source");
        let state = initialize_database(&directory).expect("database should initialize");
        state
            .set_connection_model("Codex", Some("gpt-first"))
            .expect("the first model should be saved");

        let experiment_id = state
            .create_experiment(&input_for(&pdf_path))
            .expect("the experiment should be created");
        state
            .set_connection_model("Codex", Some("gpt-second"))
            .expect("the later default should be saved");
        state
            .set_experiment_status(&experiment_id, "running")
            .expect("the experiment should start");
        let task = state
            .claim_next_task(&experiment_id)
            .expect("the task should be claimable")
            .expect("one task should exist");

        assert_eq!(task.model.as_deref(), Some("gpt-first"));
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn accepts_up_to_twenty_concurrent_tasks() {
        let mut input = input_for(Path::new("/tmp/source.pdf"));
        input.concurrency = 20;
        validate_create_input(&input).expect("twenty concurrent tasks should be accepted");

        input.concurrency = 21;
        assert_eq!(
            validate_create_input(&input),
            Err("Concurrency must be between 1 and 20.".to_string())
        );
    }

    #[test]
    fn blind_protocol_plans_eight_isolated_rubrics_before_one_classification() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let x_path = directory.join("P001-X.pdf");
        let y_path = directory.join("P001-Y.pdf");
        crate::documents::write_test_pdf(&x_path, "Deck X evidence");
        crate::documents::write_test_pdf(&y_path, "Deck Y later evidence");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&x_path);
        input.name = "Blind pilot".to_string();
        input.profile_version_id = "blind-a5-a8-review-v1".to_string();
        input.execution_engine = "Codex".to_string();
        input.documents = vec![
            DocumentSelection {
                source_path: x_path.display().to_string(),
                source_type: "local-files".to_string(),
            },
            DocumentSelection {
                source_path: y_path.display().to_string(),
                source_type: "local-files".to_string(),
            },
        ];
        input.selected_dimension_ids = vec![
            "informational".to_string(),
            "logical".to_string(),
            "presentational".to_string(),
            "overall".to_string(),
        ];
        input.selected_judge_ids = vec!["neutral_blind_reviewer".to_string()];
        input.evaluation_mode = "detailed".to_string();
        input.repetitions = 1;
        input.protocol_kind = "blind-a5-a8".to_string();

        let experiment_id = state
            .create_experiment(&input)
            .expect("blind experiment should be planned");
        let detail = state
            .experiment_detail(&experiment_id)
            .expect("blind experiment should load");
        assert_eq!(detail.protocol_kind, "blind-a5-a8");
        assert_eq!(
            detail
                .tasks
                .iter()
                .filter(|task| task.task_kind == "rubric")
                .count(),
            8
        );
        assert_eq!(
            detail
                .tasks
                .iter()
                .filter(|task| task.task_kind == "classification")
                .count(),
            1
        );
        assert!(detail
            .documents
            .iter()
            .all(|document| document.pair_id.as_deref() == Some("P001")));

        state
            .set_experiment_status(&experiment_id, "running")
            .expect("experiment should start");
        for _ in 0..8 {
            let task = state
                .claim_next_task(&experiment_id)
                .expect("rubric claim should succeed")
                .expect("a rubric task should be available");
            assert_eq!(task.task_kind, "rubric");
            state
                .lock_connection()
                .expect("database lock")
                .execute(
                    "UPDATE evaluation_tasks SET status = 'completed' WHERE task_id = ?1",
                    params![task.task_id],
                )
                .expect("rubric should seal");
        }
        let classification = state
            .claim_next_task(&experiment_id)
            .expect("classification claim should succeed")
            .expect("classification should unlock after all rubrics");
        assert_eq!(classification.task_kind, "classification");
        assert_eq!(classification.pair_id.as_deref(), Some("P001"));
        assert!(classification.dimensions.is_empty());
        assert!(classification.secondary_document_path.is_some());
    }

    #[test]
    #[ignore = "requires the official blind deck files, an authenticated Codex app-server, and network access"]
    fn real_two_pair_blind_codex_smoke() {
        let source_directory = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(
            "../../pitch_deck_pdf_evaluation_workspace/deployments/blind-review-official-v1/deck-files-official-v1",
        );
        let source_paths = ["P001-X.pdf", "P001-Y.pdf", "P148-X.pdf", "P148-Y.pdf"]
            .map(|name| source_directory.join(name));
        for path in &source_paths {
            assert!(
                path.is_file(),
                "missing official smoke deck: {}",
                path.display()
            );
        }
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&source_paths[0]);
        input.name = "Real two-pair blind smoke".to_string();
        input.profile_version_id = "blind-a5-a8-review-v1".to_string();
        input.documents = source_paths
            .iter()
            .map(|path| DocumentSelection {
                source_path: path.display().to_string(),
                source_type: "local-files".to_string(),
            })
            .collect();
        input.output_formats = vec!["csv".to_string(), "json".to_string(), "pdf".to_string()];
        input.selected_dimension_ids = vec![
            "informational".to_string(),
            "logical".to_string(),
            "presentational".to_string(),
            "overall".to_string(),
        ];
        input.selected_judge_ids = vec!["neutral_blind_reviewer".to_string()];
        input.repetitions = 1;
        input.evaluation_mode = "detailed".to_string();
        input.requested_output_fields = vec![
            "score".to_string(),
            "evidence".to_string(),
            "reasoning".to_string(),
        ];
        input.concurrency = 2;
        input.protocol_kind = "blind-a5-a8".to_string();

        let experiment_id = state
            .create_experiment(&input)
            .expect("real blind experiment should be created");
        state
            .set_experiment_status(&experiment_id, "running")
            .expect("real blind experiment should start");
        let mut task_kinds = Vec::new();
        while let Some(task) = state
            .claim_next_task(&experiment_id)
            .expect("real blind task should claim")
        {
            eprintln!(
                "running {} {} {}",
                task.task_kind,
                task.pair_id.as_deref().unwrap_or("standard"),
                task.document_name
            );
            let evaluation =
                crate::codex::evaluate_task(&task).expect("real blind Codex task should complete");
            state
                .complete_task(&task.task_id, &evaluation)
                .expect("real blind task should checkpoint");
            task_kinds.push(task.task_kind);
        }
        assert_eq!(task_kinds.len(), 18);
        assert!(task_kinds[..16].iter().all(|kind| kind == "rubric"));
        assert!(task_kinds[16..].iter().all(|kind| kind == "classification"));
        state
            .finalize_experiment(&experiment_id)
            .expect("real blind experiment should finalize");
        let detail = state
            .experiment_detail(&experiment_id)
            .expect("real blind results should load");
        assert_eq!(detail.experiment.completed_tasks, 18);
        assert_eq!(detail.experiment.failed_tasks, 0);
        for task in detail
            .tasks
            .iter()
            .filter(|task| task.task_kind == "classification")
        {
            let result = task
                .result
                .as_ref()
                .expect("classification result should exist");
            assert!(matches!(
                result.get("guessed_a8_deck_slot").and_then(Value::as_str),
                Some("X" | "Y")
            ));
            assert!(result.get("dimension_results").is_none());
        }

        let export_directory = directory.join("exports");
        let csv =
            crate::exports::export_experiment(&state, &experiment_id, "csv", &export_directory)
                .expect("human-compatible CSV should export");
        let csv_text = fs::read_to_string(csv.file_path).expect("CSV should be readable");
        assert!(
            csv_text.starts_with("study_id,rater_id,pair_id,deck_id,deck_slot,informational_1to7")
        );
        assert_eq!(csv_text.lines().count(), 5);
    }

    #[test]
    #[ignore = "requires the official blind deck files, an authenticated Codex app-server, and network access"]
    fn real_ten_pair_concurrent_blind_pilot() {
        let source_directory = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(
            "../../pitch_deck_pdf_evaluation_workspace/deployments/blind-review-official-v1/deck-files-official-v1",
        );
        let pair_ids = [
            "P055", "P137", "P029", "P059", "P162", "P036", "P082", "P124", "P142", "P097",
        ];
        let source_paths = pair_ids
            .iter()
            .flat_map(|pair_id| {
                ["X", "Y"].map(|slot| source_directory.join(format!("{pair_id}-{slot}.pdf")))
            })
            .collect::<Vec<_>>();
        for path in &source_paths {
            assert!(
                path.is_file(),
                "missing official pilot deck: {}",
                path.display()
            );
        }

        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        eprintln!("pilot database: {}", directory.display());
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&source_paths[0]);
        input.name = "AI blind 10-pair concurrency-6 pilot".to_string();
        input.profile_version_id = "blind-a5-a8-review-v1".to_string();
        input.documents = source_paths
            .iter()
            .map(|path| DocumentSelection {
                source_path: path.display().to_string(),
                source_type: "local-files".to_string(),
            })
            .collect();
        input.output_formats = vec!["csv".to_string(), "json".to_string(), "pdf".to_string()];
        input.selected_dimension_ids = vec![
            "informational".to_string(),
            "logical".to_string(),
            "presentational".to_string(),
            "overall".to_string(),
        ];
        input.selected_judge_ids = vec!["neutral_blind_reviewer".to_string()];
        input.repetitions = 1;
        input.evaluation_mode = "detailed".to_string();
        input.requested_output_fields = vec![
            "score".to_string(),
            "evidence".to_string(),
            "reasoning".to_string(),
        ];
        input.concurrency = 6;
        input.protocol_kind = "blind-a5-a8".to_string();

        let experiment_id = state
            .create_experiment(&input)
            .expect("concurrent pilot should be created");
        state
            .set_experiment_status(&experiment_id, "running")
            .expect("concurrent pilot should start");
        crate::runner::spawn_experiment(state.clone(), experiment_id.clone())
            .expect("concurrent runner should start");

        let started = std::time::Instant::now();
        let deadline = started + std::time::Duration::from_secs(20 * 60);
        let mut last_counts = None;
        loop {
            assert!(
                std::time::Instant::now() < deadline,
                "concurrent pilot exceeded twenty minutes"
            );
            let detail = state
                .experiment_detail(&experiment_id)
                .expect("concurrent pilot should remain readable");
            let counts = (
                detail.experiment.completed_tasks,
                detail.experiment.running_tasks,
                detail.experiment.waiting_tasks,
                detail.experiment.failed_tasks,
            );
            if last_counts != Some(counts) {
                eprintln!(
                    "progress: completed={} running={} waiting={} failed={} elapsed={:.1}s",
                    counts.0,
                    counts.1,
                    counts.2,
                    counts.3,
                    started.elapsed().as_secs_f64()
                );
                last_counts = Some(counts);
            }
            if matches!(
                detail.experiment.status.as_str(),
                "completed" | "failed" | "cancelled"
            ) {
                assert_eq!(detail.experiment.failed_tasks, 0);
                assert_eq!(detail.experiment.completed_tasks, 90);
                assert_eq!(detail.tasks.len(), 90);
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(2));
        }

        let connection = state.lock_connection().expect("pilot database lock");
        let (last_rubric_completion, first_classification_start): (String, String) = connection
            .query_row(
                r#"
                SELECT
                    (SELECT MAX(completed_at) FROM evaluation_tasks
                     WHERE experiment_id = ?1 AND task_kind = 'rubric'),
                    (SELECT MIN(started_at) FROM evaluation_tasks
                     WHERE experiment_id = ?1 AND task_kind = 'classification')
                "#,
                params![experiment_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("phase timestamps should be available");
        assert!(first_classification_start >= last_rubric_completion);
        let thread_count: i64 = connection
            .query_row(
                r#"
                SELECT COUNT(DISTINCT json_extract(r.engine_metadata_json, '$.threadId'))
                FROM evaluation_results r
                JOIN evaluation_tasks t USING(task_id)
                WHERE t.experiment_id = ?1
                "#,
                params![experiment_id],
                |row| row.get(0),
            )
            .expect("thread identifiers should be recorded");
        assert_eq!(thread_count, 90);
        let isolated_classifications: i64 = connection
            .query_row(
                r#"
                SELECT COUNT(*)
                FROM evaluation_results r
                JOIN evaluation_tasks t USING(task_id)
                WHERE t.experiment_id = ?1
                  AND t.task_kind = 'classification'
                  AND json_extract(r.engine_metadata_json, '$.scoreAccess') = 'none'
                  AND json_extract(r.engine_metadata_json, '$.groundTruthAccess') = 'none'
                "#,
                params![experiment_id],
                |row| row.get(0),
            )
            .expect("classification isolation metadata should be recorded");
        assert_eq!(isolated_classifications, 10);
        drop(connection);

        let export_directory = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../pilot-results/ten-pair-concurrency-6");
        fs::create_dir_all(&export_directory).expect("pilot export directory should exist");
        for format in ["csv", "json", "pdf"] {
            let output = crate::exports::export_experiment(
                &state,
                &experiment_id,
                format,
                &export_directory,
            )
            .expect("pilot export should succeed");
            eprintln!("exported {}: {}", output.format, output.file_path);
        }
        eprintln!(
            "pilot complete: experiment={} elapsed={:.1}s",
            experiment_id,
            started.elapsed().as_secs_f64()
        );
    }

    #[test]
    #[ignore = "requires official blind decks, an authenticated Codex app-server, and network access"]
    fn real_configurable_blind_codex_run() {
        let source_directory = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(
            "../../pitch_deck_pdf_evaluation_workspace/deployments/blind-review-official-v1/deck-files-official-v1",
        );
        let pair_selection = std::env::var("TRIEVAL_BLIND_RUN_PAIR_IDS")
            .expect("set TRIEVAL_BLIND_RUN_PAIR_IDS to comma-separated P### identifiers or ALL");
        let pair_ids = if pair_selection.eq_ignore_ascii_case("all") {
            (1..=162)
                .map(|number| format!("P{number:03}"))
                .collect::<Vec<_>>()
        } else {
            pair_selection
                .split(',')
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
                .collect::<Vec<_>>()
        };
        assert!(!pair_ids.is_empty(), "at least one pair must be selected");
        let concurrency = std::env::var("TRIEVAL_BLIND_RUN_CONCURRENCY")
            .unwrap_or_else(|_| "20".to_string())
            .parse::<i64>()
            .expect("TRIEVAL_BLIND_RUN_CONCURRENCY must be an integer");
        assert!(
            (1..=MAX_CONCURRENCY).contains(&concurrency),
            "concurrency must be within the application limit"
        );
        let timeout_minutes = std::env::var("TRIEVAL_BLIND_RUN_TIMEOUT_MINUTES")
            .unwrap_or_else(|_| "180".to_string())
            .parse::<u64>()
            .expect("TRIEVAL_BLIND_RUN_TIMEOUT_MINUTES must be an integer");
        let output_directory = PathBuf::from(
            std::env::var("TRIEVAL_BLIND_RUN_OUTPUT_DIR")
                .expect("set TRIEVAL_BLIND_RUN_OUTPUT_DIR to a durable output directory"),
        );
        let source_paths = pair_ids
            .iter()
            .flat_map(|pair_id| {
                ["X", "Y"].map(|slot| source_directory.join(format!("{pair_id}-{slot}.pdf")))
            })
            .collect::<Vec<_>>();
        for path in &source_paths {
            assert!(path.is_file(), "missing official deck: {}", path.display());
        }

        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary database directory should exist");
        eprintln!("run database: {}", directory.display());
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&source_paths[0]);
        input.name = format!(
            "AI blind {}-pair concurrency-{concurrency} run",
            pair_ids.len()
        );
        input.profile_version_id = "blind-a5-a8-review-v1".to_string();
        input.documents = source_paths
            .iter()
            .map(|path| DocumentSelection {
                source_path: path.display().to_string(),
                source_type: "local-files".to_string(),
            })
            .collect();
        input.output_formats = vec!["csv".to_string(), "json".to_string(), "pdf".to_string()];
        input.selected_dimension_ids = vec![
            "informational".to_string(),
            "logical".to_string(),
            "presentational".to_string(),
            "overall".to_string(),
        ];
        input.selected_judge_ids = vec!["neutral_blind_reviewer".to_string()];
        input.repetitions = 1;
        input.evaluation_mode = "detailed".to_string();
        input.requested_output_fields = vec![
            "score".to_string(),
            "evidence".to_string(),
            "reasoning".to_string(),
        ];
        input.concurrency = concurrency;
        input.protocol_kind = "blind-a5-a8".to_string();

        let experiment_id = state
            .create_experiment(&input)
            .expect("blind run should be created");
        state
            .set_experiment_status(&experiment_id, "running")
            .expect("blind run should start");
        crate::runner::spawn_experiment(state.clone(), experiment_id.clone())
            .expect("blind runner should start");

        let expected_tasks = (pair_ids.len() * 9) as i64;
        let started = std::time::Instant::now();
        let deadline = started + std::time::Duration::from_secs(timeout_minutes * 60);
        let mut last_counts = None;
        loop {
            assert!(
                std::time::Instant::now() < deadline,
                "blind run exceeded {timeout_minutes} minutes"
            );
            let detail = state
                .experiment_detail(&experiment_id)
                .expect("blind run should remain readable");
            let counts = (
                detail.experiment.completed_tasks,
                detail.experiment.running_tasks,
                detail.experiment.waiting_tasks,
                detail.experiment.failed_tasks,
            );
            if last_counts != Some(counts) {
                eprintln!(
                    "progress: completed={} running={} waiting={} failed={} elapsed={:.1}s",
                    counts.0,
                    counts.1,
                    counts.2,
                    counts.3,
                    started.elapsed().as_secs_f64()
                );
                last_counts = Some(counts);
            }
            if matches!(
                detail.experiment.status.as_str(),
                "completed" | "failed" | "cancelled"
            ) {
                assert_eq!(detail.experiment.failed_tasks, 0);
                assert_eq!(detail.experiment.completed_tasks, expected_tasks);
                assert_eq!(detail.tasks.len() as i64, expected_tasks);
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(2));
        }

        let connection = state.lock_connection().expect("blind run database lock");
        let (last_rubric_completion, first_classification_start): (String, String) = connection
            .query_row(
                r#"
                SELECT
                    (SELECT MAX(completed_at) FROM evaluation_tasks
                     WHERE experiment_id = ?1 AND task_kind = 'rubric'),
                    (SELECT MIN(started_at) FROM evaluation_tasks
                     WHERE experiment_id = ?1 AND task_kind = 'classification')
                "#,
                params![experiment_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("phase timestamps should be available");
        assert!(first_classification_start >= last_rubric_completion);
        let thread_count: i64 = connection
            .query_row(
                r#"
                SELECT COUNT(DISTINCT json_extract(r.engine_metadata_json, '$.threadId'))
                FROM evaluation_results r
                JOIN evaluation_tasks t USING(task_id)
                WHERE t.experiment_id = ?1
                "#,
                params![experiment_id],
                |row| row.get(0),
            )
            .expect("thread identifiers should be recorded");
        assert_eq!(thread_count, expected_tasks);
        let isolated_classifications: i64 = connection
            .query_row(
                r#"
                SELECT COUNT(*)
                FROM evaluation_results r
                JOIN evaluation_tasks t USING(task_id)
                WHERE t.experiment_id = ?1
                  AND t.task_kind = 'classification'
                  AND json_extract(r.engine_metadata_json, '$.scoreAccess') = 'none'
                  AND json_extract(r.engine_metadata_json, '$.groundTruthAccess') = 'none'
                "#,
                params![experiment_id],
                |row| row.get(0),
            )
            .expect("classification isolation metadata should be recorded");
        assert_eq!(isolated_classifications, pair_ids.len() as i64);
        drop(connection);

        fs::create_dir_all(&output_directory).expect("output directory should exist");
        for format in ["csv", "json", "pdf"] {
            let output = crate::exports::export_experiment(
                &state,
                &experiment_id,
                format,
                &output_directory,
            )
            .expect("blind run export should succeed");
            eprintln!("exported {}: {}", output.format, output.file_path);
        }
        eprintln!(
            "blind run complete: experiment={} pairs={} concurrency={} elapsed={:.1}s",
            experiment_id,
            pair_ids.len(),
            concurrency,
            started.elapsed().as_secs_f64()
        );
    }

    #[test]
    fn plans_a_real_single_pdf_experiment_without_demo_rows() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Source");
        let state = initialize_database(&directory).expect("database should initialize");

        let experiment_id = state
            .create_experiment(&input_for(&pdf_path))
            .expect("experiment should save");
        let snapshot = state.snapshot().expect("snapshot should load");
        assert_eq!(
            snapshot
                .connections
                .iter()
                .map(|connection| connection.provider.as_str())
                .collect::<Vec<_>>(),
            vec!["Codex", "Claude", "Antigravity"]
        );
        assert!(snapshot
            .experiments
            .iter()
            .all(|experiment| { experiment.experiment_id != "demo-market-readiness" }));
        let experiment = snapshot
            .experiments
            .iter()
            .find(|experiment| experiment.experiment_id == experiment_id)
            .expect("experiment should be listed");
        assert_eq!(experiment.status, "queued");
        assert_eq!(experiment.total_tasks, 1);
        assert_eq!(experiment.document_count, 1);

        state
            .set_experiment_status(&experiment_id, "running")
            .expect("experiment should start");
        let task = state
            .claim_next_task(&experiment_id)
            .expect("task query should work")
            .expect("task should exist");
        assert_eq!(task.dimensions[0].dimension_id, "evidence_traction");
        assert_eq!(task.judge.judge_id, "data_metrics");

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn creates_and_links_a_controlled_text_linear_artifact() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Controlled source");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&pdf_path);
        input.document_representation = Some("text_linear".to_string());

        let experiment_id = state
            .create_experiment(&input)
            .expect("controlled experiment should be created");
        let detail = state
            .experiment_detail(&experiment_id)
            .expect("controlled experiment should load");
        assert_eq!(detail.document_representation, "text_linear");
        assert_eq!(detail.document_representation_version, "1");
        assert_eq!(detail.tasks[0].representation_id, "text_linear");
        assert_eq!(detail.tasks[0].representation_version, "1");
        assert!(detail.tasks[0].representation_hash.is_some());
        assert!(detail.tasks[0].source_sha256.is_some());

        state
            .set_experiment_status(&experiment_id, "running")
            .expect("controlled experiment should start");
        let task = state
            .claim_next_task(&experiment_id)
            .expect("controlled task should claim")
            .expect("controlled task should exist");
        let artifact = task
            .representation
            .expect("controlled task should have an artifact");
        match artifact.payload {
            representation::RepresentationPayload::TextLinear { text_path } => {
                assert!(text_path.is_file());
                assert!(!text_path
                    .parent()
                    .expect("text artifact parent")
                    .join("page_images")
                    .exists());
            }
            _ => panic!("expected a text_linear payload"),
        }

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn creates_an_experiment_from_an_imported_drive_pdf() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("drive-source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Drive source");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&pdf_path);
        input.source_type = "drive".to_string();
        input.documents[0].source_type = "drive".to_string();

        let experiment_id = state
            .create_experiment(&input)
            .expect("a Drive-backed experiment should satisfy the database constraints");
        let detail = state
            .experiment_detail(&experiment_id)
            .expect("the Drive-backed experiment should be readable");

        assert_eq!(detail.experiment.document_count, 1);
        assert_eq!(detail.tasks.len(), 1);
        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn preserves_the_selected_claude_engine_in_the_manifest_and_task() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Source");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&pdf_path);
        input.execution_engine = "Claude".to_string();

        let experiment_id = state
            .create_experiment(&input)
            .expect("Claude experiment should save");
        let experiment = state
            .snapshot()
            .expect("snapshot should load")
            .experiments
            .into_iter()
            .find(|experiment| experiment.experiment_id == experiment_id)
            .expect("experiment should be listed");
        assert_eq!(experiment.execution_engine.as_deref(), Some("Claude"));

        state
            .set_experiment_status(&experiment_id, "running")
            .expect("experiment should start");
        let task = state
            .claim_next_task(&experiment_id)
            .expect("task query should work")
            .expect("task should exist");
        assert_eq!(task.execution_engine, "Claude");

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn saves_a_manual_profile_without_a_source_pack_or_scout_draft() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        profile.profile_id = String::new();
        profile.name = "Manual profile".to_string();
        profile.read_only = false;
        profile.source_pack_id = None;

        let profile_version_id = state
            .save_evaluation_profile(&SaveEvaluationProfileInput { profile })
            .expect("manual profile should save without Scout or a source pack");
        let saved = state
            .profile_definition(&profile_version_id)
            .expect("manual profile should load");
        assert_eq!(saved.name, "Manual profile");
        assert!(saved.source_pack_id.is_none());
        assert!(!saved.profile_id.is_empty());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn rejects_unplanned_or_invalid_configuration() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Source");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut input = input_for(&pdf_path);
        input.selected_dimension_ids.clear();
        assert!(state.create_experiment(&input).is_err());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires an installed, authenticated Codex app-server and network access"]
    fn real_codex_pdf_to_sqlite_to_exports_round_trip() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("real-source.pdf");
        crate::documents::write_test_pdf(&pdf_path, "Real Codex integration test");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut manual_profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        manual_profile.profile_id = String::new();
        manual_profile.name = "Real manual profile".to_string();
        manual_profile.read_only = false;
        manual_profile.source_pack_id = None;
        manual_profile.prompt_name = "Real evaluator prompt".to_string();
        manual_profile.prompt_template = [
            "Judge: {{judge_name}} — {{judge_title}}",
            "Expertise: {{judge_expertise}}",
            "Style: {{judge_personality}}",
            "Strategy: {{judge_investment_strategy}}",
            "Judge prompt: {{judge_prompt}}",
            "Criteria: {{criteria_list}}",
            "Guidance: {{guidance_prompt}}",
            "Examples: {{example_scores_json}}",
            "Deck: {{deck_content}}",
        ]
        .join("\n");
        manual_profile.evaluator_instructions = manual_profile.prompt_template.clone();
        let profile_version_id = state
            .save_evaluation_profile(&SaveEvaluationProfileInput {
                profile: manual_profile,
            })
            .expect("manual profile should save before the real experiment");
        let mut experiment_input = input_for(&pdf_path);
        experiment_input.profile_version_id = profile_version_id;
        let experiment_id = state
            .create_experiment(&experiment_input)
            .expect("experiment should be created");
        state
            .set_experiment_status(&experiment_id, "running")
            .expect("experiment should start");
        let task = state
            .claim_next_task(&experiment_id)
            .expect("task query should work")
            .expect("task should exist");
        let evaluation =
            crate::codex::evaluate_task(&task).expect("real Codex evaluation should complete");
        state
            .complete_task(&task.task_id, &evaluation)
            .expect("result should checkpoint");
        state
            .finalize_experiment(&experiment_id)
            .expect("experiment should finalize");

        let detail = state
            .experiment_detail(&experiment_id)
            .expect("detail should load");
        assert_eq!(detail.experiment.status, "completed");
        assert_eq!(detail.experiment.completed_tasks, 1);
        assert!(detail.tasks[0].result.is_some());
        for format in ["xlsx", "csv", "json", "pdf"] {
            let download_directory = directory.join("Downloads");
            let outcome = crate::exports::export_experiment(
                &state,
                &experiment_id,
                format,
                &download_directory,
            )
            .expect("export should complete");
            assert!(Path::new(&outcome.file_path).is_file());
            assert!(Path::new(&outcome.file_path).starts_with(&download_directory));
        }

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires an installed, authenticated Claude Code and network access"]
    fn real_claude_pdf_to_sqlite_round_trip() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("real-claude-source.pdf");
        crate::documents::write_test_pdf(
            &pdf_path,
            "The company reports twelve paying customers and HKD 240,000 in signed pilots.",
        );
        let state = initialize_database(&directory).expect("database should initialize");
        let mut experiment_input = input_for(&pdf_path);
        experiment_input.execution_engine = "Claude".to_string();
        let experiment_id = state
            .create_experiment(&experiment_input)
            .expect("Claude experiment should be created");
        state
            .set_experiment_status(&experiment_id, "running")
            .expect("experiment should start");
        let task = state
            .claim_next_task(&experiment_id)
            .expect("task query should work")
            .expect("task should exist");
        let evaluation =
            crate::claude::evaluate_task(&task).expect("real Claude evaluation should complete");
        state
            .complete_task(&task.task_id, &evaluation)
            .expect("result should checkpoint");
        state
            .finalize_experiment(&experiment_id)
            .expect("experiment should finalize");

        let detail = state
            .experiment_detail(&experiment_id)
            .expect("detail should load");
        assert_eq!(detail.experiment.status, "completed");
        assert_eq!(detail.experiment.completed_tasks, 1);
        assert!(detail.tasks[0].result.is_some());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires GROQ_API_KEY and network access"]
    fn real_source_pack_to_saved_profile_round_trip() {
        let directory = temporary_database_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let source_path = directory.join("synthetic-rubric.xlsx");
        crate::exports::write_test_profile_xlsx(&source_path);
        let state = initialize_database(&directory).expect("database should initialize");
        let draft = crate::profile_sources::create_profile_draft(
            &state,
            &DraftProfileInput {
                name: "Real source-pack integration test".to_string(),
                goal: "Create a reusable evaluation profile grounded only in this source. Preserve explicit scoring rubrics and create distinct synthetic evaluator personas.".to_string(),
                sources: vec![ProfileSourceSelection {
                    source_path: source_path.display().to_string(),
                }],
            },
        )
        .expect("Scout should create a valid editable profile");
        let profile_version_id = state
            .save_profile_draft(&SaveProfileInput {
                draft_id: draft.draft_id,
                source_pack_id: draft.source_pack_id,
                profile: draft.profile,
            })
            .expect("the validated profile should save");
        let saved = state
            .profile_definition(&profile_version_id)
            .expect("the saved profile should load");
        assert!(!saved.read_only);
        assert!(!saved.dimensions.is_empty());
        assert!(!saved.judges.is_empty());
        assert_eq!(saved.preferred_model.as_deref(), Some("gpt-5.6-terra"));
        assert_eq!(saved.preferred_reasoning_effort.as_deref(), Some("medium"));

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }
}
