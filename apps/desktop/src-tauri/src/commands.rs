use tauri::{AppHandle, Manager, State};

use crate::{
    claude, codex, gemini,
    db::AppState,
    documents, exports,
    models::{
        CodexLoginStart, CreateExperimentInput, CreateExperimentOutcome, DashboardSnapshot,
        DocumentInspection, DraftProfileInput, EvaluationProfile, ExperimentDetail, ExportOutcome,
        ProfileDraftOutcome, ProfileSourceInspection, SaveEvaluationProfileInput, SaveProfileInput,
        SaveProfileOutcome, ScoutApprovalInput, ScoutApprovalOutcome, ScoutSessionSnapshot,
        ScoutTurnInput, ScoutTurnOutcome,
    },
    profile_sources, runner, scout,
};

#[tauri::command]
pub fn get_dashboard_snapshot(state: State<'_, AppState>) -> Result<DashboardSnapshot, String> {
    state.snapshot()
}

#[tauri::command]
pub fn get_profile_definition(
    state: State<'_, AppState>,
    profile_version_id: String,
) -> Result<EvaluationProfile, String> {
    state.profile_definition(&profile_version_id)
}

#[tauri::command]
pub async fn create_and_start_experiment(
    state: State<'_, AppState>,
    input: CreateExperimentInput,
) -> Result<CreateExperimentOutcome, String> {
    let worker_state = state.inner().clone();
    let experiment_id = tauri::async_runtime::spawn_blocking(move || {
        let experiment_id = worker_state.create_experiment(&input)?;
        worker_state.set_experiment_status(&experiment_id, "running")?;
        runner::spawn_experiment(worker_state, experiment_id.clone())?;
        Ok::<_, String>(experiment_id)
    })
    .await
    .map_err(|error| format!("The experiment setup stopped unexpectedly: {error}"))??;
    Ok(CreateExperimentOutcome {
        experiment_id,
        snapshot: state.snapshot()?,
    })
}

#[tauri::command]
pub async fn inspect_local_documents(
    paths: Vec<String>,
    source_type: String,
) -> Result<DocumentInspection, String> {
    tauri::async_runtime::spawn_blocking(move || {
        documents::inspect_local_sources(&paths, &source_type)
    })
    .await
    .map_err(|error| format!("The document inspection task stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn inspect_public_google_drive_folder(
    state: State<'_, AppState>,
    folder_link: String,
) -> Result<DocumentInspection, String> {
    let app_data_dir = state.app_data_dir().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        documents::inspect_public_google_drive_folder(&app_data_dir, &folder_link)
    })
    .await
    .map_err(|error| format!("The Google Drive import stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn inspect_profile_sources(
    paths: Vec<String>,
) -> Result<ProfileSourceInspection, String> {
    tauri::async_runtime::spawn_blocking(move || profile_sources::inspect_sources(&paths))
        .await
        .map_err(|error| format!("The profile source inspection stopped unexpectedly: {error}"))
}

#[tauri::command]
pub async fn draft_profile_from_sources(
    state: State<'_, AppState>,
    input: DraftProfileInput,
) -> Result<ProfileDraftOutcome, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        profile_sources::create_profile_draft(&worker_state, &input)
    })
    .await
    .map_err(|error| format!("Scout stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn save_profile_draft(
    state: State<'_, AppState>,
    input: SaveProfileInput,
) -> Result<SaveProfileOutcome, String> {
    let worker_state = state.inner().clone();
    let profile_version_id =
        tauri::async_runtime::spawn_blocking(move || worker_state.save_profile_draft(&input))
            .await
            .map_err(|error| format!("The profile save stopped unexpectedly: {error}"))??;
    Ok(SaveProfileOutcome {
        profile_version_id,
        snapshot: state.snapshot()?,
    })
}

#[tauri::command]
pub async fn save_evaluation_profile(
    state: State<'_, AppState>,
    input: SaveEvaluationProfileInput,
) -> Result<SaveProfileOutcome, String> {
    let worker_state = state.inner().clone();
    let profile_version_id =
        tauri::async_runtime::spawn_blocking(move || worker_state.save_evaluation_profile(&input))
            .await
            .map_err(|error| format!("The profile save stopped unexpectedly: {error}"))??;
    Ok(SaveProfileOutcome {
        profile_version_id,
        snapshot: state.snapshot()?,
    })
}

#[tauri::command]
pub fn get_scout_session(
    state: State<'_, AppState>,
    session_id: Option<String>,
    profile_id: Option<String>,
) -> Result<ScoutSessionSnapshot, String> {
    scout::load_session(state.inner(), session_id, profile_id)
}

#[tauri::command]
pub fn clear_scout_sessions(state: State<'_, AppState>) -> Result<(), String> {
    scout::clear_sessions(state.inner())
}

#[tauri::command]
pub async fn send_scout_message(
    state: State<'_, AppState>,
    input: ScoutTurnInput,
) -> Result<ScoutTurnOutcome, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || scout::run_turn(&worker_state, &input))
        .await
        .map_err(|error| format!("Scout stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn decide_scout_approval(
    state: State<'_, AppState>,
    input: ScoutApprovalInput,
) -> Result<ScoutApprovalOutcome, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || scout::decide_approval(&worker_state, &input))
        .await
        .map_err(|error| format!("The Scout approval stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub fn set_experiment_status(
    state: State<'_, AppState>,
    experiment_id: String,
    status: String,
) -> Result<DashboardSnapshot, String> {
    state.set_experiment_status(&experiment_id, &status)?;
    if status == "running" {
        runner::spawn_experiment(state.inner().clone(), experiment_id)?;
    }
    state.snapshot()
}

#[tauri::command]
pub fn retry_failed_tasks(
    state: State<'_, AppState>,
    experiment_id: String,
) -> Result<DashboardSnapshot, String> {
    state.retry_failed_tasks(&experiment_id)?;
    runner::spawn_experiment(state.inner().clone(), experiment_id)?;
    state.snapshot()
}

#[tauri::command]
pub fn get_experiment_detail(
    state: State<'_, AppState>,
    experiment_id: String,
) -> Result<ExperimentDetail, String> {
    state.experiment_detail(&experiment_id)
}

#[tauri::command]
pub async fn refresh_codex_connection(
    state: State<'_, AppState>,
) -> Result<DashboardSnapshot, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let selected_model = worker_state
            .selected_connection_model("Codex")?
            .unwrap_or_else(|| codex::DEFAULT_MODEL.to_string());
        match codex::inspect_account(&selected_model) {
            Ok(account) => worker_state.update_codex_connection(
                if account.configuration_error.is_some() {
                    "error"
                } else if account.ready {
                    "ready"
                } else {
                    "signed-out"
                },
                account
                    .configuration_error
                    .as_deref()
                    .or(account.authentication_category.as_deref()),
                account.account_label.as_deref(),
                account.model.as_deref(),
                Some(&account.available_models),
            ),
            Err(error) => worker_state.update_codex_connection(
                if error.contains("not installed") {
                    "not-installed"
                } else {
                    "error"
                },
                Some(&error),
                None,
                None,
                None,
            ),
        }
    })
    .await
    .map_err(|error| format!("The Codex connection check stopped unexpectedly: {error}"))??;
    state.snapshot()
}

#[tauri::command]
pub async fn begin_codex_login() -> Result<CodexLoginStart, String> {
    tauri::async_runtime::spawn_blocking(codex::begin_chatgpt_login)
        .await
        .map_err(|error| format!("The Codex sign-in flow stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn refresh_claude_connection(
    state: State<'_, AppState>,
) -> Result<DashboardSnapshot, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let selected_model = worker_state.selected_connection_model("Claude")?;
        match claude::verify_account(selected_model.as_deref()) {
            Ok(account) => worker_state.update_claude_connection(
                if account.ready { "ready" } else { "signed-out" },
                account.authentication_category.as_deref(),
                account.account_label.as_deref(),
                account.model.as_deref(),
            ),
            Err(error) => {
                let status = if error.contains("not installed") {
                    "not-installed"
                } else if error.contains("needs sign-in")
                    || error.contains("authentication")
                    || error.contains("Please run /login")
                {
                    "signed-out"
                } else {
                    "error"
                };
                worker_state.update_claude_connection(status, Some(&error), None, None)
            }
        }?;
        worker_state.snapshot()
    })
    .await
    .map_err(|error| format!("The Claude connection check stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn begin_claude_login(state: State<'_, AppState>) -> Result<DashboardSnapshot, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        claude::begin_login(worker_state.app_data_dir())?;
        worker_state.update_claude_connection(
            "sign-in-opened",
            Some("Claude Code account"),
            Some("Complete sign-in in the Claude window"),
            None,
        )?;
        worker_state.snapshot()
    })
    .await
    .map_err(|error| format!("The Claude sign-in flow stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn refresh_antigravity_connection(
    state: State<'_, AppState>,
) -> Result<DashboardSnapshot, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let selected_model = worker_state.selected_connection_model("Antigravity")?;
        match gemini::verify_account(selected_model.as_deref()) {
            Ok(account) => worker_state.update_antigravity_connection(
                if account.ready { "ready" } else { "signed-out" },
                account.authentication_category.as_deref(),
                account.account_label.as_deref(),
                account.model.as_deref(),
                Some(&account.available_models),
            ),
            Err(error) => {
                let status = if error.contains("not installed") {
                    "not-installed"
                } else if error.contains("authentication") || error.contains("sign-in") {
                    "signed-out"
                } else {
                    "error"
                };
                worker_state.update_antigravity_connection(status, Some(&error), None, None, None)
            }
        }?;
        worker_state.snapshot()
    })
    .await
    .map_err(|error| format!("The Antigravity CLI connection check stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub async fn begin_antigravity_login(state: State<'_, AppState>) -> Result<DashboardSnapshot, String> {
    let worker_state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        gemini::begin_login(worker_state.app_data_dir())?;
        worker_state.update_antigravity_connection(
            "sign-in-opened",
            Some("Antigravity CLI account"),
            Some("Complete sign-in in the Antigravity CLI window"),
            None,
            None,
        )?;
        worker_state.snapshot()
    })
    .await
    .map_err(|error| format!("The Antigravity CLI sign-in flow stopped unexpectedly: {error}"))?
}

#[tauri::command]
pub fn set_connection_model(
    state: State<'_, AppState>,
    provider: String,
    model: Option<String>,
) -> Result<DashboardSnapshot, String> {
    state.set_connection_model(&provider, model.as_deref())?;
    state.snapshot()
}

#[tauri::command]
pub async fn export_experiment(
    app: AppHandle,
    state: State<'_, AppState>,
    experiment_id: String,
    format: String,
) -> Result<ExportOutcome, String> {
    let worker_state = state.inner().clone();
    let download_directory = app
        .path()
        .download_dir()
        .map_err(|error| format!("TriEval could not locate your Downloads folder: {error}"))?;
    tauri::async_runtime::spawn_blocking(move || {
        exports::export_experiment(&worker_state, &experiment_id, &format, &download_directory)
    })
    .await
    .map_err(|error| format!("The export task stopped unexpectedly: {error}"))?
}
