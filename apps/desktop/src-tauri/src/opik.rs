use std::{env, time::Duration};

use reqwest::blocking::Client;
use serde_json::{json, Value};

pub struct OpikTrace<'a> {
    pub trace_id: &'a str,
    pub session_id: &'a str,
    pub start_time: &'a str,
    pub end_time: &'a str,
    pub status: &'a str,
    pub input: Value,
    pub output: Value,
}

pub fn export_trace(trace: OpikTrace<'_>) -> Result<bool, String> {
    if env::var("OPIK_TRACK_DISABLE")
        .ok()
        .is_some_and(|value| value.eq_ignore_ascii_case("true") || value == "1")
    {
        return Ok(false);
    }
    let api_key = match env::var("OPIK_API_KEY") {
        Ok(value) if !value.trim().is_empty() => value,
        _ => return Ok(false),
    };
    let base_url = env::var("OPIK_URL_OVERRIDE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "https://www.comet.com/opik/api".to_string())
        .trim_end_matches('/')
        .to_string();
    let url = format!("{base_url}/v1/private/traces");
    let project_name =
        env::var("OPIK_PROJECT_NAME").unwrap_or_else(|_| "trieval-scout".to_string());
    let environment = env::var("OPIK_ENVIRONMENT").unwrap_or_else(|_| "desktop".to_string());
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|error| format!("Could not initialize Opik tracing: {error}"))?;
    let mut request = client
        .post(url)
        .header("Content-Type", "application/json")
        .json(&json!({
            "project_name": project_name,
            "name": "trieval-scout-turn",
            "start_time": trace.start_time,
            "end_time": trace.end_time,
            "input": trace.input,
            "output": trace.output,
            "metadata": {
                "service": "trieval_profile_scout",
                "status": trace.status,
                "provider": "groq",
                "model": crate::scout_llm::configured_model(),
                "local_trace_id": trace.trace_id
            },
            "tags": ["scout", "evaluation-profile", "desktop"],
            "thread_id": trace.session_id,
            "source": "sdk",
            "environment": environment
        }));
    request = request.header("Authorization", api_key);
    if let Ok(workspace) = env::var("OPIK_WORKSPACE") {
        if !workspace.trim().is_empty() {
            request = request.header("Comet-Workspace", workspace);
        }
    }
    let response = request
        .send()
        .map_err(|error| format!("Could not send the Scout trace to Opik: {error}"))?;
    if !response.status().is_success() {
        let status = response.status().as_u16();
        let detail = response
            .text()
            .ok()
            .and_then(|body| opik_error_detail(&body))
            .map(|detail| format!(" Provider detail: {detail}"))
            .unwrap_or_default();
        return Err(format!(
            "Opik rejected the Scout trace with HTTP {status}.{detail}"
        ));
    }
    Ok(true)
}

fn opik_error_detail(body: &str) -> Option<String> {
    let parsed = serde_json::from_str::<Value>(body).ok();
    let detail = parsed
        .as_ref()
        .and_then(|value| {
            ["/message", "/error/message", "/detail", "/error"]
                .iter()
                .find_map(|pointer| value.pointer(pointer).and_then(Value::as_str))
        })
        .or_else(|| {
            let trimmed = body.trim();
            (!trimmed.is_empty()).then_some(trimmed)
        })?;

    let safe = detail
        .chars()
        .filter(|character| !character.is_control() || *character == ' ')
        .take(400)
        .collect::<String>();
    (!safe.trim().is_empty()).then(|| safe.trim().to_string())
}

#[cfg(test)]
mod tests {
    use std::{fs, path::Path};

    use super::*;

    #[test]
    fn extracts_a_safe_opik_error_detail() {
        assert_eq!(
            opik_error_detail(r#"{"message":"Invalid trace payload.\nTry again."}"#),
            Some("Invalid trace payload.Try again.".to_string())
        );
        assert_eq!(opik_error_detail(""), None);
    }

    #[test]
    #[ignore = "requires the private internal configuration and network access"]
    fn real_internal_configuration_exports_an_opik_trace() {
        let directory = std::env::temp_dir().join(format!("trieval-opik-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let resource_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("private");
        crate::environment::load_runtime_environment(&directory, Some(&resource_dir))
            .expect("internal configuration should load");
        let trace_id = uuid::Uuid::new_v4().to_string();
        let session_id = uuid::Uuid::new_v4().to_string();
        let started_at = chrono::Utc::now().to_rfc3339();
        let ended_at = chrono::Utc::now().to_rfc3339();

        let sent = export_trace(OpikTrace {
            trace_id: &trace_id,
            session_id: &session_id,
            start_time: &started_at,
            end_time: &ended_at,
            status: "completed",
            input: json!({ "verification": "internal-build" }),
            output: json!({ "result": "configuration-loaded" }),
        })
        .expect("Opik should accept the internal verification trace");
        assert!(sent);

        fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }
}
