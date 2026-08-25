mod claude;
mod codex;
mod commands;
mod db;
mod documents;
mod environment;
mod exports;
mod models;
mod opik;
mod pdf_render;
mod profile_sources;
mod runner;
mod scout;
mod scout_llm;

use std::{path::Path, thread, time::Duration};

use tauri::Manager;

pub fn run_headless_team_audit(
    input_directory: &Path,
    state_directory: &Path,
    output_directory: &Path,
    concurrency: i64,
) -> Result<(), String> {
    environment::load_runtime_environment(state_directory, None)?;
    let state = db::initialize_database(state_directory)?;

    let requested_model = state
        .selected_connection_model("Codex")?
        .unwrap_or_else(|| codex::DEFAULT_MODEL.to_string());
    let account = codex::inspect_account(&requested_model)?;
    if let Some(error) = account.configuration_error.as_deref() {
        return Err(error.to_string());
    }
    if !account.ready {
        return Err("Codex is signed out. Sign in to Codex with ChatGPT, then rerun.".to_string());
    }
    state.update_codex_connection(
        "ready",
        account.authentication_category.as_deref(),
        account.account_label.as_deref(),
        account.model.as_deref(),
        Some(&account.available_models),
    )?;

    let inspection =
        documents::inspect_local_sources(&[input_directory.display().to_string()], "folder")?;
    if !inspection.issues.is_empty() {
        let detail = inspection
            .issues
            .iter()
            .map(|issue| format!("{}: {}", issue.display_name, issue.message))
            .collect::<Vec<_>>()
            .join("; ");
        return Err(format!("One or more PDFs failed validation: {detail}"));
    }
    let documents = inspection
        .documents
        .into_iter()
        .filter(|document| document.validation_status == "ready")
        .map(|document| models::DocumentSelection {
            source_path: document.source_path,
            source_type: "folder".to_string(),
        })
        .collect::<Vec<_>>();
    if documents.is_empty() {
        return Err("The input directory contains no valid PDF files.".to_string());
    }

    eprintln!(
        "Starting visual Codex team-composition audit for {} PDFs with concurrency {}.",
        documents.len(),
        concurrency.clamp(1, 20)
    );
    let input = models::CreateExperimentInput {
        name: "All A8 Codex visual team composition audit".to_string(),
        profile_version_id: "team-composition-audit-v1".to_string(),
        execution_engine: "Codex".to_string(),
        source_type: "folder".to_string(),
        output_formats: vec![
            "xlsx".to_string(),
            "csv".to_string(),
            "json".to_string(),
            "pdf".to_string(),
        ],
        documents,
        selected_dimension_ids: vec!["team_composition_audit".to_string()],
        selected_judge_ids: vec!["codex_team_auditor".to_string()],
        repetitions: 1,
        evaluation_mode: "detailed".to_string(),
        requested_output_fields: vec!["score".to_string()],
        custom_output_instruction: None,
        concurrency: concurrency.clamp(1, 20),
        protocol_kind: "standard".to_string(),
    };
    let experiment_id = state.create_experiment(&input)?;
    state.set_experiment_status(&experiment_id, "running")?;
    runner::spawn_experiment(state.clone(), experiment_id.clone())?;

    let mut last_progress = None;
    loop {
        let detail = state.experiment_detail(&experiment_id)?;
        let completed = detail
            .tasks
            .iter()
            .filter(|task| task.status == "completed")
            .count();
        let failed = detail
            .tasks
            .iter()
            .filter(|task| task.status == "failed")
            .count();
        let running = detail
            .tasks
            .iter()
            .filter(|task| task.status == "running")
            .count();
        let queued = detail
            .tasks
            .iter()
            .filter(|task| task.status == "queued")
            .count();
        let progress = (completed, failed, running, queued);
        if last_progress != Some(progress) {
            eprintln!(
                "Progress: {completed} completed, {failed} failed, {running} running, {queued} queued."
            );
            last_progress = Some(progress);
        }
        if running == 0 && queued == 0 {
            break;
        }
        thread::sleep(Duration::from_secs(5));
    }

    state.finalize_experiment(&experiment_id)?;
    let detail = state.experiment_detail(&experiment_id)?;
    std::fs::create_dir_all(output_directory)
        .map_err(|error| format!("Could not create the output directory: {error}"))?;
    for format in ["xlsx", "csv", "json", "pdf"] {
        let outcome = exports::export_experiment(&state, &experiment_id, format, output_directory)?;
        eprintln!("Exported {}", outcome.file_path);
    }
    eprintln!(
        "Finished experiment {}: {} completed, {} failed.",
        experiment_id, detail.experiment.completed_tasks, detail.experiment.failed_tasks
    );
    if detail.experiment.failed_tasks > 0 {
        return Err(format!(
            "{} PDF audits failed after automatic task retries.",
            detail.experiment.failed_tasks
        ));
    }
    Ok(())
}

pub fn resume_headless_team_audit(
    state_directory: &Path,
    experiment_id: &str,
    output_directory: &Path,
) -> Result<(), String> {
    environment::load_runtime_environment(state_directory, None)?;
    let state = db::initialize_database(state_directory)?;
    let requested_model = state
        .selected_connection_model("Codex")?
        .unwrap_or_else(|| codex::DEFAULT_MODEL.to_string());
    let account = codex::inspect_account(&requested_model)?;
    if let Some(error) = account.configuration_error.as_deref() {
        return Err(error.to_string());
    }
    if !account.ready {
        return Err("Codex is signed out. Sign in to Codex with ChatGPT, then rerun.".to_string());
    }
    state.update_codex_connection(
        "ready",
        account.authentication_category.as_deref(),
        account.account_label.as_deref(),
        account.model.as_deref(),
        Some(&account.available_models),
    )?;

    let retried = state.retry_failed_tasks(experiment_id)?;
    eprintln!("Retrying {retried} failed visual deck audits.");
    runner::spawn_experiment(state.clone(), experiment_id.to_string())?;
    let mut last_progress = None;
    loop {
        let detail = state.experiment_detail(experiment_id)?;
        let completed = detail
            .tasks
            .iter()
            .filter(|task| task.status == "completed")
            .count();
        let failed = detail
            .tasks
            .iter()
            .filter(|task| task.status == "failed")
            .count();
        let running = detail
            .tasks
            .iter()
            .filter(|task| task.status == "running")
            .count();
        let queued = detail
            .tasks
            .iter()
            .filter(|task| task.status == "queued")
            .count();
        let progress = (completed, failed, running, queued);
        if last_progress != Some(progress) {
            eprintln!(
                "Progress: {completed} completed, {failed} failed, {running} running, {queued} queued."
            );
            last_progress = Some(progress);
        }
        if running == 0 && queued == 0 {
            break;
        }
        thread::sleep(Duration::from_secs(5));
    }

    state.finalize_experiment(experiment_id)?;
    let detail = state.experiment_detail(experiment_id)?;
    std::fs::create_dir_all(output_directory)
        .map_err(|error| format!("Could not create the output directory: {error}"))?;
    for format in ["xlsx", "csv", "json", "pdf"] {
        let outcome = exports::export_experiment(&state, experiment_id, format, output_directory)?;
        eprintln!("Exported {}", outcome.file_path);
    }
    eprintln!(
        "Finished experiment {}: {} completed, {} failed.",
        experiment_id, detail.experiment.completed_tasks, detail.experiment.failed_tasks
    );
    if detail.experiment.failed_tasks > 0 {
        return Err(format!(
            "{} PDF audits still failed after the corrected rerun.",
            detail.experiment.failed_tasks
        ));
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|error| format!("Could not locate application storage: {error}"))?;
            let resource_dir = app.path().resource_dir().ok();
            environment::load_runtime_environment(&app_data_dir, resource_dir.as_deref())?;
            let state = db::initialize_database(&app_data_dir)?;
            scout::clear_sessions(&state)?;
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_dashboard_snapshot,
            commands::get_profile_definition,
            commands::inspect_local_documents,
            commands::inspect_public_google_drive_folder,
            commands::inspect_profile_sources,
            commands::draft_profile_from_sources,
            commands::save_profile_draft,
            commands::save_evaluation_profile,
            commands::get_scout_session,
            commands::clear_scout_sessions,
            commands::send_scout_message,
            commands::decide_scout_approval,
            commands::create_and_start_experiment,
            commands::set_experiment_status,
            commands::retry_failed_tasks,
            commands::get_experiment_detail,
            commands::refresh_codex_connection,
            commands::begin_codex_login,
            commands::refresh_claude_connection,
            commands::begin_claude_login,
            commands::set_connection_model,
            commands::export_experiment,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Trieval Desktop");
}
