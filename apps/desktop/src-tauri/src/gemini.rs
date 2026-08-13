use std::{
    env, fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

use serde_json::{json, Value};

use crate::{
    codex,
    models::{EvaluationTaskPackage, StoredEvaluation},
    representation::{self, RepresentationArtifact, RepresentationPayload},
};

const EVALUATION_TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Clone, Debug)]
pub struct AntigravityAccountStatus {
    pub ready: bool,
    pub authentication_category: Option<String>,
    pub account_label: Option<String>,
    pub model: Option<String>,
    pub available_models: Vec<String>,
}

pub fn verify_account(requested_model: Option<&str>) -> Result<AntigravityAccountStatus, String> {
    let executable = locate_executable()
        .ok_or_else(|| "Antigravity CLI is not installed on this Mac.".to_string())?;
    ensure_headless_capability(&executable)?;
    let workspace = env::temp_dir().join(format!("trieval-antigravity-check-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&workspace)
        .map_err(|error| format!("Could not prepare the Antigravity CLI connection check: {error}"))?;
    let output = (|| {
        let mut command = Command::new(&executable);
        command.args([
            "--print",
            "Reply with exactly TRIEVAL_CONNECTED.",
            "--output-format",
            "json",
            "--sandbox",
        ]);
        if let Some(model) = requested_model {
            command.args(["--model", model]);
        }
        command
            .env("PATH", codex::provider_process_path())
            .env("SEATBELT_PROFILE", "strict-open")
            .current_dir(&workspace)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map_err(|error| format!("Antigravity CLI connection verification could not start: {error}"))
    })();
    let _ = fs::remove_dir_all(&workspace);
    let output = output?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    if !output.status.success() {
        let detail = if stderr.trim().is_empty() { stdout.as_ref() } else { stderr.as_ref() };
        return Err(format!(
            "Antigravity CLI connection verification failed: {}",
            safe_error(detail)
        ));
    }
    let envelope: Value = serde_json::from_str(stdout.trim())
        .map_err(|error| format!("Antigravity CLI returned an unreadable connection check: {error}"))?;
    if let Some(error) = envelope.get("error") {
        return Err(safe_error(
            error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("Antigravity CLI reported a connection error."),
        ));
    }
    if envelope.get("response").and_then(Value::as_str).map(str::trim)
        != Some("TRIEVAL_CONNECTED")
    {
        return Err("Antigravity CLI did not confirm the connection.".to_string());
    }
    let model = resolved_model(&envelope, requested_model);
    let mut available_models = list_models(&executable);
    if let Some(model) = model.as_ref() {
        if !available_models.iter().any(|candidate| candidate == model) {
            available_models.insert(0, model.clone());
        }
    }
    Ok(AntigravityAccountStatus {
        ready: true,
        authentication_category: Some("Antigravity CLI user configuration".to_string()),
        account_label: Some("Connection verified".to_string()),
        model,
        available_models,
    })
}

pub fn begin_login(app_data_dir: &Path) -> Result<(), String> {
    let executable = locate_executable()
        .ok_or_else(|| "Antigravity CLI is not installed on this Mac.".to_string())?;
    ensure_headless_capability(&executable)?;

    #[cfg(target_os = "macos")]
    {
        let launcher = app_data_dir.join("Open Antigravity CLI Sign-In.command");
        let script = login_launcher_script(&executable);
        fs::write(&launcher, script)
            .map_err(|error| format!("Could not prepare the Antigravity CLI sign-in window: {error}"))?;
        #[cfg(unix)]
        fs::set_permissions(&launcher, fs::Permissions::from_mode(0o700))
            .map_err(|error| format!("Could not secure the Antigravity CLI sign-in launcher: {error}"))?;
        let status = Command::new("/usr/bin/open")
            .arg(&launcher)
            .status()
            .map_err(|error| format!("Could not open Antigravity CLI sign-in: {error}"))?;
        if !status.success() {
            return Err("Antigravity CLI sign-in could not be opened.".to_string());
        }
        Ok(())
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = app_data_dir;
        let _ = executable;
        Err("Antigravity CLI sign-in is currently available in the macOS app.".to_string())
    }
}

#[cfg(target_os = "macos")]
fn login_launcher_script(executable: &Path) -> String {
    format!(
            "#!/bin/zsh\nclear\n\
             export PATH='/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin':\"$PATH\"\n\
             echo 'Antigravity CLI sign-in for TriEval'\n\
             echo 'Complete Antigravity CLI authentication if prompted. This window exits after the connection check finishes.'\n\
             echo\n\
             {} --print 'Reply with exactly TRIEVAL_CONNECTED.' --output-format json --print-timeout 10m --sandbox\n\
             status=$?\n\
             echo\n\
             if [ \"$status\" -eq 0 ]; then\n\
               echo 'Antigravity CLI authentication completed. Return to TriEval and choose Verify connection.'\n\
             else\n\
               echo 'Antigravity CLI authentication did not complete. Review the error above and try again.'\n\
             fi\n\
             exit \"$status\"\n",
        shell_quote(executable)
    )
}

struct GeminiRepresentationInput {
    references: Vec<String>,
    text: String,
    was_truncated: bool,
    artifact_note: &'static str,
}

fn prepare_gemini_input(
    artifact: &RepresentationArtifact,
    workspace: &Path,
) -> Result<GeminiRepresentationInput, String> {
    let was_truncated = matches!(
        artifact.metadata.truncation_status,
        representation::TruncationStatus::Truncated
    );
    match &artifact.payload {
        RepresentationPayload::TextLinear { text_path } => {
            let text = fs::read_to_string(text_path)
                .map_err(|error| format!("Could not read the text_linear artifact: {error}"))?;
            Ok(GeminiRepresentationInput {
                references: Vec::new(),
                text,
                was_truncated,
                artifact_note: "This controlled run exposes only the canonical text_linear artifact embedded above. No PDF or image files are available.",
            })
        }
        RepresentationPayload::PageImages { page_paths, .. } => {
            let references = copy_page_artifacts(page_paths, &workspace.join("pages"))?;
            Ok(GeminiRepresentationInput {
                references,
                text: String::new(),
                was_truncated: false,
                artifact_note: "This controlled run exposes only the canonical ordered page images via @pages/. No extracted text or source PDF is available.",
            })
        }
        RepresentationPayload::HybridTextPlusImages {
            text_path,
            page_paths,
            ..
        } => {
            let text = fs::read_to_string(text_path)
                .map_err(|error| format!("Could not read the hybrid text artifact: {error}"))?;
            let references = copy_page_artifacts(page_paths, &workspace.join("pages"))?;
            Ok(GeminiRepresentationInput {
                references,
                text,
                was_truncated,
                artifact_note: "This controlled run exposes only the canonical text embedded above and the canonical ordered page-image artifacts referenced below. No source PDF is available.",
            })
        }
        RepresentationPayload::OcrTextPlusImages {
            text_path,
            page_paths,
            ..
        } => {
            let text = fs::read_to_string(text_path)
                .map_err(|error| format!("Could not read the ocr_text_plus_images artifact: {error}"))?;
            let references = copy_page_artifacts(page_paths, &workspace.join("pages"))?;
            Ok(GeminiRepresentationInput {
                references,
                text,
                was_truncated,
                artifact_note: "This controlled run exposes only the selected OCR text embedded above and the canonical ordered page-image artifacts referenced below. No source PDF is available.",
            })
        }
        RepresentationPayload::ProviderNativePdf { .. } => Err(
            "provider_native_pdf is a legacy representation and cannot be rerun.".to_string(),
        ),
    }
}

pub fn evaluate_task(task: &EvaluationTaskPackage) -> Result<StoredEvaluation, String> {
    representation::ensure_provider_capability("Antigravity", task.representation.as_ref())?;
    let executable = locate_executable()
        .ok_or_else(|| "Antigravity CLI is not installed on this Mac.".to_string())?;
    ensure_headless_capability(&executable)?;
    let task_workspace = PathBuf::from(codex::create_task_workspace(task)?);
    let session_id = uuid::Uuid::new_v4().to_string();
    let workspace = task_workspace.join(format!("antigravity-{session_id}"));
    fs::create_dir_all(&workspace)
        .map_err(|error| format!("Could not prepare the isolated Antigravity workspace: {error}"))?;
    let artifact = task.representation.as_ref().ok_or_else(|| {
        "Antigravity CLI requires a controlled document representation; legacy uncontrolled tasks are not supported.".to_string()
    })?;
    let input = prepare_gemini_input(artifact, &workspace)?;
    let base_prompt = codex::compile_prompt(task, &input.text, input.was_truncated)?;
    let schema = serde_json::to_string(&codex::compile_output_schema(task))
        .map_err(|error| format!("Could not compile the required result schema: {error}"))?;
    let references = if input.references.is_empty() {
        "None; the canonical text is embedded in the evaluation prompt.".to_string()
    } else {
        input.references.join(" ")
    };
    let prompt = format!(
        "{base_prompt}\n\n{artifact_note}\n\nCanonical artifact references (read these and only these with Antigravity's built-in file/media reader; do not use terminal commands): {references}\n\nReturn exactly one JSON object matching the supplied output schema, without a markdown fence or commentary.",
        artifact_note = input.artifact_note,
    );
    let mut command = evaluation_command(
        &executable,
        &prompt,
        &schema,
        &workspace,
        task.model.as_deref(),
    );
    let mut child = command
        .env("PATH", codex::provider_process_path())
        .env("SEATBELT_PROFILE", "strict-open")
        .current_dir(&workspace)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Antigravity CLI could not start: {error}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Antigravity CLI output was unavailable.".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Antigravity CLI diagnostics were unavailable.".to_string())?;
    let stdout_reader = thread::spawn(move || read_all(stdout));
    let stderr_reader = thread::spawn(move || read_all(stderr));
    let deadline = Instant::now() + EVALUATION_TIMEOUT;
    let status = loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|error| format!("Could not monitor Antigravity CLI: {error}"))?
        {
            break status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            let _ = stdout_reader.join();
            let _ = stderr_reader.join();
            return Err("Antigravity CLI did not finish this evaluation within five minutes.".to_string());
        }
        thread::sleep(Duration::from_millis(100));
    };
    let stdout = String::from_utf8_lossy(
        &stdout_reader
            .join()
            .map_err(|_| "Could not collect Antigravity CLI output.".to_string())?,
    )
    .to_string();
    let stderr = String::from_utf8_lossy(
        &stderr_reader
            .join()
            .map_err(|_| "Could not collect Antigravity CLI diagnostics.".to_string())?,
    )
    .to_string();
    if !status.success() {
        let detail = if stderr.trim().is_empty() { stdout.as_str() } else { stderr.as_str() };
        let diagnostic = write_response_diagnostic(&task_workspace, &session_id, &stdout, &stderr);
        return Err(format!(
            "Antigravity CLI could not complete this task: {}{}",
            safe_error(detail),
            diagnostic_suffix(diagnostic)
        ));
    }
    let envelope: Value = match serde_json::from_str(stdout.trim()) {
        Ok(envelope) => envelope,
        Err(error) => {
            let diagnostic = write_response_diagnostic(&task_workspace, &session_id, &stdout, &stderr);
            return Err(format!(
                "Antigravity CLI returned an unreadable response: {error}{}",
                diagnostic_suffix(diagnostic)
            ));
        }
    };
    if let Some(error) = envelope.get("error") {
        let diagnostic = write_response_diagnostic(&task_workspace, &session_id, &stdout, &stderr);
        return Err(format!(
            "Antigravity CLI reported an evaluation error: {}{}",
            safe_error(error.get("message").and_then(Value::as_str).unwrap_or("unknown error")),
            diagnostic_suffix(diagnostic)
        ));
    }
    let result = match result_from_envelope(&envelope, &stderr) {
        Ok(result) => result,
        Err(error) => {
            let diagnostic = write_response_diagnostic(&task_workspace, &session_id, &stdout, &stderr);
            return Err(format!("{}{}", error, diagnostic_suffix(diagnostic)));
        }
    };
    codex::validate_result(task, &result, "Antigravity CLI")?;
    let model = resolved_model(&envelope, task.model.as_deref())
        .unwrap_or_else(|| "Antigravity CLI default".to_string());
    let stats = envelope.get("stats").cloned().unwrap_or(Value::Null);
    let latency_ms = stats
        .get("latencyMs")
        .or_else(|| stats.get("durationMs"))
        .and_then(Value::as_i64);
    Ok(StoredEvaluation {
        result,
        engine_metadata: json!({
            "provider": "Antigravity CLI",
            "model": model,
            "documentRepresentation": task.representation_id,
            "representationVersion": task.representation_version,
            "representationHash": task.representation_hash,
            "sourceSha256": task.source_sha256,
            "promptVersion": task.prompt_version,
            "rubricVersion": task.rubric_version,
            "judgeVersion": task.judge_version,
            "textTruncated": input.was_truncated,
            "latencyMs": latency_ms,
            "status": "completed",
            "stats": stats
        }),
        model,
    })
}

fn evaluation_command(
    executable: &Path,
    prompt: &str,
    schema: &str,
    workspace: &Path,
    model: Option<&str>,
) -> Command {
    let mut command = Command::new(executable);
    command
        .arg("--print")
        .arg(prompt)
        .arg("--add-dir")
        .arg(workspace)
        .arg("--new-project")
        .arg("--disable-slash-commands")
        .arg("--output-format")
        .arg("json")
        .arg("--json-schema")
        .arg(schema)
        .arg("--sandbox");
    if let Some(model) = model {
        command.args(["--model", model]);
    }
    command
}

fn read_all(mut reader: impl Read) -> Vec<u8> {
    let mut bytes = Vec::new();
    let _ = reader.read_to_end(&mut bytes);
    bytes
}

fn copy_page_artifacts(page_paths: &[PathBuf], destination: &Path) -> Result<Vec<String>, String> {
    fs::create_dir_all(destination)
        .map_err(|error| format!("Could not prepare page-image artifacts: {error}"))?;
    let mut references = Vec::with_capacity(page_paths.len());
    for (index, page_path) in page_paths.iter().enumerate() {
        let destination_path = destination.join(format!("page-{:04}.png", index + 1));
        copy_readonly(page_path, &destination_path, "page image")?;
        references.push(format!("@[pages/page-{:04}.png]", index + 1));
    }
    Ok(references)
}

fn copy_readonly(source: &Path, destination: &Path, label: &str) -> Result<(), String> {
    if destination.exists() {
        if fs::read(source).map_err(|error| format!("Could not read the {label} source artifact: {error}"))?
            == fs::read(destination).map_err(|error| format!("Could not inspect the existing {label} artifact: {error}"))?
        {
            return Ok(());
        }
        return Err(format!("Could not prepare the {label} artifact: an existing artifact has different contents"));
    }
    fs::copy(source, destination)
        .map_err(|error| format!("Could not prepare the {label}: {error}"))?;
    let mut permissions = fs::metadata(destination)
        .map_err(|error| format!("Could not verify the {label}: {error}"))?
        .permissions();
    permissions.set_readonly(true);
    fs::set_permissions(destination, permissions)
        .map_err(|error| format!("Could not make the {label} read-only: {error}"))
}

fn parse_result_object(raw: &str) -> Result<Value, String> {
    let trimmed = raw.trim();
    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
        return Ok(value);
    }
    let without_fence = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .and_then(|value| value.trim().strip_suffix("```"))
        .map(str::trim);
    if let Some(value) = without_fence {
        return serde_json::from_str(value)
            .map_err(|error| format!("Antigravity CLI returned invalid structured output: {error}"));
    }
    Err("Antigravity CLI returned invalid structured output instead of the required JSON object.".to_string())
}

fn result_from_envelope(envelope: &Value, stderr: &str) -> Result<Value, String> {
    if let Some(result) = envelope
        .get("structured_output")
        .filter(|value| value.is_object())
    {
        return Ok(result.clone());
    }
    let response = envelope
        .get("response")
        .and_then(Value::as_str)
        .ok_or_else(|| "Antigravity CLI completed without a response field.".to_string())?;
    if response.trim().is_empty() {
        if stderr.contains("headless mode cannot prompt")
            && stderr.contains("command")
            && stderr.contains("auto-denied")
        {
            return Err(
                "Antigravity CLI could not access the controlled document artifact because it requested a terminal command that headless mode denied. No evaluation output was produced."
                    .to_string(),
            );
        }
        return Err("Antigravity CLI completed without evaluation output.".to_string());
    }
    parse_result_object(response)
}

fn write_response_diagnostic(
    workspace: &Path,
    session_id: &str,
    stdout: &str,
    stderr: &str,
) -> Result<PathBuf, String> {
    let path = workspace.join(format!("antigravity-response-{session_id}.txt"));
    let content = if stderr.trim().is_empty() {
        stdout.to_string()
    } else {
        format!("STDOUT:\n{stdout}\n\nSTDERR:\n{stderr}")
    };
    fs::write(&path, content)
        .map_err(|error| format!("could not save the raw response diagnostic: {error}"))?;
    Ok(path)
}

fn diagnostic_suffix(diagnostic: Result<PathBuf, String>) -> String {
    match diagnostic {
        Ok(path) => format!(" Raw Antigravity CLI response saved to {}.", path.display()),
        Err(error) => format!(" Raw Antigravity CLI response was not saved: {error}."),
    }
}

fn safe_error(message: &str) -> String {
    message.replace(['\n', '\r'], " ").chars().take(800).collect()
}

fn resolved_model(envelope: &Value, requested_model: Option<&str>) -> Option<String> {
    envelope
        .get("model")
        .and_then(Value::as_str)
        .or_else(|| envelope.get("stats").and_then(|stats| stats.get("model")).and_then(Value::as_str))
        .map(str::to_string)
        .or_else(|| {
            envelope
                .get("stats")
                .and_then(|stats| stats.get("models"))
                .and_then(Value::as_object)
                .and_then(|models| models.keys().next().cloned())
        })
        .or_else(|| requested_model.map(str::to_string))
}

fn list_models(executable: &Path) -> Vec<String> {
    let output = match Command::new(executable)
        .arg("models")
        .env("PATH", codex::provider_process_path())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return Vec::new(),
    };
    parse_model_list(&String::from_utf8_lossy(&output.stdout))
}

fn parse_model_list(raw: &str) -> Vec<String> {
    raw.lines()
        .filter_map(|line| line.split_once('\t').map(|(identifier, _)| identifier.trim()))
        .filter(|identifier| !identifier.is_empty())
        .map(str::to_string)
        .collect()
}

fn ensure_headless_capability(executable: &Path) -> Result<(), String> {
    let output = Command::new(executable)
        .arg("--help")
        .env("PATH", codex::provider_process_path())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|error| format!("Could not inspect Antigravity CLI capabilities: {error}"))?;
    let help = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    let required = [
        "--print",
        "--output-format",
        "--add-dir",
        "--new-project",
        "--disable-slash-commands",
        "--json-schema",
        "--sandbox",
    ];
    if required.iter().all(|flag| help.contains(flag)) {
        return Ok(());
    }
    Err(format!(
        "The configured Antigravity executable ({}) is not a compatible standalone headless CLI. Install or update the standalone `agy` CLI, or set ANTIGRAVITY_CLI_PATH to its executable. The adapter requires --print, --output-format, --add-dir, --new-project, --disable-slash-commands, --json-schema, and --sandbox.",
        executable.display()
    ))
}

fn locate_executable() -> Option<PathBuf> {
    if let Some(configured) = env::var_os("ANTIGRAVITY_CLI_PATH") {
        let path = PathBuf::from(configured);
        if path.is_file() {
            return Some(path);
        }
    }
    let mut candidates = vec![
        PathBuf::from("/opt/homebrew/bin/agy"),
        PathBuf::from("/usr/local/bin/agy"),
        PathBuf::from("/usr/bin/agy"),
    ];
    if let Some(home) = env::var_os("HOME") {
        candidates.push(PathBuf::from(home.clone()).join(".local/bin/agy"));
        candidates.push(PathBuf::from(home).join(".antigravity/antigravity/bin/agy"));
    }
    if let Some(path) = env::var_os("PATH") {
        candidates.extend(env::split_paths(&path).map(|directory| directory.join("agy")));
    }
    candidates.into_iter().find(|candidate| candidate.is_file())
}

#[cfg(target_os = "macos")]
fn shell_quote(path: &Path) -> String {
    format!("'{}'", path.to_string_lossy().replace('\'', "'\\''"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    use crate::representation::{
        RepresentationArtifactMetadata, TruncationStatus,
    };
    use crate::models::{ProfileDimension, ProfileJudge};

    fn metadata(representation_id: &str) -> RepresentationArtifactMetadata {
        RepresentationArtifactMetadata {
            representation_id: representation_id.to_string(),
            representation_version: "1".to_string(),
            source_sha256: "source".to_string(),
            artifact_sha256: "artifact".to_string(),
            component_hashes: vec!["component".to_string()],
            page_count: 1,
            character_count: 11,
            render_settings: None,
            truncation_status: TruncationStatus::NotTruncated,
            generation_parameters: BTreeMap::new(),
        }
    }

    fn real_test_task(
        representation_id: &str,
        representation: RepresentationArtifact,
    ) -> EvaluationTaskPackage {
        EvaluationTaskPackage {
            task_id: format!("task-{representation_id}-{}", uuid::Uuid::new_v4()),
            experiment_id: format!("experiment-antigravity-smoke-{}", uuid::Uuid::new_v4()),
            execution_engine: "Antigravity".to_string(),
            model: Some("gemini-3.6-flash-medium".to_string()),
            document_id: format!("document-{representation_id}"),
            document_name: "Controlled smoke fixture".to_string(),
            document_path: String::new(),
            secondary_document_id: None,
            secondary_document_name: None,
            secondary_document_path: None,
            task_kind: "rubric".to_string(),
            protocol_kind: "standard".to_string(),
            pair_id: None,
            blind_slot: None,
            judge: ProfileJudge {
                judge_id: "evidence-reviewer".to_string(),
                name: "Evidence Reviewer".to_string(),
                role: "Controlled-input evaluator".to_string(),
                expertise: "Evidence integrity".to_string(),
                personality: "Precise".to_string(),
                strictness: 4.0,
                risk_tolerance: 3.0,
                title: String::new(),
                firm: String::new(),
                years_experience: String::new(),
                investment_strategy: String::new(),
                industry_focus: String::new(),
                experience_level: 3.0,
                prompt_override: String::new(),
                role_label: String::new(),
                authoring_mode: "form".to_string(),
            },
            dimensions: vec![ProfileDimension {
                dimension_id: "evidence".to_string(),
                name: "Evidence".to_string(),
                description: "Assess only evidence present in the controlled representation."
                    .to_string(),
                weight: 100.0,
                score_min: 1.0,
                score_max: 7.0,
                score_step: 1.0,
                subcriteria: Vec::new(),
                evidence_requirements: Vec::new(),
                score_anchors: Vec::new(),
                order: 0,
                calibration_examples: Vec::new(),
            }],
            repetition: 1,
            evaluator_instructions: "Evaluate only the supplied controlled representation."
                .to_string(),
            requested_output_fields: vec!["score".to_string(), "evidence".to_string()],
            custom_output_instruction: None,
            representation: Some(representation),
            secondary_representation: None,
            representation_id: representation_id.to_string(),
            representation_version: "1".to_string(),
            representation_hash: Some("artifact".to_string()),
            source_sha256: Some("source".to_string()),
            prompt_version: "antigravity-smoke-v1".to_string(),
            rubric_version: "antigravity-smoke-v1".to_string(),
            judge_version: "antigravity-smoke-v1".to_string(),
        }
    }

    #[test]
    fn parses_plain_and_fenced_structured_output() {
        assert_eq!(parse_result_object("{\"score\":7}").unwrap()["score"], 7);
        assert_eq!(parse_result_object("```json\n{\"score\":7}\n```").unwrap()["score"], 7);
        assert!(parse_result_object("Here is the result: {\"score\":7}").is_err());
    }

    #[test]
    fn prefers_native_structured_output_and_explains_headless_permission_denial() {
        let envelope = json!({
            "response": "not used",
            "structured_output": {"score": 7}
        });
        assert_eq!(
            result_from_envelope(&envelope, "").unwrap()["score"],
            7
        );

        let denied = json!({"response": ""});
        let error = result_from_envelope(
            &denied,
            "a command permission that headless mode cannot prompt for was auto-denied",
        )
        .unwrap_err();
        assert!(error.contains("requested a terminal command"));
        assert!(!error.contains("invalid structured output"));
    }

    #[test]
    fn controlled_inputs_expose_only_the_selected_representation() {
        let root = env::temp_dir().join(format!(
            "trieval-antigravity-isolation-test-{}",
            uuid::Uuid::new_v4()
        ));
        let source = root.join("source");
        fs::create_dir_all(&source).expect("source directory should exist");
        let text_path = source.join("document.txt");
        let page_path = source.join("page-0001.png");
        fs::write(&text_path, "hello world").expect("text artifact should exist");
        fs::write(&page_path, b"png bytes").expect("page artifact should exist");

        let text_artifact = RepresentationArtifact {
            metadata: metadata("text_linear"),
            payload: RepresentationPayload::TextLinear {
                text_path: text_path.clone(),
            },
        };
        let text_workspace = root.join("text");
        fs::create_dir_all(&text_workspace).expect("text workspace should exist");
        let text = prepare_gemini_input(&text_artifact, &text_workspace)
            .expect("text input should prepare");
        assert_eq!(text.text, "hello world");
        assert!(text.references.is_empty());
        assert_eq!(fs::read_dir(&text_workspace).unwrap().count(), 0);

        let image_artifact = RepresentationArtifact {
            metadata: metadata("page_images"),
            payload: RepresentationPayload::PageImages {
                manifest_path: source.join("manifest.json"),
                page_paths: vec![page_path.clone()],
            },
        };
        let image_workspace = root.join("images");
        fs::create_dir_all(&image_workspace).expect("image workspace should exist");
        let images = prepare_gemini_input(&image_artifact, &image_workspace)
            .expect("image input should prepare");
        assert!(images.text.is_empty());
        assert_eq!(images.references, ["@[pages/page-0001.png]"]);
        assert!(image_workspace.join("pages/page-0001.png").is_file());
        assert!(!image_workspace.join("document.txt").exists());
        assert!(!image_workspace.join("document.pdf").exists());

        let hybrid_artifact = RepresentationArtifact {
            metadata: metadata("hybrid_text_plus_images"),
            payload: RepresentationPayload::HybridTextPlusImages {
                text_path,
                manifest_path: source.join("manifest.json"),
                page_paths: vec![page_path],
            },
        };
        let hybrid_workspace = root.join("hybrid");
        fs::create_dir_all(&hybrid_workspace).expect("hybrid workspace should exist");
        let hybrid = prepare_gemini_input(&hybrid_artifact, &hybrid_workspace)
            .expect("hybrid input should prepare");
        assert_eq!(hybrid.text, "hello world");
        assert_eq!(hybrid.references, ["@[pages/page-0001.png]"]);
        assert!(hybrid_workspace.join("pages/page-0001.png").is_file());
        assert!(!hybrid_workspace.join("document.txt").exists());
        assert!(!hybrid_workspace.join("document.pdf").exists());

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn evaluation_command_registers_only_the_artifact_workspace_and_native_schema() {
        let workspace = Path::new("/tmp/trieval-artifacts-only");
        let command = evaluation_command(
            Path::new("/tmp/agy"),
            "prompt",
            "{\"type\":\"object\"}",
            workspace,
            Some("gemini-test"),
        );
        let args = command
            .get_args()
            .map(|arg| arg.to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        assert!(args.windows(2).any(|pair| pair == ["--add-dir", "/tmp/trieval-artifacts-only"]));
        assert!(args.windows(2).any(|pair| pair == ["--json-schema", "{\"type\":\"object\"}"]));
        assert!(args.contains(&"--new-project".to_string()));
        assert!(args.contains(&"--disable-slash-commands".to_string()));
        assert!(args.contains(&"--sandbox".to_string()));
        assert!(!args.contains(&"--dangerously-skip-permissions".to_string()));
    }

    #[test]
    #[ignore = "requires an installed, authenticated Antigravity CLI and network access"]
    fn real_text_image_and_hybrid_controlled_evaluations_complete() {
        let root = env::temp_dir().join(format!(
            "trieval-antigravity-real-smoke-{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&root).expect("smoke fixture directory should exist");
        let text_path = root.join("document.txt");
        fs::write(
            &text_path,
            "The controlled fixture reports twelve verified customer interviews.",
        )
        .expect("text fixture should exist");
        let page_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("icons/icon.png");
        assert!(page_path.is_file(), "image fixture should exist");

        let artifacts = [
            RepresentationArtifact {
                metadata: metadata("text_linear"),
                payload: RepresentationPayload::TextLinear {
                    text_path: text_path.clone(),
                },
            },
            RepresentationArtifact {
                metadata: metadata("page_images"),
                payload: RepresentationPayload::PageImages {
                    manifest_path: root.join("manifest.json"),
                    page_paths: vec![page_path.clone()],
                },
            },
            RepresentationArtifact {
                metadata: metadata("hybrid_text_plus_images"),
                payload: RepresentationPayload::HybridTextPlusImages {
                    text_path,
                    manifest_path: root.join("manifest.json"),
                    page_paths: vec![page_path],
                },
            },
        ];

        for artifact in artifacts {
            let representation_id = artifact.metadata.representation_id.clone();
            let task = real_test_task(&representation_id, artifact);
            let evaluation = evaluate_task(&task).unwrap_or_else(|error| {
                panic!("{representation_id} evaluation should complete: {error}")
            });
            assert_eq!(
                evaluation.engine_metadata["documentRepresentation"],
                representation_id
            );
            assert!(evaluation.result["dimension_results"].is_array());
            assert_eq!(evaluation.result["document_id"], task.document_id);
        }

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn resolves_model_from_gemini_json_stats() {
        let envelope = json!({"response":"ok","stats":{"models":{"gemini-2.5-pro":{"promptTokenCount":1}}}});
        assert_eq!(resolved_model(&envelope, None).as_deref(), Some("gemini-2.5-pro"));
    }

    #[test]
    fn parses_antigravity_model_listing() {
        let listing = "Fetching available models...\n\
            gemini-3.6-flash-high\tGemini 3.6 Flash (High)\n\
            claude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)\n";
        assert_eq!(
            parse_model_list(listing),
            ["gemini-3.6-flash-high", "claude-sonnet-4-6"]
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn quotes_gemini_executable_path_for_launcher() {
        assert_eq!(
            shell_quote(Path::new("/Applications/Gemini's Tools/gemini")),
            "'/Applications/Gemini'\\''s Tools/gemini'"
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn antigravity_login_launcher_uses_a_one_shot_headless_check() {
        let script = login_launcher_script(Path::new("/Users/test/.local/bin/agy"));
        assert!(script.contains("--print 'Reply with exactly TRIEVAL_CONNECTED.'"));
        assert!(script.contains("--output-format json"));
        assert!(script.contains("--print-timeout 10m"));
        assert!(script.contains("exit \"$status\""));
        assert!(!script.contains("'/Users/test/.local/bin/agy'\n"));
    }
}
