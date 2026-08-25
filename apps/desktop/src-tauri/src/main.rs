#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let arguments = std::env::args().collect::<Vec<_>>();
    if arguments.get(1).map(String::as_str) == Some("--headless-team-audit") {
        if arguments.len() != 6 {
            eprintln!(
                "Usage: trieval-experiment-desktop --headless-team-audit INPUT_DIR STATE_DIR OUTPUT_DIR CONCURRENCY"
            );
            std::process::exit(2);
        }
        let concurrency = arguments[5].parse::<i64>().unwrap_or(20);
        if let Err(error) = trieval_experiment_desktop_lib::run_headless_team_audit(
            std::path::Path::new(&arguments[2]),
            std::path::Path::new(&arguments[3]),
            std::path::Path::new(&arguments[4]),
            concurrency,
        ) {
            eprintln!("Team audit failed: {error}");
            std::process::exit(1);
        }
        return;
    }
    if arguments.get(1).map(String::as_str) == Some("--resume-headless-team-audit") {
        if arguments.len() != 5 {
            eprintln!(
                "Usage: trieval-experiment-desktop --resume-headless-team-audit STATE_DIR EXPERIMENT_ID OUTPUT_DIR"
            );
            std::process::exit(2);
        }
        if let Err(error) = trieval_experiment_desktop_lib::resume_headless_team_audit(
            std::path::Path::new(&arguments[2]),
            &arguments[3],
            std::path::Path::new(&arguments[4]),
        ) {
            eprintln!("Team audit resume failed: {error}");
            std::process::exit(1);
        }
        return;
    }
    trieval_experiment_desktop_lib::run();
}
