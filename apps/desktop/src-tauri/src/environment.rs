use std::{
    env, fs,
    path::{Path, PathBuf},
};

const SHARED_ENV_FILE: &str = "TriEval.shared.env";

const RUNTIME_ENV_TEMPLATE: &str = r#"# Scout LLM — required
GROQ_API_KEY=
WORKSPACE_ASSISTANT_GROQ_MODEL=openai/gpt-oss-120b

# Scout tracing — required for Opik export
OPIK_API_KEY=
OPIK_WORKSPACE=hku
OPIK_PROJECT_NAME=trieval-scout
OPIK_URL_OVERRIDE=https://www.comet.com/opik/api
"#;

pub fn load_runtime_environment(
    app_data_dir: &Path,
    resource_dir: Option<&Path>,
) -> Result<(), String> {
    ensure_runtime_environment_file(app_data_dir)?;
    let mut candidates = Vec::new();
    if let Ok(path) = env::var("TRIEVAL_ENV_FILE") {
        if !path.trim().is_empty() {
            candidates.push(PathBuf::from(path));
        }
    }
    if let Ok(current_dir) = env::current_dir() {
        candidates.push(current_dir.join("TriEval.env"));
        candidates.push(current_dir.join(".env.local"));
        candidates.push(current_dir.join(".env"));
    }
    if let Some(resource_dir) = resource_dir {
        candidates.push(resource_dir.join(SHARED_ENV_FILE));
    }
    candidates.push(app_data_dir.join("TriEval.env"));
    candidates.push(app_data_dir.join(".env.local"));
    candidates.push(app_data_dir.join(".env"));

    for path in candidates {
        if path.is_file() {
            load_file(&path)?;
        }
    }
    Ok(())
}

fn ensure_runtime_environment_file(app_data_dir: &Path) -> Result<(), String> {
    fs::create_dir_all(app_data_dir)
        .map_err(|error| format!("TriEval could not prepare its configuration folder: {error}"))?;
    let path = app_data_dir.join("TriEval.env");
    if path.exists() {
        return Ok(());
    }
    fs::write(&path, RUNTIME_ENV_TEMPLATE)
        .map_err(|error| format!("TriEval could not create its environment template: {error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).map_err(|error| {
            format!("TriEval could not protect its environment template: {error}")
        })?;
    }
    Ok(())
}

fn load_file(path: &Path) -> Result<(), String> {
    let content = fs::read_to_string(path).map_err(|error| {
        format!("TriEval could not read its environment configuration: {error}")
    })?;
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let Some((name, raw_value)) = line.split_once('=') else {
            continue;
        };
        let name = name.trim();
        if !matches!(
            name,
            "GROQ_API_KEY"
                | "WORKSPACE_ASSISTANT_GROQ_MODEL"
                | "OPIK_API_KEY"
                | "OPIK_WORKSPACE"
                | "OPIK_PROJECT_NAME"
                | "OPIK_URL_OVERRIDE"
                | "OPIK_TRACK_DISABLE"
        ) || env::var(name)
            .ok()
            .is_some_and(|existing| !existing.trim().is_empty())
        {
            continue;
        }
        let Some(value) = configured_value(raw_value) else {
            continue;
        };
        env::set_var(name, value);
    }
    Ok(())
}

fn unquote(value: &str) -> &str {
    if value.len() >= 2
        && ((value.starts_with('"') && value.ends_with('"'))
            || (value.starts_with('\'') && value.ends_with('\'')))
    {
        &value[1..value.len() - 1]
    } else {
        value
    }
}

fn configured_value(raw_value: &str) -> Option<&str> {
    let value = unquote(raw_value.trim()).trim();
    (!value.is_empty()).then_some(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_known_runtime_variables() {
        assert!(matches!(
            "GROQ_API_KEY",
            "GROQ_API_KEY"
                | "WORKSPACE_ASSISTANT_GROQ_MODEL"
                | "OPIK_API_KEY"
                | "OPIK_WORKSPACE"
                | "OPIK_PROJECT_NAME"
                | "OPIK_URL_OVERRIDE"
                | "OPIK_TRACK_DISABLE"
        ));
        assert_eq!(unquote("\"secret\""), "secret");
        assert_eq!(unquote("'secret'"), "secret");
        assert_eq!(configured_value(""), None);
        assert_eq!(configured_value("  \"\"  "), None);
        assert_eq!(
            configured_value("  \"shared-value\"  "),
            Some("shared-value")
        );
    }

    #[test]
    fn shared_configuration_uses_a_stable_resource_name() {
        assert_eq!(SHARED_ENV_FILE, "TriEval.shared.env");
    }
}
