use std::{
    collections::{HashMap, HashSet, VecDeque},
    fs::{self, File},
    io::{self, BufReader, Read},
    path::{Path, PathBuf},
    process::Command,
    sync::{Arc, Mutex},
    time::Duration,
};

use lopdf::Document;
use reqwest::{blocking::Client, Url};
use sha2::{Digest, Sha256};

use crate::models::{DocumentCandidate, DocumentInspection, DocumentIssue, DocumentSelection};

const PDFKIT_INSPECTION_SCRIPT: &str = include_str!("../resources/inspect-pdf.js");
const MAX_DOCUMENTS_PER_IMPORT: usize = 1_000;
const MAX_DIRECTORY_DEPTH: usize = 32;
const MAX_PDF_SIZE_BYTES: u64 = 250 * 1024 * 1024;
const MAX_GOOGLE_DRIVE_FOLDER_DEPTH: usize = 12;
const GOOGLE_DRIVE_DOWNLOAD_WORKERS: usize = 4;
const GOOGLE_DRIVE_REQUEST_TIMEOUT: Duration = Duration::from_secs(180);

#[derive(Clone, Debug, PartialEq, Eq)]
struct GoogleDriveFolderLink {
    folder_id: String,
    resource_key: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct GoogleDrivePdf {
    file_id: String,
    name: String,
    resource_key: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct GoogleDriveListing {
    pdfs: Vec<GoogleDrivePdf>,
    folders: Vec<GoogleDriveFolderLink>,
}

pub fn inspect_local_sources(
    requested_paths: &[String],
    source_type: &str,
) -> Result<DocumentInspection, String> {
    if !matches!(source_type, "local-files" | "folder" | "drive") {
        return Err(
            "Only local PDF files, local folders, and imported Google Drive PDFs can be inspected here."
                .to_string(),
        );
    }

    if requested_paths.is_empty() {
        return Ok(DocumentInspection::empty());
    }

    let mut file_paths = Vec::new();
    let mut issues = Vec::new();

    for requested_path in requested_paths {
        let path = PathBuf::from(requested_path);
        collect_source_paths(&path, source_type, 0, &mut file_paths, &mut issues);

        if file_paths.len() >= MAX_DOCUMENTS_PER_IMPORT {
            issues.push(DocumentIssue::new(
                requested_path,
                "import-limit",
                format!(
                    "Only the first {MAX_DOCUMENTS_PER_IMPORT} PDF files were inspected. Split larger collections into separate experiments."
                ),
            ));
            file_paths.truncate(MAX_DOCUMENTS_PER_IMPORT);
            break;
        }
    }

    file_paths.sort_by(|left, right| {
        left.to_string_lossy()
            .to_lowercase()
            .cmp(&right.to_string_lossy().to_lowercase())
    });

    let mut documents = Vec::new();

    for path in file_paths {
        match inspect_pdf(&path, source_type) {
            Ok(candidate) => documents.push(candidate),
            Err(issue) => issues.push(issue),
        }
    }

    mark_duplicate_documents(&mut documents);
    Ok(DocumentInspection::new(documents, issues))
}

pub fn inspect_public_google_drive_folder(
    app_data_dir: &Path,
    folder_link: &str,
) -> Result<DocumentInspection, String> {
    let root = parse_google_drive_folder_link(folder_link)?;
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(GOOGLE_DRIVE_REQUEST_TIMEOUT)
        .user_agent("TriEval-Desktop/0.1 public-drive-import")
        .build()
        .map_err(|error| format!("Could not prepare the Google Drive importer: {error}"))?;
    let mut visited_folders = HashSet::new();
    let mut pdfs = Vec::new();
    collect_public_google_drive_pdfs(&client, root, 0, &mut visited_folders, &mut pdfs)?;
    pdfs.sort_by(|left, right| {
        left.name
            .to_ascii_lowercase()
            .cmp(&right.name.to_ascii_lowercase())
    });
    pdfs.dedup_by(|left, right| left.file_id == right.file_id);
    if pdfs.is_empty() {
        return Err(
            "This public Google Drive folder contains no downloadable PDF files. Restricted folders are not imported."
                .to_string(),
        );
    }
    if pdfs.len() > MAX_DOCUMENTS_PER_IMPORT {
        return Err(format!(
            "This folder contains more than {MAX_DOCUMENTS_PER_IMPORT} PDFs. Split it into smaller public folders before importing."
        ));
    }

    let import_dir = app_data_dir
        .join("google-drive-imports")
        .join(uuid::Uuid::new_v4().to_string());
    fs::create_dir_all(&import_dir)
        .map_err(|error| format!("Could not prepare temporary Google Drive storage: {error}"))?;

    let queue = Arc::new(Mutex::new(VecDeque::from(pdfs)));
    let outcomes = Arc::new(Mutex::new(Vec::new()));
    std::thread::scope(|scope| {
        for _ in 0..GOOGLE_DRIVE_DOWNLOAD_WORKERS {
            let client = client.clone();
            let queue = Arc::clone(&queue);
            let outcomes = Arc::clone(&outcomes);
            let import_dir = import_dir.clone();
            scope.spawn(move || loop {
                let next = queue.lock().ok().and_then(|mut queue| queue.pop_front());
                let Some(pdf) = next else {
                    break;
                };
                let outcome = download_public_google_drive_pdf(&client, &import_dir, &pdf);
                if let Ok(mut outcomes) = outcomes.lock() {
                    outcomes.push(outcome);
                }
            });
        }
    });

    let mut documents = Vec::new();
    let mut issues = Vec::new();
    let mut outcomes = outcomes
        .lock()
        .map_err(|_| "Google Drive import results could not be collected.".to_string())?;
    for outcome in outcomes.drain(..) {
        match outcome {
            Ok(document) => documents.push(document),
            Err(issue) => issues.push(issue),
        }
    }
    documents.sort_by(|left, right| {
        left.display_name
            .to_ascii_lowercase()
            .cmp(&right.display_name.to_ascii_lowercase())
    });
    issues.sort_by(|left, right| {
        left.display_name
            .to_ascii_lowercase()
            .cmp(&right.display_name.to_ascii_lowercase())
    });
    mark_duplicate_documents(&mut documents);
    if documents.is_empty() {
        let detail = issues
            .first()
            .map(|issue| issue.message.as_str())
            .unwrap_or("Google Drive returned no readable PDFs.");
        return Err(format!(
            "No PDFs could be imported from this public folder. {detail}"
        ));
    }
    Ok(DocumentInspection::new(documents, issues))
}

fn collect_public_google_drive_pdfs(
    client: &Client,
    folder: GoogleDriveFolderLink,
    depth: usize,
    visited: &mut HashSet<String>,
    pdfs: &mut Vec<GoogleDrivePdf>,
) -> Result<(), String> {
    if depth > MAX_GOOGLE_DRIVE_FOLDER_DEPTH {
        return Err(
            "The public Google Drive folder is nested too deeply to import safely.".to_string(),
        );
    }
    if !visited.insert(folder.folder_id.clone()) {
        return Ok(());
    }
    if pdfs.len() >= MAX_DOCUMENTS_PER_IMPORT {
        return Ok(());
    }

    let url = embedded_google_drive_folder_url(&folder)?;
    let response = client
        .get(url)
        .send()
        .map_err(|error| format!("Could not open the public Google Drive folder: {error}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "Google Drive rejected the folder link with HTTP {}. Only folders shared with Anyone with the link are accepted.",
            response.status().as_u16()
        ));
    }
    let html = response
        .text()
        .map_err(|error| format!("Google Drive returned an unreadable folder page: {error}"))?;
    if google_drive_page_is_restricted(&html) {
        return Err(
            "This Google Drive folder is restricted. Change General access to Anyone with the link, then import it again."
                .to_string(),
        );
    }
    let listing = parse_google_drive_listing(&html);
    pdfs.extend(
        listing
            .pdfs
            .into_iter()
            .take(MAX_DOCUMENTS_PER_IMPORT.saturating_sub(pdfs.len())),
    );
    for child in listing.folders {
        collect_public_google_drive_pdfs(client, child, depth + 1, visited, pdfs)?;
        if pdfs.len() >= MAX_DOCUMENTS_PER_IMPORT {
            break;
        }
    }
    Ok(())
}

fn download_public_google_drive_pdf(
    client: &Client,
    import_dir: &Path,
    pdf: &GoogleDrivePdf,
) -> Result<DocumentCandidate, DocumentIssue> {
    let mut url = Url::parse("https://drive.usercontent.google.com/download").map_err(|error| {
        DocumentIssue::new(
            &pdf.name,
            "drive-download-url",
            format!("Could not prepare the Google Drive download URL: {error}"),
        )
    })?;
    {
        let mut query = url.query_pairs_mut();
        query
            .append_pair("id", &pdf.file_id)
            .append_pair("export", "download")
            .append_pair("confirm", "t");
        if let Some(resource_key) = pdf.resource_key.as_deref() {
            query.append_pair("resourcekey", resource_key);
        }
    }
    let response = client.get(url).send().map_err(|error| {
        DocumentIssue::new(
            &pdf.name,
            "drive-download-failed",
            format!("This public PDF could not be downloaded: {error}"),
        )
    })?;
    if !response.status().is_success() {
        return Err(DocumentIssue::new(
            &pdf.name,
            "drive-download-denied",
            format!(
                "Google Drive returned HTTP {}. The file may be restricted or downloading may be disabled.",
                response.status().as_u16()
            ),
        ));
    }
    if response
        .content_length()
        .is_some_and(|size| size > MAX_PDF_SIZE_BYTES)
    {
        return Err(DocumentIssue::new(
            &pdf.name,
            "file-too-large",
            "The PDF is larger than the 250 MB import limit.",
        ));
    }

    let file_name = safe_drive_file_name(&pdf.name, &pdf.file_id);
    let destination = import_dir.join(file_name);
    let mut file = File::create(&destination).map_err(|error| {
        DocumentIssue::new(
            &pdf.name,
            "drive-cache-failed",
            format!("Could not prepare temporary storage for this PDF: {error}"),
        )
    })?;
    let mut limited = response.take(MAX_PDF_SIZE_BYTES + 1);
    let copied = io::copy(&mut limited, &mut file).map_err(|error| {
        DocumentIssue::new(
            &pdf.name,
            "drive-download-incomplete",
            format!("The PDF download stopped before completion: {error}"),
        )
    })?;
    drop(file);
    if copied > MAX_PDF_SIZE_BYTES {
        let _ = fs::remove_file(&destination);
        return Err(DocumentIssue::new(
            &pdf.name,
            "file-too-large",
            "The PDF is larger than the 250 MB import limit.",
        ));
    }
    match inspect_pdf(&destination, "drive") {
        Ok(mut candidate) => {
            candidate.display_name = pdf.name.clone();
            Ok(candidate)
        }
        Err(mut issue) => {
            let _ = fs::remove_file(&destination);
            issue.display_name = pdf.name.clone();
            issue.message = format!(
                "{} The Drive item may not be publicly downloadable.",
                issue.message
            );
            Err(issue)
        }
    }
}

fn parse_google_drive_folder_link(value: &str) -> Result<GoogleDriveFolderLink, String> {
    let url = Url::parse(value.trim()).map_err(|_| {
        "Paste a complete Google Drive folder link beginning with https://drive.google.com/."
            .to_string()
    })?;
    if url.scheme() != "https" || url.host_str() != Some("drive.google.com") {
        return Err("Only https://drive.google.com folder links are accepted.".to_string());
    }
    let segments = url
        .path_segments()
        .map(|segments| segments.collect::<Vec<_>>())
        .unwrap_or_default();
    let folder_id = segments
        .windows(2)
        .find_map(|parts| (parts[0] == "folders").then_some(parts[1]))
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| {
            (url.path() == "/folderview").then(|| {
                url.query_pairs()
                    .find_map(|(key, value)| (key == "id").then(|| value.into_owned()))
            })?
        })
        .ok_or_else(|| "This is not a Google Drive folder link.".to_string())?;
    if folder_id.len() > 200
        || !folder_id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("The Google Drive folder identifier is invalid.".to_string());
    }
    let resource_key = url
        .query_pairs()
        .find_map(|(key, value)| (key == "resourcekey").then(|| value.into_owned()))
        .filter(|value| {
            value.len() <= 200
                && value.chars().all(|character| {
                    character.is_ascii_alphanumeric() || matches!(character, '-' | '_')
                })
        });
    Ok(GoogleDriveFolderLink {
        folder_id,
        resource_key,
    })
}

fn embedded_google_drive_folder_url(folder: &GoogleDriveFolderLink) -> Result<Url, String> {
    let mut url = Url::parse("https://drive.google.com/embeddedfolderview")
        .map_err(|error| format!("Could not prepare the Google Drive folder URL: {error}"))?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("id", &folder.folder_id);
        if let Some(resource_key) = folder.resource_key.as_deref() {
            query.append_pair("resourcekey", resource_key);
        }
    }
    Ok(url)
}

fn google_drive_page_is_restricted(html: &str) -> bool {
    let lower = html.to_ascii_lowercase();
    [
        "you need access",
        "request access",
        "access denied",
        "you don't have access",
        "you do not have access",
    ]
    .iter()
    .any(|message| lower.contains(message))
}

fn parse_google_drive_listing(html: &str) -> GoogleDriveListing {
    let mut listing = GoogleDriveListing::default();
    for item in html.split("<div class=\"flip-entry\"").skip(1) {
        let Some(item) = item
            .split("<div class=\"flip-entry-last-modified\">")
            .next()
        else {
            continue;
        };
        let Some(item_id) = between(item, "id=\"entry-", "\"") else {
            continue;
        };
        let title = between(item, "<div class=\"flip-entry-title\">", "</div>")
            .map(decode_basic_html_entities)
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| format!("{item_id}.pdf"));
        let href = between(item, "<a href=\"", "\"")
            .map(decode_basic_html_entities)
            .unwrap_or_default();
        let resource_key = Url::parse(&href).ok().and_then(|url| {
            url.query_pairs()
                .find_map(|(key, value)| (key == "resourcekey").then(|| value.into_owned()))
        });
        if item.contains("type/application/pdf")
            || item.contains("alt=\"PDF\"")
            || title.to_ascii_lowercase().ends_with(".pdf")
        {
            listing.pdfs.push(GoogleDrivePdf {
                file_id: item_id.to_string(),
                name: title,
                resource_key,
            });
        } else if href.contains("drive.google.com/drive/folders/") {
            if let Ok(folder) = parse_google_drive_folder_link(&href) {
                listing.folders.push(folder);
            }
        }
    }
    listing
}

fn between<'a>(value: &'a str, start: &str, end: &str) -> Option<&'a str> {
    let start = value.find(start)? + start.len();
    let remainder = &value[start..];
    let end = remainder.find(end)?;
    Some(&remainder[..end])
}

fn decode_basic_html_entities(value: &str) -> String {
    value
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

fn safe_drive_file_name(name: &str, file_id: &str) -> String {
    let mut safe = name
        .chars()
        .map(|character| {
            if character.is_alphanumeric() || matches!(character, ' ' | '-' | '_' | '.' | '(' | ')')
            {
                character
            } else {
                '_'
            }
        })
        .collect::<String>();
    safe = safe.trim().trim_matches('.').to_string();
    let stem = safe
        .strip_suffix(".pdf")
        .or_else(|| safe.strip_suffix(".PDF"))
        .unwrap_or(&safe)
        .trim();
    let stem = if stem.is_empty() {
        "Google Drive PDF"
    } else {
        stem
    };
    let short_id = file_id.chars().take(12).collect::<String>();
    format!("{stem}--{short_id}.pdf")
}

pub fn inspect_document_selections(
    selections: &[DocumentSelection],
) -> Result<DocumentInspection, String> {
    if selections.len() > MAX_DOCUMENTS_PER_IMPORT {
        return Err(format!(
            "A single experiment can include up to {MAX_DOCUMENTS_PER_IMPORT} PDFs."
        ));
    }

    let mut documents = Vec::new();
    let mut issues = Vec::new();
    for selection in selections {
        let inspection = inspect_local_sources(
            std::slice::from_ref(&selection.source_path),
            &selection.source_type,
        )?;
        documents.extend(inspection.documents);
        issues.extend(inspection.issues);
    }

    mark_duplicate_documents(&mut documents);
    Ok(DocumentInspection::new(documents, issues))
}

fn mark_duplicate_documents(documents: &mut [DocumentCandidate]) {
    let mut first_document_by_hash: HashMap<String, String> = HashMap::new();

    for document in documents {
        if let Some(first_name) = first_document_by_hash.get(&document.content_hash) {
            document.validation_status = "duplicate".to_string();
            document.warning = Some(format!(
                "Same PDF content as {first_name}. It will not be copied twice."
            ));
        } else {
            first_document_by_hash
                .insert(document.content_hash.clone(), document.display_name.clone());
            document.validation_status = "ready".to_string();
        }
    }
}

fn collect_source_paths(
    path: &Path,
    source_type: &str,
    depth: usize,
    files: &mut Vec<PathBuf>,
    issues: &mut Vec<DocumentIssue>,
) {
    if files.len() >= MAX_DOCUMENTS_PER_IMPORT {
        return;
    }

    let display_path = path.display().to_string();
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) => {
            issues.push(DocumentIssue::new(
                &display_path,
                "unreadable",
                format!("This item could not be read: {error}"),
            ));
            return;
        }
    };

    if metadata.file_type().is_symlink() {
        issues.push(DocumentIssue::new(
            &display_path,
            "symlink-skipped",
            "Linked files and folders are skipped to keep imports inside the selected collection.",
        ));
        return;
    }

    if metadata.is_file() {
        if is_pdf_extension(path) {
            files.push(path.to_path_buf());
        } else if source_type == "local-files" {
            issues.push(DocumentIssue::new(
                &display_path,
                "not-pdf",
                "Only PDF files can be added to an evaluation experiment.",
            ));
        }
        return;
    }

    if !metadata.is_dir() {
        issues.push(DocumentIssue::new(
            &display_path,
            "unsupported-item",
            "This item is not a regular file or folder.",
        ));
        return;
    }

    if source_type != "folder" {
        issues.push(DocumentIssue::new(
            &display_path,
            "folder-not-expected",
            "Use Choose folder to discover PDFs inside a folder.",
        ));
        return;
    }

    if depth >= MAX_DIRECTORY_DEPTH {
        issues.push(DocumentIssue::new(
            &display_path,
            "folder-depth-limit",
            "This folder is nested too deeply to scan safely.",
        ));
        return;
    }

    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(error) => {
            issues.push(DocumentIssue::new(
                &display_path,
                "folder-unreadable",
                format!("This folder could not be read: {error}"),
            ));
            return;
        }
    };

    let mut entries = entries.filter_map(Result::ok).collect::<Vec<_>>();
    entries.sort_by_key(|entry| entry.file_name().to_string_lossy().to_lowercase());

    for entry in entries {
        collect_source_paths(&entry.path(), source_type, depth + 1, files, issues);
        if files.len() >= MAX_DOCUMENTS_PER_IMPORT {
            break;
        }
    }
}

fn inspect_pdf(path: &Path, source_type: &str) -> Result<DocumentCandidate, DocumentIssue> {
    let display_path = path.display().to_string();
    let canonical_path = fs::canonicalize(path).map_err(|error| {
        DocumentIssue::new(
            &display_path,
            "path-unavailable",
            format!("The selected path could not be resolved: {error}"),
        )
    })?;
    let metadata = fs::metadata(&canonical_path).map_err(|error| {
        DocumentIssue::new(
            &display_path,
            "metadata-unavailable",
            format!("File details could not be read: {error}"),
        )
    })?;

    if metadata.len() == 0 {
        return Err(DocumentIssue::new(
            &display_path,
            "empty-file",
            "The file is empty.",
        ));
    }
    if metadata.len() > MAX_PDF_SIZE_BYTES {
        return Err(DocumentIssue::new(
            &display_path,
            "file-too-large",
            "The PDF is larger than the 250 MB local intake limit.",
        ));
    }

    let mut header = [0_u8; 5];
    File::open(&canonical_path)
        .and_then(|mut file| file.read_exact(&mut header))
        .map_err(|error| {
            DocumentIssue::new(
                &display_path,
                "header-unreadable",
                format!("The PDF header could not be read: {error}"),
            )
        })?;
    if &header != b"%PDF-" {
        return Err(DocumentIssue::new(
            &display_path,
            "invalid-header",
            "The file extension is PDF, but its contents are not a PDF document.",
        ));
    }

    let (page_count, warning) = match Document::load(&canonical_path) {
        Ok(pdf) => (pdf.get_pages().len(), None),
        Err(strict_error) => match inspect_pdf_with_pdfkit(&canonical_path) {
            Ok(page_count) => (
                page_count,
                Some(format!(
                    "The strict PDF parser reported {strict_error}. macOS PDFKit verified every page; TriEval will preserve the original and use rendered pages as the authoritative representation."
                )),
            ),
            Err(pdfkit_error) => {
                return Err(DocumentIssue::new(
                    &display_path,
                    "invalid-pdf",
                    format!(
                        "The PDF structure could not be opened: {strict_error}. {pdfkit_error}"
                    ),
                ));
            }
        },
    };
    if page_count == 0 {
        return Err(DocumentIssue::new(
            &display_path,
            "no-pages",
            "The PDF does not contain any readable pages.",
        ));
    }

    let content_hash = sha256_file(&canonical_path).map_err(|error| {
        DocumentIssue::new(
            &display_path,
            "hash-failed",
            format!("The PDF could not be fingerprinted: {error}"),
        )
    })?;
    let display_name = canonical_path
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled.pdf".to_string());

    Ok(DocumentCandidate {
        source_path: canonical_path.display().to_string(),
        source_type: source_type.to_string(),
        display_name,
        file_size: metadata.len(),
        page_count: page_count as u64,
        content_hash,
        validation_status: "ready".to_string(),
        warning,
    })
}

fn inspect_pdf_with_pdfkit(path: &Path) -> Result<usize, String> {
    if !cfg!(target_os = "macos") {
        return Err("PDFKit compatibility inspection is available only on macOS.".to_string());
    }
    let temporary_directory =
        std::env::temp_dir().join(format!("trieval-pdf-inspection-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&temporary_directory)
        .map_err(|error| format!("Could not prepare PDFKit inspection: {error}"))?;
    let script_path = temporary_directory.join("inspect-pdf.js");
    let result = (|| {
        fs::write(&script_path, PDFKIT_INSPECTION_SCRIPT)
            .map_err(|error| format!("Could not prepare PDFKit inspection: {error}"))?;
        let output = Command::new("/usr/bin/osascript")
            .args(["-l", "JavaScript"])
            .arg(&script_path)
            .arg(path)
            .output()
            .map_err(|error| format!("Could not start PDFKit inspection: {error}"))?;
        if !output.status.success() {
            let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if detail.is_empty() {
                "macOS PDFKit could not open this PDF.".to_string()
            } else {
                format!("macOS PDFKit could not open this PDF: {detail}")
            });
        }
        let value: serde_json::Value = serde_json::from_slice(&output.stdout)
            .map_err(|error| format!("PDFKit returned an invalid inspection result: {error}"))?;
        value
            .get("pageCount")
            .and_then(serde_json::Value::as_u64)
            .and_then(|count| usize::try_from(count).ok())
            .filter(|count| *count > 0)
            .ok_or_else(|| "macOS PDFKit found no readable pages.".to_string())
    })();
    let _ = fs::remove_dir_all(&temporary_directory);
    result
}

fn sha256_file(path: &Path) -> std::io::Result<String> {
    let mut reader = BufReader::new(File::open(path)?);
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];

    loop {
        let read = reader.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }

    let digest = hasher.finalize();
    Ok(digest.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn is_pdf_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
}

#[cfg(test)]
pub(crate) fn write_test_pdf(path: &Path, title: &str) {
    use lopdf::{
        content::{Content, Operation},
        dictionary, Object, Stream,
    };

    let mut document = Document::with_version("1.5");
    let pages_id = document.new_object_id();
    let font_id = document.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });
    let content = Content {
        operations: vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("Td", vec![48.into(), 780.into()]),
            Operation::new(
                "Tj",
                vec![Object::string_literal(format!(
                    "{title}. The company reports twelve paying customers and monthly recurring revenue of four thousand dollars."
                ))],
            ),
            Operation::new("ET", vec![]),
        ],
    }
    .encode()
    .expect("test PDF content should encode");
    let content_id = document.add_object(Stream::new(dictionary! {}, content));
    let page_id = document.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
        "Resources" => dictionary! {
            "Font" => dictionary! { "F1" => font_id },
        },
        "Contents" => content_id,
    });
    document.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        }),
    );
    let catalog_id = document.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    let info_id = document.add_object(dictionary! {
        "Title" => Object::string_literal(title),
    });
    document.trailer.set("Root", catalog_id);
    document.trailer.set("Info", info_id);
    document.compress();
    document.save(path).expect("test PDF should save");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temporary_directory() -> PathBuf {
        std::env::temp_dir().join(format!("trieval-doc-test-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn inspects_a_single_pdf() {
        let directory = temporary_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("single.pdf");
        write_test_pdf(&pdf_path, "Single");

        let inspection = inspect_local_sources(&[pdf_path.display().to_string()], "local-files")
            .expect("PDF should inspect");

        assert_eq!(inspection.ready_count, 1);
        assert_eq!(inspection.duplicate_count, 0);
        assert_eq!(inspection.rejected_count, 0);
        assert_eq!(inspection.documents[0].page_count, 1);
        assert_eq!(inspection.documents[0].content_hash.len(), 64);

        fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }

    #[test]
    fn scans_nested_folders_and_reports_duplicates_and_invalid_pdfs() {
        let directory = temporary_directory();
        let nested = directory.join("nested");
        fs::create_dir_all(&nested).expect("nested directory should exist");
        let first_pdf = directory.join("first.pdf");
        let second_pdf = nested.join("second.pdf");
        let duplicate_pdf = nested.join("duplicate.pdf");
        let invalid_pdf = nested.join("broken.pdf");
        write_test_pdf(&first_pdf, "First");
        write_test_pdf(&second_pdf, "Second");
        fs::copy(&first_pdf, &duplicate_pdf).expect("duplicate fixture should copy");
        fs::write(&invalid_pdf, b"%PDF-not-a-real-document").expect("invalid fixture should save");
        fs::write(nested.join("notes.txt"), b"ignored").expect("non-PDF fixture should save");

        let inspection = inspect_local_sources(&[directory.display().to_string()], "folder")
            .expect("folder should inspect");

        assert_eq!(inspection.ready_count, 2);
        assert_eq!(inspection.duplicate_count, 1);
        assert_eq!(inspection.rejected_count, 1);
        assert_eq!(inspection.discovered_count, 4);
        assert_eq!(inspection.issues[0].code, "invalid-pdf");

        fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }

    #[test]
    fn accepts_only_google_drive_folder_links() {
        let parsed = parse_google_drive_folder_link(
            "https://drive.google.com/drive/folders/folder_ABC-123?usp=sharing&resourcekey=key_123",
        )
        .expect("a Drive folder link should parse");
        assert_eq!(parsed.folder_id, "folder_ABC-123");
        assert_eq!(parsed.resource_key.as_deref(), Some("key_123"));

        assert!(parse_google_drive_folder_link(
            "https://drive.google.com/file/d/file_ABC-123/view"
        )
        .is_err());
        assert!(
            parse_google_drive_folder_link("https://example.com/drive/folders/folder_ABC-123")
                .is_err()
        );
    }

    #[test]
    fn reads_pdf_and_nested_folder_items_from_a_public_drive_listing() {
        let html = r#"
            <div class="flip-entry" id="entry-pdf_123" tabindex="0">
              <a href="https://drive.google.com/file/d/pdf_123/view?resourcekey=file_key">
                <img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf" alt=""/>
                <div class="flip-entry-title">Pitch &amp; Evidence.pdf</div>
              </a>
            </div><div class="flip-entry-last-modified"><div>1/1/26</div></div>
            <div class="flip-entry" id="entry-child_456" tabindex="0">
              <a href="https://drive.google.com/drive/folders/child_456?resourcekey=child_key">
                <img src="https://drive-thirdparty.googleusercontent.com/16/type/application/vnd.google-apps.folder" alt=""/>
                <div class="flip-entry-title">More decks</div>
              </a>
            </div><div class="flip-entry-last-modified"><div>1/1/26</div></div>
        "#;

        let listing = parse_google_drive_listing(html);
        assert_eq!(
            listing.pdfs,
            vec![GoogleDrivePdf {
                file_id: "pdf_123".to_string(),
                name: "Pitch & Evidence.pdf".to_string(),
                resource_key: Some("file_key".to_string()),
            }]
        );
        assert_eq!(
            listing.folders,
            vec![GoogleDriveFolderLink {
                folder_id: "child_456".to_string(),
                resource_key: Some("child_key".to_string()),
            }]
        );
    }

    #[test]
    fn imported_google_drive_pdfs_remain_valid_experiment_selections() {
        let directory = temporary_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("drive-import.pdf");
        write_test_pdf(&pdf_path, "Drive import");

        let inspection = inspect_document_selections(&[DocumentSelection {
            source_path: pdf_path.display().to_string(),
            source_type: "drive".to_string(),
        }])
        .expect("a downloaded Drive PDF should remain a valid selection");

        assert_eq!(inspection.ready_count, 1);
        assert_eq!(inspection.documents[0].source_type, "drive");
        fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }

    #[test]
    #[ignore = "requires a public Google Drive folder and network access"]
    fn imports_a_real_anonymous_google_drive_folder() {
        let directory = temporary_directory();
        fs::create_dir_all(&directory).expect("temporary directory should exist");

        let inspection = inspect_public_google_drive_folder(
            &directory,
            "https://drive.google.com/drive/folders/0B28Gtf1n8u8DcTVBWHN3QzA2SDQ",
        )
        .expect("a public Drive folder should import without a Google account");

        assert!(inspection.ready_count >= 1);
        assert!(inspection
            .documents
            .iter()
            .all(|document| document.source_type == "drive"));
        fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }
}
