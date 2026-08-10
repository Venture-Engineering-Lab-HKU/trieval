mod claude;
mod codex;
mod commands;
mod db;
mod documents;
mod environment;
mod exports;
mod gemini;
mod models;
mod opik;
mod pdf_render;
mod profile_sources;
mod representation;
mod runner;
mod scout;
mod scout_llm;

use tauri::Manager;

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
            commands::refresh_antigravity_connection,
            commands::begin_antigravity_login,
            commands::set_connection_model,
            commands::export_experiment,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Trieval Desktop");
}
