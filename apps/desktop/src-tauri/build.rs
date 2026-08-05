use std::{collections::HashMap, env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-env-changed=TRIEVAL_INTERNAL_BUNDLE");
    println!("cargo:rerun-if-changed=private/TriEval.shared.env");
    if env::var("TRIEVAL_INTERNAL_BUNDLE").as_deref() == Ok("1") {
        validate_internal_configuration();
    }
    tauri_build::build()
}

fn validate_internal_configuration() {
    let path = Path::new("private/TriEval.shared.env");
    let content = fs::read_to_string(path).unwrap_or_else(|_| {
        panic!(
            "Internal build stopped: create private/TriEval.shared.env from its example before packaging."
        )
    });
    let values = content
        .lines()
        .filter_map(|raw_line| {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('#') {
                return None;
            }
            let line = line.strip_prefix("export ").unwrap_or(line);
            let (name, raw_value) = line.split_once('=')?;
            Some((name.trim(), unquote(raw_value.trim())))
        })
        .collect::<HashMap<_, _>>();

    for required in ["GROQ_API_KEY", "OPIK_API_KEY"] {
        let valid = values
            .get(required)
            .is_some_and(|value| is_real_configuration_value(value));
        assert!(
            valid,
            "Internal build stopped: {required} is missing from private/TriEval.shared.env."
        );
    }
}

fn is_real_configuration_value(value: &str) -> bool {
    let normalized = value.trim().to_ascii_lowercase();
    !normalized.is_empty()
        && !normalized.contains("replace")
        && !normalized.contains("changeme")
        && !normalized.contains("your_")
        && !normalized.starts_with('<')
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
