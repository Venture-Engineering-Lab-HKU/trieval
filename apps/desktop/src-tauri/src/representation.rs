use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{codex, documents, pdf_render};

pub(crate) const REPRESENTATION_VERSION: &str = "1";
pub(crate) const LEGACY_UNCONTROLLED: &str = "legacy_uncontrolled";

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum DocumentRepresentation {
    TextLinear,
    PageImages,
    HybridTextPlusImages,
    ProviderNativePdf,
}

impl DocumentRepresentation {
    pub(crate) const ALL: [Self; 4] = [
        Self::TextLinear,
        Self::PageImages,
        Self::HybridTextPlusImages,
        Self::ProviderNativePdf,
    ];

    pub(crate) fn id(self) -> &'static str {
        match self {
            Self::TextLinear => "text_linear",
            Self::PageImages => "page_images",
            Self::HybridTextPlusImages => "hybrid_text_plus_images",
            Self::ProviderNativePdf => "provider_native_pdf",
        }
    }

    pub(crate) fn version(self) -> &'static str {
        REPRESENTATION_VERSION
    }

    pub(crate) fn parse(value: &str) -> Result<Option<Self>, String> {
        match value {
            LEGACY_UNCONTROLLED => Ok(None),
            "text_linear" => Ok(Some(Self::TextLinear)),
            "page_images" => Ok(Some(Self::PageImages)),
            "hybrid_text_plus_images" => Ok(Some(Self::HybridTextPlusImages)),
            "provider_native_pdf" => Ok(Some(Self::ProviderNativePdf)),
            other => Err(format!("Unsupported document representation: {other}")),
        }
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RenderSettings {
    pub renderer: String,
    pub width_px: u32,
    pub format: String,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum TruncationStatus {
    NotTruncated,
    Truncated,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RepresentationArtifactMetadata {
    pub representation_id: String,
    pub representation_version: String,
    pub source_sha256: String,
    pub artifact_sha256: String,
    pub component_hashes: Vec<String>,
    pub page_count: usize,
    pub character_count: usize,
    pub render_settings: Option<RenderSettings>,
    pub truncation_status: TruncationStatus,
    pub generation_parameters: BTreeMap<String, String>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub(crate) enum RepresentationPayload {
    TextLinear { text_path: PathBuf },
    PageImages {
        manifest_path: PathBuf,
        page_paths: Vec<PathBuf>,
    },
    HybridTextPlusImages {
        text_path: PathBuf,
        manifest_path: PathBuf,
        page_paths: Vec<PathBuf>,
    },
    ProviderNativePdf { source_pdf: PathBuf },
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RepresentationArtifact {
    pub metadata: RepresentationArtifactMetadata,
    pub payload: RepresentationPayload,
}

#[derive(Clone, Debug)]
pub(crate) struct RepresentationSet {
    pub source_pdf: PathBuf,
    pub source_sha256: String,
    pub text_linear: RepresentationArtifact,
    pub page_images: RepresentationArtifact,
    pub hybrid_text_plus_images: RepresentationArtifact,
    pub provider_native_pdf: RepresentationArtifact,
}

pub(crate) fn build_representation_set(
    source_pdf: &Path,
    artifact_root: &Path,
) -> Result<RepresentationSet, String> {
    let source = validate_source(source_pdf)?;
    fs::create_dir_all(artifact_root)
        .map_err(|error| format!("Could not prepare representation artifacts: {error}"))?;

    let text_linear = build_text_linear(&source, &artifact_root.join("text_linear"))?;
    let page_images = build_page_images(&source, &artifact_root.join("page_images"))?;
    let hybrid_text_plus_images = build_hybrid(
        &source,
        &artifact_root.join("hybrid_text_plus_images"),
        &text_linear,
        &page_images,
    )?;
    let provider_native_pdf = build_provider_native_pdf(
        &source,
        &artifact_root.join("provider_native_pdf"),
    )?;

    Ok(RepresentationSet {
        source_pdf: source.path,
        source_sha256: source.sha256,
        text_linear,
        page_images,
        hybrid_text_plus_images,
        provider_native_pdf,
    })
}

pub(crate) fn build_representation(
    source_pdf: &Path,
    artifact_root: &Path,
    representation: DocumentRepresentation,
) -> Result<RepresentationArtifact, String> {
    let source = validate_source(source_pdf)?;
    match representation {
        DocumentRepresentation::TextLinear => {
            build_text_linear(&source, &artifact_root.join("text_linear"))
        }
        DocumentRepresentation::PageImages => {
            build_page_images(&source, &artifact_root.join("page_images"))
        }
        DocumentRepresentation::HybridTextPlusImages => {
            let text_linear = build_text_linear(&source, &artifact_root.join("text_linear"))?;
            let page_images = build_page_images(&source, &artifact_root.join("page_images"))?;
            build_hybrid(
                &source,
                &artifact_root.join("hybrid_text_plus_images"),
                &text_linear,
                &page_images,
            )
        }
        DocumentRepresentation::ProviderNativePdf => {
            build_provider_native_pdf(&source, &artifact_root.join("provider_native_pdf"))
        }
    }
}

pub(crate) fn ensure_provider_capability(
    provider: &str,
    representation: Option<&RepresentationArtifact>,
) -> Result<(), String> {
    let Some(artifact) = representation else {
        return Ok(());
    };
    let representation_id = artifact.metadata.representation_id.as_str();
    match (provider, representation_id) {
        ("Codex", "provider_native_pdf") => Err(
            "Codex does not support provider_native_pdf in the desktop adapter; choose text_linear, page_images, or hybrid_text_plus_images.".to_string(),
        ),
        ("Codex" | "Claude" | "Claude Code" | "Antigravity" | "Antigravity CLI" | "Gemini" | "Gemini CLI", "text_linear" | "page_images" | "hybrid_text_plus_images" | "provider_native_pdf") => Ok(()),
        ("Codex" | "Claude" | "Claude Code" | "Antigravity" | "Antigravity CLI" | "Gemini" | "Gemini CLI", other) => Err(format!(
            "{provider} does not support document representation {other}."
        )),
        (other, _) => Err(format!(
            "No document-representation capability is registered for provider {other}."
        )),
    }
}

fn build_text_linear(
    source: &ValidatedSource,
    artifact_root: &Path,
) -> Result<RepresentationArtifact, String> {
    fs::create_dir_all(artifact_root)
        .map_err(|error| format!("Could not prepare text_linear artifacts: {error}"))?;
    let (text, was_truncated) = codex::extract_pdf_text_linear(&source.path)?;
    let text_path = artifact_root.join("document.txt");
    write_immutable(&text_path, text.as_bytes())?;
    let artifact_sha256 = sha256_bytes(text.as_bytes());
    let metadata = metadata(
        DocumentRepresentation::TextLinear,
        source,
        artifact_sha256.clone(),
        vec![artifact_sha256],
        text.chars().count(),
        None,
        if was_truncated {
            TruncationStatus::Truncated
        } else {
            TruncationStatus::NotTruncated
        },
        BTreeMap::from([
            ("extractor".to_string(), "lopdf".to_string()),
            (
                "pageBoundary".to_string(),
                "form_feed_separator".to_string(),
            ),
            (
                "maxCharacters".to_string(),
                codex::MAX_EXTRACTED_CHARACTERS.to_string(),
            ),
            ("ocr".to_string(), "disabled".to_string()),
        ]),
    );
    write_metadata(artifact_root, &metadata)?;
    Ok(RepresentationArtifact {
        metadata,
        payload: RepresentationPayload::TextLinear { text_path },
    })
}

fn build_page_images(
    source: &ValidatedSource,
    artifact_root: &Path,
) -> Result<RepresentationArtifact, String> {
    fs::create_dir_all(artifact_root)
        .map_err(|error| format!("Could not prepare page_images artifacts: {error}"))?;
    let cache_key = &source.sha256[..source.sha256.len().min(16)];
    let rendered = pdf_render::render_pdf_pages(
        &format!("representation-{cache_key}"),
        &format!("source-{cache_key}"),
        &source.path,
    )?;
    let mut page_paths = Vec::with_capacity(rendered.page_paths.len());
    let mut component_hashes = Vec::with_capacity(rendered.page_paths.len());
    for (index, page_path) in rendered.page_paths.iter().enumerate() {
        let page_bytes = fs::read(page_path)
            .map_err(|error| format!("Could not read rendered page {}: {error}", index + 1))?;
        let destination = artifact_root.join(format!("page-{:04}.png", index + 1));
        write_immutable(&destination, &page_bytes)?;
        page_paths.push(destination);
        component_hashes.push(sha256_bytes(&page_bytes));
    }
    let artifact_sha256 = hash_ordered(&component_hashes);
    let render_settings = Some(RenderSettings {
        renderer: "macOS PDFKit".to_string(),
        width_px: pdf_render::RENDER_WIDTH,
        format: "png".to_string(),
    });
    let metadata = metadata(
        DocumentRepresentation::PageImages,
        source,
        artifact_sha256,
        component_hashes,
        0,
        render_settings,
        TruncationStatus::NotTruncated,
        BTreeMap::from([
            ("pageOrder".to_string(), "source_order".to_string()),
            ("renderer".to_string(), "macOS_PDFKit".to_string()),
        ]),
    );
    write_metadata(artifact_root, &metadata)?;
    let manifest = pdf_render::RenderManifest {
        page_count: page_paths.len(),
        pages: page_paths
            .iter()
            .enumerate()
            .map(|(index, page_path)| {
                let source_page = &rendered.manifest.pages[index];
                pdf_render::RenderedPage {
                    page: index + 1,
                    file: page_path
                        .file_name()
                        .and_then(|name| name.to_str())
                        .unwrap_or_default()
                        .to_string(),
                    width: source_page.width,
                    height: source_page.height,
                }
            })
            .collect(),
    };
    let manifest_path = artifact_root.join("manifest.json");
    let manifest_bytes = serde_json::to_vec_pretty(&manifest)
        .map_err(|error| format!("Could not serialize the page-image manifest: {error}"))?;
    write_immutable(&manifest_path, &manifest_bytes)?;
    Ok(RepresentationArtifact {
        metadata,
        payload: RepresentationPayload::PageImages {
            manifest_path,
            page_paths,
        },
    })
}

fn build_hybrid(
    source: &ValidatedSource,
    artifact_root: &Path,
    text_linear: &RepresentationArtifact,
    page_images: &RepresentationArtifact,
) -> Result<RepresentationArtifact, String> {
    let RepresentationPayload::TextLinear { text_path } = &text_linear.payload else {
        return Err("The text_linear artifact has an invalid payload.".to_string());
    };
    let RepresentationPayload::PageImages {
        manifest_path,
        page_paths,
    } = &page_images.payload
    else {
        return Err("The page_images artifact has an invalid payload.".to_string());
    };
    fs::create_dir_all(artifact_root)
        .map_err(|error| format!("Could not prepare hybrid artifacts: {error}"))?;
    let component_hashes = vec![
        text_linear.metadata.artifact_sha256.clone(),
        page_images.metadata.artifact_sha256.clone(),
    ];
    let metadata = metadata(
        DocumentRepresentation::HybridTextPlusImages,
        source,
        hash_ordered(&component_hashes),
        component_hashes,
        text_linear.metadata.character_count,
        page_images.metadata.render_settings.clone(),
        text_linear.metadata.truncation_status.clone(),
        BTreeMap::from([
            ("components".to_string(), "text_linear+page_images".to_string()),
            ("componentReuse".to_string(), "exact_artifacts".to_string()),
        ]),
    );
    write_metadata(artifact_root, &metadata)?;
    Ok(RepresentationArtifact {
        metadata,
        payload: RepresentationPayload::HybridTextPlusImages {
            text_path: text_path.clone(),
            manifest_path: manifest_path.clone(),
            page_paths: page_paths.clone(),
        },
    })
}

fn build_provider_native_pdf(
    source: &ValidatedSource,
    artifact_root: &Path,
) -> Result<RepresentationArtifact, String> {
    fs::create_dir_all(artifact_root)
        .map_err(|error| format!("Could not prepare provider_native_pdf artifacts: {error}"))?;
    let metadata = metadata(
        DocumentRepresentation::ProviderNativePdf,
        source,
        source.sha256.clone(),
        vec![source.sha256.clone()],
        0,
        None,
        TruncationStatus::NotTruncated,
        BTreeMap::from([
            ("documentProcessing".to_string(), "provider_native".to_string()),
            ("derivedComponents".to_string(), "none".to_string()),
        ]),
    );
    write_metadata(artifact_root, &metadata)?;
    Ok(RepresentationArtifact {
        metadata,
        payload: RepresentationPayload::ProviderNativePdf {
            source_pdf: source.path.clone(),
        },
    })
}

fn metadata(
    representation: DocumentRepresentation,
    source: &ValidatedSource,
    artifact_sha256: String,
    component_hashes: Vec<String>,
    character_count: usize,
    render_settings: Option<RenderSettings>,
    truncation_status: TruncationStatus,
    generation_parameters: BTreeMap<String, String>,
) -> RepresentationArtifactMetadata {
    RepresentationArtifactMetadata {
        representation_id: representation.id().to_string(),
        representation_version: representation.version().to_string(),
        source_sha256: source.sha256.clone(),
        artifact_sha256,
        component_hashes,
        page_count: source.page_count,
        character_count,
        render_settings,
        truncation_status,
        generation_parameters,
    }
}

fn write_metadata(
    artifact_root: &Path,
    metadata: &RepresentationArtifactMetadata,
) -> Result<PathBuf, String> {
    let path = artifact_root.join("metadata.json");
    let bytes = serde_json::to_vec_pretty(metadata)
        .map_err(|error| format!("Could not serialize representation metadata: {error}"))?;
    write_immutable(&path, &bytes)?;
    Ok(path)
}

fn write_immutable(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if path.exists() {
        let existing = fs::read(path)
            .map_err(|error| format!("Could not read immutable artifact {}: {error}", path.display()))?;
        if existing != bytes {
            return Err(format!(
                "Immutable representation artifact changed: {}",
                path.display()
            ));
        }
        return Ok(());
    }
    fs::write(path, bytes)
        .map_err(|error| format!("Could not write representation artifact {}: {error}", path.display()))
}

fn hash_ordered(component_hashes: &[String]) -> String {
    let mut hasher = Sha256::new();
    for (index, hash) in component_hashes.iter().enumerate() {
        hasher.update(format!("component-{index}:").as_bytes());
        hasher.update(hash.as_bytes());
        hasher.update([0]);
    }
    hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn sha256_bytes(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

struct ValidatedSource {
    path: PathBuf,
    sha256: String,
    page_count: usize,
}

fn validate_source(source_pdf: &Path) -> Result<ValidatedSource, String> {
    let inspection = documents::inspect_local_sources(
        &[source_pdf.display().to_string()],
        "local-files",
    )?;
    if let Some(issue) = inspection.issues.first() {
        return Err(format!("{}: {}", issue.code, issue.message));
    }
    let document = inspection
        .documents
        .into_iter()
        .find(|document| document.validation_status == "ready")
        .ok_or_else(|| "The source PDF is not a validated document.".to_string())?;
    Ok(ValidatedSource {
        path: PathBuf::from(document.source_path),
        sha256: document.content_hash,
        page_count: document.page_count as usize,
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn exposes_exactly_the_four_controlled_representations() {
        assert_eq!(DocumentRepresentation::ALL.len(), 4);
        assert_eq!(
            DocumentRepresentation::ALL
                .iter()
                .map(|representation| representation.id())
                .collect::<Vec<_>>(),
            vec![
                "text_linear",
                "page_images",
                "hybrid_text_plus_images",
                "provider_native_pdf"
            ]
        );
        assert!(DocumentRepresentation::ALL
            .iter()
            .all(|representation| representation.version() == "1"));
        assert_eq!(DocumentRepresentation::parse(LEGACY_UNCONTROLLED).unwrap(), None);
    }

    #[test]
    fn accepts_registered_cli_engine_names_and_adapter_names() {
        let artifact = RepresentationArtifact {
            metadata: RepresentationArtifactMetadata {
                representation_id: "text_linear".to_string(),
                representation_version: "1".to_string(),
                source_sha256: "source".to_string(),
                artifact_sha256: "artifact".to_string(),
                component_hashes: vec!["artifact".to_string()],
                page_count: 1,
                character_count: 1,
                render_settings: None,
                truncation_status: TruncationStatus::NotTruncated,
                generation_parameters: BTreeMap::new(),
            },
            payload: RepresentationPayload::TextLinear {
                text_path: PathBuf::new(),
            },
        };
        assert!(ensure_provider_capability("Claude", Some(&artifact)).is_ok());
        assert!(ensure_provider_capability("Claude Code", Some(&artifact)).is_ok());
        assert!(ensure_provider_capability("Antigravity", Some(&artifact)).is_ok());
        assert!(ensure_provider_capability("Antigravity CLI", Some(&artifact)).is_ok());
    }

    #[test]
    fn metadata_hashes_and_hybrid_payload_reuse_are_deterministic() {
        let directory = std::env::temp_dir().join(format!(
            "trieval-representation-test-{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&directory).expect("test directory should exist");
        let text_path = directory.join("document.txt");
        let image_manifest = directory.join("metadata.json");
        let page_path = directory.join("page-0001.png");
        fs::write(&text_path, b"page one\n\x0c\npage two").expect("text should be written");
        fs::write(&page_path, b"image-bytes").expect("image should be written");
        let source = ValidatedSource {
            path: directory.join("source.pdf"),
            sha256: "source-hash".to_string(),
            page_count: 2,
        };
        let text_hash = sha256_bytes(b"page one\n\x0c\npage two");
        let image_hash = sha256_bytes(b"image-bytes");
        let text = RepresentationArtifact {
            metadata: metadata(
                DocumentRepresentation::TextLinear,
                &source,
                text_hash.clone(),
                vec![text_hash.clone()],
                18,
                None,
                TruncationStatus::NotTruncated,
                BTreeMap::new(),
            ),
            payload: RepresentationPayload::TextLinear {
                text_path: text_path.clone(),
            },
        };
        let images = RepresentationArtifact {
            metadata: metadata(
                DocumentRepresentation::PageImages,
                &source,
                hash_ordered(&[image_hash]),
                vec![sha256_bytes(b"image-bytes")],
                0,
                Some(RenderSettings {
                    renderer: "macOS PDFKit".to_string(),
                    width_px: 1100,
                    format: "png".to_string(),
                }),
                TruncationStatus::NotTruncated,
                BTreeMap::new(),
            ),
            payload: RepresentationPayload::PageImages {
                manifest_path: image_manifest,
                page_paths: vec![page_path.clone()],
            },
        };
        let hybrid = build_hybrid(&source, &directory.join("hybrid"), &text, &images)
            .expect("hybrid artifact should build");
        let RepresentationPayload::HybridTextPlusImages {
            text_path: hybrid_text_path,
            page_paths: hybrid_page_paths,
            ..
        } = hybrid.payload
        else {
            panic!("hybrid payload should contain text and images");
        };
        assert_eq!(hybrid_text_path, text_path);
        assert_eq!(hybrid_page_paths, vec![page_path]);
        assert_eq!(hybrid.metadata.component_hashes.len(), 2);
        assert_eq!(hybrid.metadata.character_count, text.metadata.character_count);
        let _ = fs::remove_dir_all(directory);
    }
}
