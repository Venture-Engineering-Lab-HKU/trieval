use std::{
    collections::HashSet,
    sync::{Mutex, OnceLock},
    thread,
    time::Duration,
};

use crate::{claude, codex, db::AppState, gemini};

static ACTIVE_EXPERIMENTS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

pub fn spawn_experiment(state: AppState, experiment_id: String) -> Result<bool, String> {
    let active = ACTIVE_EXPERIMENTS.get_or_init(|| Mutex::new(HashSet::new()));
    {
        let mut active = active
            .lock()
            .map_err(|_| "The local runner registry is unavailable.".to_string())?;
        if !active.insert(experiment_id.clone()) {
            return Ok(false);
        }
    }

    let concurrency = state.experiment_concurrency(&experiment_id)?;
    thread::spawn(move || {
        let mut workers = Vec::new();
        for _ in 0..concurrency {
            let worker_state = state.clone();
            let worker_experiment_id = experiment_id.clone();
            workers.push(thread::spawn(move || {
                run_worker(worker_state, &worker_experiment_id);
            }));
        }
        for worker in workers {
            let _ = worker.join();
        }
        if matches!(
            state.experiment_status(&experiment_id).as_deref(),
            Ok("running" | "queued")
        ) {
            let _ = state.finalize_experiment(&experiment_id);
        }
        if let Ok(mut active) = ACTIVE_EXPERIMENTS
            .get_or_init(|| Mutex::new(HashSet::new()))
            .lock()
        {
            active.remove(&experiment_id);
        }
    });
    Ok(true)
}

fn run_worker(state: AppState, experiment_id: &str) {
    loop {
        let status = match state.experiment_status(experiment_id) {
            Ok(status) => status,
            Err(_) => return,
        };
        match status.as_str() {
            "paused" => {
                thread::sleep(Duration::from_millis(400));
                continue;
            }
            "cancelled" | "completed" | "failed" => return,
            "running" => {}
            "queued" => {
                thread::sleep(Duration::from_millis(150));
                continue;
            }
            _ => return,
        }

        let task = match state.claim_next_task(experiment_id) {
            Ok(Some(task)) => task,
            Ok(None) => {
                match state.has_pending_or_running_tasks(experiment_id) {
                    Ok(true) => thread::sleep(Duration::from_millis(250)),
                    _ => return,
                }
                continue;
            }
            Err(_) => return,
        };

        let mut attempt_errors = Vec::new();
        for attempt in 1..=2 {
            let provider = match task.execution_engine.as_str() {
                "Claude" => "Claude Code",
                "Antigravity" | "Gemini" => "Antigravity CLI",
                _ => "Codex",
            };
            let message = if attempt == 1 {
                format!("Running an isolated {provider} evaluation")
            } else {
                format!("Retrying structured {provider} output")
            };
            let _ = state.update_task_progress(&task.task_id, &message);
            let evaluation = match task.execution_engine.as_str() {
                "Codex" => codex::evaluate_task(&task),
                "Claude" => claude::evaluate_task(&task),
                "Antigravity" | "Gemini" => gemini::evaluate_task(&task),
                other => Err(format!(
                    "The saved evaluation engine {other} is not supported."
                )),
            };
            match evaluation {
                Ok(evaluation) => {
                    let _ = state.complete_task(&task.task_id, &evaluation);
                    attempt_errors.clear();
                    break;
                }
                Err(error) => {
                    attempt_errors.push(format!("Attempt {attempt}: {error}"));
                    if attempt == 1 {
                        thread::sleep(Duration::from_secs(2));
                    }
                }
            }
        }
        if !attempt_errors.is_empty() {
            let _ = state.fail_task(&task.task_id, &attempt_errors.join("\n"));
        }
    }
}
