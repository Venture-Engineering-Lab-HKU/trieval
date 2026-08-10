use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
};

use serde::{Deserialize, Serialize};

const RENDER_SCRIPT: &str = include_str!("../resources/render-pdf-pages.js");
pub(crate) const RENDER_WIDTH: u32 = 1100;
static RENDER_LOCKS: OnceLock<Mutex<HashMap<String, std::sync::Arc<Mutex<()>>>>> = OnceLock::new();

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderedPage {
    pub page: usize,
    pub file: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderManifest {
    pub page_count: usize,
    pub pages: Vec<RenderedPage>,
}

#[derive(Clone, Debug)]
pub struct RenderedDocument {
    pub manifest: RenderManifest,
    pub page_paths: Vec<PathBuf>,
}

pub fn render_pdf_pages(
    experiment_id: &str,
    document_id: &str,
    source_pdf: &Path,
) -> Result<RenderedDocument, String> {
    if !cfg!(target_os = "macos") {
        return Err(
            "Rendered PDF page input currently requires the macOS desktop build.".to_string(),
        );
    }
    if !source_pdf.is_file() {
        return Err("The managed source PDF is missing.".to_string());
    }

    let cache_root = std::env::temp_dir()
        .join("trieval-evaluations")
        .join(experiment_id)
        .join("rendered-pages");
    let output_directory = cache_root.join(document_id);
    let lock_key = output_directory.display().to_string();
    let document_lock = {
        let locks = RENDER_LOCKS.get_or_init(|| Mutex::new(HashMap::new()));
        let mut locks = locks
            .lock()
            .map_err(|_| "The PDF rendering cache is unavailable.".to_string())?;
        locks
            .entry(lock_key)
            .or_insert_with(|| std::sync::Arc::new(Mutex::new(())))
            .clone()
    };
    let _guard = document_lock
        .lock()
        .map_err(|_| "The document rendering lock is unavailable.".to_string())?;

    if let Ok(rendered) = load_rendered_document(&output_directory) {
        return Ok(rendered);
    }

    fs::create_dir_all(&cache_root)
        .map_err(|error| format!("Could not prepare the PDF rendering cache: {error}"))?;
    let temporary_directory = cache_root.join(format!(".{document_id}-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&temporary_directory)
        .map_err(|error| format!("Could not prepare a temporary rendering directory: {error}"))?;
    let script_path = temporary_directory.join("render-pdf-pages.js");
    fs::write(&script_path, RENDER_SCRIPT)
        .map_err(|error| format!("Could not prepare the PDFKit renderer: {error}"))?;

    let output = Command::new("/usr/bin/osascript")
        .args(["-l", "JavaScript"])
        .arg(&script_path)
        .arg(source_pdf)
        .arg(&temporary_directory)
        .arg(RENDER_WIDTH.to_string())
        .output()
        .map_err(|error| format!("Could not start the macOS PDFKit renderer: {error}"))?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let _ = fs::remove_dir_all(&temporary_directory);
        return Err(if detail.is_empty() {
            "macOS PDFKit could not render this PDF.".to_string()
        } else {
            format!("macOS PDFKit could not render this PDF: {detail}")
        });
    }

    let manifest: RenderManifest = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("The PDF renderer returned an invalid manifest: {error}"))?;
    validate_manifest(&temporary_directory, &manifest)?;
    fs::write(
        temporary_directory.join("manifest.json"),
        serde_json::to_vec_pretty(&manifest)
            .map_err(|error| format!("Could not serialize the PDF manifest: {error}"))?,
    )
    .map_err(|error| format!("Could not save the PDF rendering manifest: {error}"))?;
    let _ = fs::remove_file(&script_path);

    if output_directory.exists() {
        fs::remove_dir_all(&output_directory).map_err(|error| {
            format!("Could not replace an invalid PDF rendering cache: {error}")
        })?;
    }
    fs::rename(&temporary_directory, &output_directory)
        .map_err(|error| format!("Could not seal the rendered PDF pages: {error}"))?;
    load_rendered_document(&output_directory)
}

fn load_rendered_document(output_directory: &Path) -> Result<RenderedDocument, String> {
    let raw = fs::read(output_directory.join("manifest.json"))
        .map_err(|error| format!("The PDF rendering manifest is unavailable: {error}"))?;
    let manifest: RenderManifest = serde_json::from_slice(&raw)
        .map_err(|error| format!("The PDF rendering manifest is invalid: {error}"))?;
    validate_manifest(output_directory, &manifest)?;
    let page_paths = manifest
        .pages
        .iter()
        .map(|page| output_directory.join(&page.file))
        .collect();
    Ok(RenderedDocument {
        manifest,
        page_paths,
    })
}

fn validate_manifest(directory: &Path, manifest: &RenderManifest) -> Result<(), String> {
    if manifest.page_count == 0 || manifest.page_count != manifest.pages.len() {
        return Err("The PDF renderer did not return every page.".to_string());
    }
    for (index, page) in manifest.pages.iter().enumerate() {
        if page.page != index + 1 || page.width == 0 || page.height == 0 {
            return Err(
                "The PDF renderer returned pages out of order or without dimensions.".to_string(),
            );
        }
        let path = directory.join(&page.file);
        if !path.is_file() {
            return Err(format!("Rendered page {} is missing.", page.page));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_renderer_uses_pdfkit_and_ordered_names() {
        assert!(RENDER_SCRIPT.contains("PDFDocument"));
        assert!(RENDER_SCRIPT.contains("page-"));
        assert_eq!(RENDER_WIDTH, 1100);
    }
}
