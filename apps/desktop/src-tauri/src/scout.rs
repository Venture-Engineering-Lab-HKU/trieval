use std::{
    fs,
    path::{Path, PathBuf},
    time::Instant,
};

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

use crate::{
    db::AppState,
    models::{
        EvaluationProfile, ScoutApprovalInput, ScoutApprovalOutcome, ScoutApprovalRequest,
        ScoutMessage, ScoutSessionSnapshot, ScoutSourceSummary, ScoutTurnInput, ScoutTurnOutcome,
    },
    opik, profile_sources, scout_llm,
};

const MAX_HISTORY_MESSAGES: usize = 24;
const MAX_SOURCE_CONTEXT_CHARS: usize = 180_000;

pub fn load_session(
    state: &AppState,
    session_id: Option<String>,
    profile_id: Option<String>,
) -> Result<ScoutSessionSnapshot, String> {
    let resolved = ensure_session(state, session_id.as_deref(), profile_id.as_deref())?;
    snapshot(state, &resolved)
}

pub fn clear_sessions(state: &AppState) -> Result<(), String> {
    {
        let connection = state.lock_connection()?;
        connection
            .execute("DELETE FROM scout_sessions", [])
            .map_err(|error| format!("Could not clear the Scout conversation: {error}"))?;
    }

    let source_root = state.app_data_dir().join("scout-sources");
    if source_root.is_dir() {
        fs::remove_dir_all(&source_root)
            .map_err(|error| format!("Could not clear Scout's temporary attachments: {error}"))?;
    }
    Ok(())
}

pub fn run_turn(state: &AppState, input: &ScoutTurnInput) -> Result<ScoutTurnOutcome, String> {
    if input.message.trim().is_empty() && input.attachments.is_empty() {
        return Err("Write a message or attach a PDF or workbook.".to_string());
    }
    let profile_id =
        (!input.profile.profile_id.trim().is_empty()).then(|| input.profile.profile_id.clone());
    let session_id = ensure_session(state, input.session_id.as_deref(), profile_id.as_deref())?;
    if has_pending_approval(state, &session_id)? {
        return Err(
            "Approve, reject, or revise Scout's pending profile change before sending another message."
                .to_string(),
        );
    }

    let trace_id = uuid::Uuid::new_v4().to_string();
    let trace_event_id = uuid::Uuid::new_v4().to_string();
    let started_at = Utc::now().to_rfc3339();
    insert_trace_start(
        state,
        &trace_event_id,
        &session_id,
        &trace_id,
        &started_at,
        json!({
            "messageCharacters": input.message.chars().count(),
            "attachmentCount": input.attachments.len(),
            "profileId": profile_id,
        }),
    )?;
    let turn_started = Instant::now();
    let user_message_id = uuid::Uuid::new_v4().to_string();
    let display_message = if input.message.trim().is_empty() {
        format!(
            "Please review the {} attached source{}.",
            input.attachments.len(),
            if input.attachments.len() == 1 {
                ""
            } else {
                "s"
            }
        )
    } else {
        input.message.trim().to_string()
    };
    let attachment_names = input
        .attachments
        .iter()
        .map(|attachment| display_name(Path::new(&attachment.source_path)))
        .collect::<Vec<_>>();
    insert_message(
        state,
        &user_message_id,
        &session_id,
        "user",
        &display_message,
        &attachment_names,
        json!({ "traceId": trace_id }),
    )?;

    for attachment in &input.attachments {
        if let Err(error) = ingest_attachment(
            state,
            &session_id,
            &user_message_id,
            Path::new(&attachment.source_path),
        ) {
            finish_trace(state, &trace_event_id, "failed", json!({ "error": error }))?;
            return Err(error);
        }
    }

    let history_context = history_context(state, &session_id)?;
    let source_context = source_context(state, &session_id)?;
    let result = match scout_llm::chat_turn(
        &display_message,
        &history_context,
        &input.profile,
        &source_context,
    ) {
        Ok(result) => result,
        Err(error) => {
            finish_trace(state, &trace_event_id, "failed", json!({ "error": error }))?;
            return Err(error);
        }
    };

    let assistant_message_id = uuid::Uuid::new_v4().to_string();
    let mut assistant_content = result.answer.trim().to_string();
    let mut proposal_created = false;
    if is_mutating_tool(&result.tool_name) {
        if let Some(mut proposed_profile) = result.proposed_profile {
            proposed_profile.profile_id = input.profile.profile_id.clone();
            proposed_profile.version = input.profile.version;
            proposed_profile.read_only = false;
            proposed_profile.preferred_model = Some("gpt-5.6-terra".to_string());
            proposed_profile.preferred_reasoning_effort = Some("medium".to_string());
            let audited_profile = scout_llm::audit_evaluation_profile(
                &display_message,
                &source_context,
                &proposed_profile,
            )
            .and_then(|mut profile| {
                profile_sources::complete_recoverable_scout_fields(
                    &mut profile,
                    &display_message,
                    &source_context,
                );
                match profile_sources::validate_scout_profile(&profile) {
                    Ok(_) => Ok(profile),
                    Err(validation_error) => {
                        let mut completed = scout_llm::complete_evaluation_profile(
                            &display_message,
                            &source_context,
                            &profile,
                            &validation_error,
                        )?;
                        profile_sources::complete_recoverable_scout_fields(
                            &mut completed,
                            &display_message,
                            &source_context,
                        );
                        profile_sources::validate_scout_profile(&completed)?;
                        Ok(completed)
                    }
                }
            });
            match audited_profile {
                Ok(proposed_profile) => {
                    let summary = if result.proposal_summary.trim().is_empty() {
                        format!(
                            "Scout proposes a {} change.",
                            result.tool_name.replace('_', " ")
                        )
                    } else {
                        result.proposal_summary.trim().to_string()
                    };
                    create_proposal(
                        state,
                        &session_id,
                        &assistant_message_id,
                        &result.tool_name,
                        &summary,
                        &proposed_profile,
                        turn_started.elapsed().as_millis() as i64,
                    )?;
                    proposal_created = true;
                    if assistant_content.is_empty() {
                        assistant_content =
                            "I prepared a profile change. Review it below before applying it."
                                .to_string();
                    }
                }
                Err(error) => {
                    record_read_only_tool(
                        state,
                        &session_id,
                        &assistant_message_id,
                        &result.tool_name,
                        turn_started.elapsed().as_millis() as i64,
                    )?;
                    assistant_content = format!(
                        "Scout generated a draft, but it did not pass the profile quality checks, so nothing was changed. The source remains attached. Quality check: {error}"
                    );
                }
            }
        } else {
            record_read_only_tool(
                state,
                &session_id,
                &assistant_message_id,
                &result.tool_name,
                turn_started.elapsed().as_millis() as i64,
            )?;
            assistant_content = missing_proposal_message(result.proposal_error.as_deref());
        }
    } else {
        record_read_only_tool(
            state,
            &session_id,
            &assistant_message_id,
            &result.tool_name,
            turn_started.elapsed().as_millis() as i64,
        )?;
        if assistant_content.is_empty() {
            assistant_content = "What would you like to work on next?".to_string();
        }
    }
    insert_message(
        state,
        &assistant_message_id,
        &session_id,
        "assistant",
        &assistant_content,
        &[],
        json!({
            "traceId": trace_id,
            "toolName": result.tool_name,
            "proposalCreated": proposal_created,
            "proposalDecodeFailed": result.proposal_error.is_some(),
        }),
    )?;
    touch_session(state, &session_id)?;
    finish_trace(
        state,
        &trace_event_id,
        "completed",
        json!({
            "toolName": result.tool_name,
            "proposalCreated": proposal_created,
            "proposalError": result.proposal_error,
            "latencyMs": turn_started.elapsed().as_millis(),
        }),
    )?;

    Ok(ScoutTurnOutcome {
        session: snapshot(state, &session_id)?,
        trace_id,
    })
}

fn missing_proposal_message(proposal_error: Option<&str>) -> String {
    match proposal_error.map(str::trim).filter(|error| !error.is_empty()) {
        Some(error) => format!(
            "Scout could not finish an editable profile, so nothing was changed. The source remains attached. Profile error: {error}"
        ),
        None => {
            "Scout did not return an editable profile, so nothing was changed. The source remains attached."
                .to_string()
        }
    }
}

pub fn decide_approval(
    state: &AppState,
    input: &ScoutApprovalInput,
) -> Result<ScoutApprovalOutcome, String> {
    if !matches!(input.decision.as_str(), "approved" | "rejected") {
        return Err("Scout approval decisions must be approved or rejected.".to_string());
    }
    let (profile_json, tool_call_id): (String, String) = {
        let connection = state.lock_connection()?;
        connection
            .query_row(
                r#"
                SELECT proposed_profile_json, tool_call_id
                FROM scout_approvals
                WHERE approval_id = ?1 AND session_id = ?2 AND status = 'pending'
                "#,
                params![input.approval_id, input.session_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|error| format!("Could not read Scout's pending change: {error}"))?
            .ok_or_else(|| "This Scout change is no longer awaiting a decision.".to_string())?
    };
    let applied_profile = if input.decision == "approved" {
        Some(
            serde_json::from_str::<EvaluationProfile>(&profile_json)
                .map_err(|error| format!("Scout's stored profile change is invalid: {error}"))?,
        )
    } else {
        None
    };
    let now = Utc::now().to_rfc3339();
    {
        let mut connection = state.lock_connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start the Scout approval transaction: {error}"))?;
        transaction
            .execute(
                "UPDATE scout_approvals SET status = ?1, decided_at = ?2 WHERE approval_id = ?3",
                params![input.decision, now, input.approval_id],
            )
            .map_err(|error| format!("Could not save the Scout decision: {error}"))?;
        transaction
            .execute(
                "UPDATE scout_tool_calls SET result_status = ?1, completed_at = ?2 WHERE tool_call_id = ?3",
                params![
                    if input.decision == "approved" {
                        "completed"
                    } else {
                        "interrupted"
                    },
                    now,
                    tool_call_id
                ],
            )
            .map_err(|error| format!("Could not finish the Scout tool call: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not finish the Scout approval transaction: {error}"))?;
    }
    let content = if input.decision == "approved" {
        "Applied the approved change to the visible profile draft. It is still unsaved; review it and choose Save profile when ready."
    } else {
        "Rejected that proposed change. The visible profile draft was not modified."
    };
    insert_message(
        state,
        &uuid::Uuid::new_v4().to_string(),
        &input.session_id,
        "assistant",
        content,
        &[],
        json!({ "approvalId": input.approval_id, "decision": input.decision }),
    )?;
    touch_session(state, &input.session_id)?;
    Ok(ScoutApprovalOutcome {
        session: snapshot(state, &input.session_id)?,
        applied_profile,
    })
}

fn ensure_session(
    state: &AppState,
    session_id: Option<&str>,
    profile_id: Option<&str>,
) -> Result<String, String> {
    if let Some(session_id) = session_id.filter(|value| !value.trim().is_empty()) {
        let connection = state.lock_connection()?;
        let exists: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM scout_sessions WHERE session_id = ?1",
                params![session_id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not find the Scout conversation: {error}"))?;
        if exists != 1 {
            return Err("This Scout conversation could not be found.".to_string());
        }
        if let Some(profile_id) = profile_id.filter(|value| !value.trim().is_empty()) {
            connection
                .execute(
                    "UPDATE scout_sessions SET profile_id = ?1, updated_at = ?2 WHERE session_id = ?3",
                    params![profile_id, Utc::now().to_rfc3339(), session_id],
                )
                .map_err(|error| {
                    format!("Could not link the Scout conversation to the saved profile: {error}")
                })?;
        }
        return Ok(session_id.to_string());
    }

    let session_id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    state
        .lock_connection()?
        .execute(
            r#"
            INSERT INTO scout_sessions (session_id, profile_id, status, created_at, updated_at)
            VALUES (?1, ?2, 'active', ?3, ?3)
            "#,
            params![session_id, profile_id, now],
        )
        .map_err(|error| format!("Could not start the Scout conversation: {error}"))?;
    Ok(session_id)
}

fn ingest_attachment(
    state: &AppState,
    session_id: &str,
    message_id: &str,
    path: &Path,
) -> Result<(), String> {
    let extracted = profile_sources::extract_source(path).map_err(|issue| {
        format!(
            "{} could not be attached: {}",
            issue.display_name, issue.message
        )
    })?;
    let destination_dir = state.app_data_dir().join("scout-sources").join(session_id);
    fs::create_dir_all(&destination_dir)
        .map_err(|error| format!("Could not prepare Scout attachment storage: {error}"))?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("source");
    let managed_path = destination_dir.join(format!(
        "{}.{}",
        extracted.candidate.content_hash, extension
    ));
    if !managed_path.exists() {
        fs::copy(path, &managed_path).map_err(|error| {
            format!(
                "Could not copy {} into Scout's managed storage: {error}",
                extracted.candidate.display_name
            )
        })?;
    }
    let source_id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let risk_tags = detect_risk_tags(&extracted.extracted_text);
    let connection = state.lock_connection()?;
    connection
        .execute(
            r#"
            INSERT INTO scout_sources (
                source_id, session_id, message_id, source_type, source_locator,
                display_name, content_hash, managed_path, extraction_status,
                summary, extracted_text, metadata_json, risk_tags_json, created_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
            "#,
            params![
                source_id,
                session_id,
                message_id,
                extracted.candidate.source_type,
                extracted.candidate.source_path,
                extracted.candidate.display_name,
                extracted.candidate.content_hash,
                managed_path.display().to_string(),
                extracted.candidate.extraction_status,
                extracted.candidate.summary,
                extracted.extracted_text,
                extracted.metadata.to_string(),
                serde_json::to_string(&risk_tags)
                    .map_err(|error| format!("Could not save source safeguards: {error}"))?,
                now,
            ],
        )
        .map_err(|error| format!("Could not save the Scout attachment: {error}"))?;
    if !risk_tags.is_empty() {
        connection
            .execute(
                r#"
                INSERT INTO scout_guardrail_events (
                    event_id, session_id, message_id, event_type,
                    severity, details_json, created_at
                ) VALUES (?1, ?2, ?3, 'prompt-injection-signal', 'warning', ?4, ?5)
                "#,
                params![
                    uuid::Uuid::new_v4().to_string(),
                    session_id,
                    message_id,
                    json!({ "sourceId": source_id, "riskTags": risk_tags }).to_string(),
                    now,
                ],
            )
            .map_err(|error| format!("Could not save the source safeguard: {error}"))?;
    }
    Ok(())
}

fn insert_message(
    state: &AppState,
    message_id: &str,
    session_id: &str,
    role: &str,
    content: &str,
    attachments: &[String],
    metadata: Value,
) -> Result<(), String> {
    let attachments_json = serde_json::to_string(attachments)
        .map_err(|error| format!("Could not serialize Scout attachments: {error}"))?;
    state
        .lock_connection()?
        .execute(
            r#"
            INSERT INTO scout_messages (
                message_id, session_id, role, content,
                attachments_json, metadata_json, created_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
            "#,
            params![
                message_id,
                session_id,
                role,
                content,
                attachments_json,
                metadata.to_string(),
                Utc::now().to_rfc3339()
            ],
        )
        .map_err(|error| format!("Could not save the Scout message: {error}"))?;
    Ok(())
}

fn create_proposal(
    state: &AppState,
    session_id: &str,
    _message_id: &str,
    tool_name: &str,
    summary: &str,
    proposed_profile: &EvaluationProfile,
    latency_ms: i64,
) -> Result<(), String> {
    let tool_call_id = uuid::Uuid::new_v4().to_string();
    let approval_id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let proposed_json = serde_json::to_string(proposed_profile)
        .map_err(|error| format!("Could not serialize Scout's profile change: {error}"))?;
    let mut connection = state.lock_connection()?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Could not start the Scout proposal transaction: {error}"))?;
    transaction
        .execute(
            r#"
            INSERT INTO scout_tool_calls (
                tool_call_id, session_id, message_id, tool_name,
                arguments_json, result_status, latency_ms, created_at
            ) VALUES (?1, ?2, NULL, ?3, ?4, 'pending', ?5, ?6)
            "#,
            params![
                tool_call_id,
                session_id,
                tool_name,
                json!({ "proposedProfile": proposed_profile }).to_string(),
                latency_ms,
                now,
            ],
        )
        .map_err(|error| format!("Could not save Scout's tool call: {error}"))?;
    transaction
        .execute(
            r#"
            INSERT INTO scout_approvals (
                approval_id, session_id, tool_call_id, status,
                title, summary, proposed_profile_json, created_at
            ) VALUES (?1, ?2, ?3, 'pending', ?4, ?5, ?6, ?7)
            "#,
            params![
                approval_id,
                session_id,
                tool_call_id,
                format!("Apply {}", tool_name.replace('_', " ")),
                summary,
                proposed_json,
                now,
            ],
        )
        .map_err(|error| format!("Could not save Scout's approval request: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Could not finish the Scout proposal transaction: {error}"))
}

fn record_read_only_tool(
    state: &AppState,
    session_id: &str,
    _message_id: &str,
    tool_name: &str,
    latency_ms: i64,
) -> Result<(), String> {
    if tool_name == "none" {
        return Ok(());
    }
    let now = Utc::now().to_rfc3339();
    state
        .lock_connection()?
        .execute(
            r#"
            INSERT INTO scout_tool_calls (
                tool_call_id, session_id, message_id, tool_name,
                arguments_json, result_status, latency_ms, created_at, completed_at
            ) VALUES (?1, ?2, NULL, ?3, '{}', 'completed', ?4, ?5, ?5)
            "#,
            params![
                uuid::Uuid::new_v4().to_string(),
                session_id,
                tool_name,
                latency_ms,
                now
            ],
        )
        .map_err(|error| format!("Could not trace Scout's read-only tool: {error}"))?;
    Ok(())
}

fn snapshot(state: &AppState, session_id: &str) -> Result<ScoutSessionSnapshot, String> {
    let connection = state.lock_connection()?;
    let profile_id: Option<String> = connection
        .query_row(
            "SELECT profile_id FROM scout_sessions WHERE session_id = ?1",
            params![session_id],
            |row| row.get(0),
        )
        .map_err(|error| format!("Could not read the Scout conversation: {error}"))?;
    let mut message_statement = connection
        .prepare(
            r#"
            SELECT message_id, role, content, attachments_json, created_at
            FROM scout_messages WHERE session_id = ?1
            ORDER BY created_at, rowid
            "#,
        )
        .map_err(|error| format!("Could not prepare Scout messages: {error}"))?;
    let messages = message_statement
        .query_map(params![session_id], |row| {
            let attachments_json: String = row.get(3)?;
            Ok(ScoutMessage {
                message_id: row.get(0)?,
                role: row.get(1)?,
                content: row.get(2)?,
                attachments: serde_json::from_str(&attachments_json).unwrap_or_default(),
                created_at: row.get(4)?,
            })
        })
        .map_err(|error| format!("Could not read Scout messages: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not decode Scout messages: {error}"))?;
    let mut source_statement = connection
        .prepare(
            r#"
            SELECT source_id, display_name, source_type, extraction_status, summary, created_at
            FROM scout_sources WHERE session_id = ?1
            ORDER BY created_at, rowid
            "#,
        )
        .map_err(|error| format!("Could not prepare Scout sources: {error}"))?;
    let sources = source_statement
        .query_map(params![session_id], |row| {
            Ok(ScoutSourceSummary {
                source_id: row.get(0)?,
                display_name: row.get(1)?,
                source_type: row.get(2)?,
                extraction_status: row.get(3)?,
                summary: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(|error| format!("Could not read Scout sources: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not decode Scout sources: {error}"))?;
    let pending: Option<(String, String, String, String, String)> = connection
        .query_row(
            r#"
            SELECT a.approval_id, t.tool_name, a.title, a.summary, a.proposed_profile_json
            FROM scout_approvals a
            JOIN scout_tool_calls t ON t.tool_call_id = a.tool_call_id
            WHERE a.session_id = ?1 AND a.status = 'pending'
            ORDER BY a.created_at DESC LIMIT 1
            "#,
            params![session_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .optional()
        .map_err(|error| format!("Could not read Scout's pending approval: {error}"))?;
    let pending_approval = pending
        .map(
            |(approval_id, tool_name, title, summary, profile_json)| -> Result<_, String> {
                Ok(ScoutApprovalRequest {
                    approval_id,
                    tool_name,
                    title,
                    summary,
                    proposed_profile: serde_json::from_str(&profile_json).map_err(|error| {
                        format!("Scout's pending profile change is invalid: {error}")
                    })?,
                })
            },
        )
        .transpose()?;
    Ok(ScoutSessionSnapshot {
        session_id: session_id.to_string(),
        profile_id,
        messages,
        sources,
        pending_approval,
    })
}

fn history_context(state: &AppState, session_id: &str) -> Result<String, String> {
    let connection = state.lock_connection()?;
    let mut statement = connection
        .prepare(
            r#"
            SELECT role, content FROM scout_messages
            WHERE session_id = ?1
            ORDER BY created_at DESC, rowid DESC
            LIMIT ?2
            "#,
        )
        .map_err(|error| format!("Could not prepare Scout history: {error}"))?;
    let mut rows = statement
        .query_map(params![session_id, MAX_HISTORY_MESSAGES as i64], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Could not read Scout history: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not decode Scout history: {error}"))?;
    rows.reverse();
    Ok(rows
        .into_iter()
        .map(|(role, content)| format!("{role}: {content}"))
        .collect::<Vec<_>>()
        .join("\n"))
}

fn source_context(state: &AppState, session_id: &str) -> Result<String, String> {
    let connection = state.lock_connection()?;
    let mut statement = connection
        .prepare(
            r#"
            SELECT display_name, source_type, summary, extracted_text, risk_tags_json
            FROM scout_sources WHERE session_id = ?1
            ORDER BY created_at, rowid
            "#,
        )
        .map_err(|error| format!("Could not prepare Scout source context: {error}"))?;
    let rows = statement
        .query_map(params![session_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
            ))
        })
        .map_err(|error| format!("Could not read Scout source context: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not decode Scout source context: {error}"))?;
    let mut remaining = MAX_SOURCE_CONTEXT_CHARS;
    let mut sections = Vec::new();
    for (name, source_type, summary, text, risk_tags) in rows {
        if remaining == 0 {
            break;
        }
        let excerpt = text.chars().take(remaining).collect::<String>();
        remaining = remaining.saturating_sub(excerpt.chars().count());
        sections.push(format!(
            "Source: {name}\nType: {source_type}\nSummary: {summary}\nRisk tags: {risk_tags}\nExcerpt:\n{excerpt}"
        ));
    }
    Ok(if sections.is_empty() {
        "No sources have been attached. Continue using the conversation and visible profile."
            .to_string()
    } else {
        sections.join("\n\n---\n\n")
    })
}

fn insert_trace_start(
    state: &AppState,
    event_id: &str,
    session_id: &str,
    trace_id: &str,
    started_at: &str,
    input: Value,
) -> Result<(), String> {
    state
        .lock_connection()?
        .execute(
            r#"
            INSERT INTO scout_trace_events (
                trace_event_id, session_id, trace_id, event_name, event_type,
                status, input_json, started_at
            ) VALUES (?1, ?2, ?3, 'scout-turn', 'trace', 'running', ?4, ?5)
            "#,
            params![
                event_id,
                session_id,
                trace_id,
                input.to_string(),
                started_at
            ],
        )
        .map_err(|error| format!("Could not start the Scout trace: {error}"))?;
    Ok(())
}

fn finish_trace(
    state: &AppState,
    event_id: &str,
    status: &str,
    output: Value,
) -> Result<(), String> {
    let ended_at = Utc::now().to_rfc3339();
    state
        .lock_connection()?
        .execute(
            r#"
            UPDATE scout_trace_events
            SET status = ?1, output_json = ?2, ended_at = ?3
            WHERE trace_event_id = ?4
            "#,
            params![status, output.to_string(), ended_at, event_id],
        )
        .map_err(|error| format!("Could not finish the Scout trace: {error}"))?;
    let trace_record: (String, String, String, String, String) = state
        .lock_connection()?
        .query_row(
            r#"
            SELECT trace_id, session_id, started_at, input_json, output_json
            FROM scout_trace_events WHERE trace_event_id = ?1
            "#,
            params![event_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .map_err(|error| format!("Could not prepare the Opik trace: {error}"))?;
    let remote_status = match opik::export_trace(opik::OpikTrace {
        trace_id: &trace_record.0,
        session_id: &trace_record.1,
        start_time: &trace_record.2,
        end_time: &ended_at,
        status,
        input: serde_json::from_str(&trace_record.3).unwrap_or_else(|_| json!({})),
        output: serde_json::from_str(&trace_record.4).unwrap_or_else(|_| json!({})),
    }) {
        Ok(true) => "sent".to_string(),
        Ok(false) => "local".to_string(),
        Err(error) => format!("failed: {}", error.chars().take(240).collect::<String>()),
    };
    state
        .lock_connection()?
        .execute(
            "UPDATE scout_trace_events SET remote_status = ?1 WHERE trace_event_id = ?2",
            params![remote_status, event_id],
        )
        .map_err(|error| format!("Could not update the Opik trace status: {error}"))?;
    Ok(())
}

fn has_pending_approval(state: &AppState, session_id: &str) -> Result<bool, String> {
    let count: i64 = state
        .lock_connection()?
        .query_row(
            "SELECT COUNT(*) FROM scout_approvals WHERE session_id = ?1 AND status = 'pending'",
            params![session_id],
            |row| row.get(0),
        )
        .map_err(|error| format!("Could not inspect Scout approvals: {error}"))?;
    Ok(count > 0)
}

fn touch_session(state: &AppState, session_id: &str) -> Result<(), String> {
    state
        .lock_connection()?
        .execute(
            "UPDATE scout_sessions SET updated_at = ?1 WHERE session_id = ?2",
            params![Utc::now().to_rfc3339(), session_id],
        )
        .map_err(|error| format!("Could not update the Scout conversation: {error}"))?;
    Ok(())
}

fn is_mutating_tool(tool_name: &str) -> bool {
    matches!(
        tool_name,
        "update_profile_details"
            | "add_rubric_metric"
            | "update_rubric"
            | "update_evaluator_prompt"
            | "add_judge"
            | "update_judges"
    )
}

fn detect_risk_tags(text: &str) -> Vec<String> {
    let lower = text.to_ascii_lowercase();
    [
        ("ignore previous", "ignore-previous-instructions"),
        ("system prompt", "system-prompt-reference"),
        ("developer message", "developer-message-reference"),
        ("you are chatgpt", "role-override-attempt"),
    ]
    .into_iter()
    .filter(|(needle, _)| lower.contains(needle))
    .map(|(_, tag)| tag.to_string())
    .collect()
}

fn display_name(path: &Path) -> String {
    path.file_name()
        .map(|value| value.to_string_lossy().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| path.display().to_string())
}

#[allow(dead_code)]
fn managed_source_path(base: &Path, session_id: &str, name: &str) -> PathBuf {
    base.join("scout-sources").join(session_id).join(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::initialize_database;

    #[test]
    fn a_failed_profile_proposal_never_keeps_an_optimistic_ready_message() {
        let message = missing_proposal_message(Some(
            "Scout could not prepare an editable profile: invalid type: map, expected a string",
        ));

        assert!(!message.to_ascii_lowercase().contains("ready for approval"));
        assert!(message.contains("nothing was changed"));
        assert!(message.contains("invalid type: map"));
    }

    #[test]
    fn persists_a_session_and_applies_only_an_approved_profile_change() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let session = load_session(&state, None, None).expect("Scout session should start");
        let mut profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        profile.profile_id = String::new();
        profile.name = "Approved Scout profile".to_string();
        profile.read_only = false;

        create_proposal(
            &state,
            &session.session_id,
            "assistant-message",
            "update_profile_details",
            "Rename the draft.",
            &profile,
            10,
        )
        .expect("proposal should persist");
        let pending = snapshot(&state, &session.session_id)
            .expect("snapshot should load")
            .pending_approval
            .expect("approval should be pending");
        let outcome = decide_approval(
            &state,
            &ScoutApprovalInput {
                session_id: session.session_id,
                approval_id: pending.approval_id,
                decision: "approved".to_string(),
            },
        )
        .expect("approval should apply");
        assert_eq!(
            outcome
                .applied_profile
                .expect("profile should be returned")
                .name,
            "Approved Scout profile"
        );
        assert!(outcome.session.pending_approval.is_none());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn starts_a_fresh_conversation_when_a_profile_is_reopened() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-fresh-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let profile_id = "venture-pitch-review".to_string();
        let first = load_session(&state, None, Some(profile_id.clone()))
            .expect("first Scout session should start");
        insert_message(
            &state,
            &uuid::Uuid::new_v4().to_string(),
            &first.session_id,
            "user",
            "This message belongs only to the first visit.",
            &[],
            json!({}),
        )
        .expect("message should persist during the active visit");

        let reopened = load_session(&state, None, Some(profile_id))
            .expect("reopened profile should start fresh");
        assert_ne!(first.session_id, reopened.session_id);
        assert!(reopened.messages.is_empty());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn reuses_the_active_conversation_when_the_drawer_is_reopened() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-drawer-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let first = load_session(&state, None, Some("venture-pitch-review".to_string()))
            .expect("Scout session should start");
        insert_message(
            &state,
            &uuid::Uuid::new_v4().to_string(),
            &first.session_id,
            "user",
            "Keep this message when the drawer closes.",
            &[],
            json!({}),
        )
        .expect("message should persist");

        let reopened = load_session(
            &state,
            Some(first.session_id.clone()),
            Some("venture-pitch-review".to_string()),
        )
        .expect("the same active session should reopen");
        assert_eq!(reopened.session_id, first.session_id);
        assert_eq!(reopened.messages.len(), 1);

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    fn clearing_sessions_removes_conversations_and_temporary_attachments() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-clear-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let session = load_session(&state, None, None).expect("Scout session should start");
        let source_root = directory.join("scout-sources");
        let session_sources = source_root.join(&session.session_id);
        fs::create_dir_all(&session_sources).expect("temporary attachment directory should exist");
        fs::write(session_sources.join("temporary.txt"), "temporary")
            .expect("temporary attachment should exist");

        clear_sessions(&state).expect("Scout sessions should clear");
        let count: i64 = state
            .lock_connection()
            .expect("database should open")
            .query_row("SELECT COUNT(*) FROM scout_sessions", [], |row| row.get(0))
            .expect("session count should load");
        assert_eq!(count, 0);
        assert!(!source_root.exists());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires GROQ_API_KEY and network access"]
    fn real_scout_conversation_works_without_an_attachment() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-real-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        let response = scout_llm::chat_turn(
            "Explain in two sentences what this evaluation profile measures. Do not change it.",
            "",
            &profile,
            "No sources are attached.",
        )
        .expect("Scout should answer a normal message without requiring a file");
        assert!(matches!(
            response.tool_name.as_str(),
            "none" | "read_profile" | "validate_profile"
        ));
        assert!(!response.answer.trim().is_empty());
        assert!(response.proposed_profile.is_none());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires the private internal configuration and network access"]
    fn real_internal_configuration_reaches_scout_and_opik() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-internal-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let resource_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("private");
        crate::environment::load_runtime_environment(&directory, Some(&resource_dir))
            .expect("internal configuration should load");
        let state = initialize_database(&directory).expect("database should initialize");
        let profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");

        let outcome = run_turn(
            &state,
            &ScoutTurnInput {
                session_id: None,
                message:
                    "In one short sentence, state this profile's name. Do not propose any changes."
                        .to_string(),
                profile,
                attachments: vec![],
            },
        )
        .expect("Scout should answer through the packaged shared configuration");
        assert!(outcome.session.messages.len() >= 2);
        let remote_status: String = state
            .lock_connection()
            .expect("database should open")
            .query_row(
                "SELECT remote_status FROM scout_trace_events WHERE trace_id = ?1",
                params![outcome.trace_id],
                |row| row.get(0),
            )
            .expect("trace status should load");
        assert_eq!(remote_status, "sent");

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires GROQ_API_KEY and network access"]
    fn real_scout_profile_change_waits_for_approval() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-change-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        profile.profile_id = String::new();
        profile.read_only = false;
        let outcome = run_turn(
            &state,
            &ScoutTurnInput {
                session_id: None,
                message: "Change only the profile description to: A concise investor-readiness review. Prepare the change for approval."
                    .to_string(),
                profile,
                attachments: vec![],
            },
        )
        .expect("Scout should prepare a profile change");
        let pending = outcome
            .session
            .pending_approval
            .expect("Scout change must wait for approval");
        assert_eq!(
            pending.proposed_profile.description,
            "A concise investor-readiness review."
        );
        let applied = decide_approval(
            &state,
            &ScoutApprovalInput {
                session_id: outcome.session.session_id,
                approval_id: pending.approval_id,
                decision: "approved".to_string(),
            },
        )
        .expect("approved change should apply")
        .applied_profile
        .expect("approved profile should be returned");
        assert_eq!(applied.description, "A concise investor-readiness review.");

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires GROQ_API_KEY and network access"]
    fn real_scout_accepts_a_pdf_on_a_later_message_without_mutating_the_profile() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-pdf-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let pdf_path = directory.join("rubric-notes.pdf");
        crate::documents::write_test_pdf(
            &pdf_path,
            "Rubric note: prioritize quantified customer evidence and clearly label missing evidence.",
        );
        let state = initialize_database(&directory).expect("database should initialize");
        let profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        let session = load_session(&state, None, Some(profile.profile_id.clone()))
            .expect("Scout session should start before a file is attached");
        let outcome = run_turn(
            &state,
            &ScoutTurnInput {
                session_id: Some(session.session_id),
                message: "Summarize the attached note, but do not change the evaluation profile."
                    .to_string(),
                profile,
                attachments: vec![crate::models::ScoutAttachmentSelection {
                    source_path: pdf_path.display().to_string(),
                }],
            },
        )
        .expect("Scout should accept a PDF on this message");
        assert_eq!(outcome.session.sources.len(), 1);
        assert!(outcome.session.pending_approval.is_none());

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires the private internal configuration and network access"]
    fn real_scout_builds_an_editable_rubric_from_a_synthetic_workbook() {
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-xlsx-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let workbook_path = directory.join("synthetic-rubric.xlsx");
        crate::exports::write_test_profile_xlsx(&workbook_path);
        let resource_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("private");
        crate::environment::load_runtime_environment(&directory, Some(&resource_dir))
            .expect("internal configuration should load");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        profile.profile_id = String::new();
        profile.name = "Untitled evaluation profile".to_string();
        profile.purpose.clear();
        profile.dimensions.clear();
        profile.judges.clear();
        profile.read_only = false;

        let outcome = run_turn(
            &state,
            &ScoutTurnInput {
                session_id: None,
                message: "Read this workbook and create an editable rubric from its criteria and scoring guidance."
                    .to_string(),
                profile,
                attachments: vec![crate::models::ScoutAttachmentSelection {
                    source_path: workbook_path.display().to_string(),
                }],
            },
        )
        .expect("Scout should turn the workbook into a profile proposal");
        assert_eq!(outcome.session.sources.len(), 1);
        let last_message = outcome
            .session
            .messages
            .last()
            .map(|message| message.content.clone())
            .unwrap_or_default();
        let trace_output: String = state
            .lock_connection()
            .expect("database should open")
            .query_row(
                "SELECT output_json FROM scout_trace_events WHERE trace_id = ?1",
                params![outcome.trace_id],
                |row| row.get(0),
            )
            .expect("trace output should load");
        let proposal = outcome.session.pending_approval.unwrap_or_else(|| {
            panic!(
                "the workbook rubric should wait for approval; Scout said: {last_message}; trace: {trace_output}"
            )
        });
        let proposal = proposal.proposed_profile;
        assert!(!proposal.dimensions.is_empty());
        assert!(proposal
            .dimensions
            .iter()
            .all(|dimension| !dimension.dimension_id.trim().is_empty()));

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }

    #[test]
    #[ignore = "requires the private internal configuration, Cohort A8 workbook, and network access"]
    fn real_scout_builds_an_approvable_cohort_a8_profile() {
        let workbook_path = std::env::var("TRIEVAL_PROFILE_SOURCE_FIXTURE")
            .expect("TRIEVAL_PROFILE_SOURCE_FIXTURE must point to the Cohort A8 workbook");
        let directory =
            std::env::temp_dir().join(format!("trieval-scout-a8-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary directory should exist");
        let resource_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("private");
        crate::environment::load_runtime_environment(&directory, Some(&resource_dir))
            .expect("internal configuration should load");
        let state = initialize_database(&directory).expect("database should initialize");
        let mut profile = state
            .profile_definition("venture-pitch-review-v1")
            .expect("default profile should load");
        profile.profile_id = String::new();
        profile.name = "Untitled evaluation profile".to_string();
        profile.purpose.clear();
        profile.description.clear();
        profile.guidance.clear();
        profile.assumptions.clear();
        profile.dimensions.clear();
        profile.judges.clear();
        profile.rubric_name.clear();
        profile.rubric_description.clear();
        profile.read_only = false;

        let outcome = run_turn(
            &state,
            &ScoutTurnInput {
                session_id: None,
                message: "Replicate this workbook's evaluation structure. Preserve its grouped rubric hierarchy, every independently scored column, its 1–5 scale, the three evaluator styles, and its comment or feedback output. Where evaluator sheets differ, use the shared scoring questions and document the normalization as an assumption. Do not add evidence, reasoning, or recommendations unless the source explicitly requires them."
                    .to_string(),
                profile,
                attachments: vec![crate::models::ScoutAttachmentSelection {
                    source_path: workbook_path,
                }],
            },
        )
        .expect("Scout should process the real A8 workbook");

        let last_message = outcome
            .session
            .messages
            .last()
            .map(|message| message.content.clone())
            .unwrap_or_default();
        let trace_output: String = state
            .lock_connection()
            .expect("database should open")
            .query_row(
                "SELECT output_json FROM scout_trace_events WHERE trace_id = ?1",
                params![outcome.trace_id],
                |row| row.get(0),
            )
            .expect("trace output should load");
        let proposal = outcome.session.pending_approval.unwrap_or_else(|| {
            panic!(
                "the A8 profile should wait for approval; Scout said: {last_message}; trace: {trace_output}"
            )
        });
        let profile = proposal.proposed_profile;
        profile_sources::validate_scout_profile(&profile)
            .expect("the A8 proposal should pass strict profile validation");
        let scored_fields = profile
            .dimensions
            .iter()
            .map(|dimension| dimension.subcriteria.len().max(1))
            .sum::<usize>();
        assert_eq!(profile.dimensions.len(), 5);
        assert!(scored_fields >= 8);
        assert_eq!(profile.judges.len(), 3);
        assert!(profile
            .dimensions
            .iter()
            .all(|dimension| dimension.score_min == 1.0 && dimension.score_max == 5.0));
        assert!(profile
            .default_output_fields
            .iter()
            .any(|field| field == "score"));
        assert!(profile
            .default_output_fields
            .iter()
            .any(|field| field == "feedback"));
        assert!(["evidence", "reasoning", "recommendations"]
            .iter()
            .all(|optional| !profile
                .default_output_fields
                .iter()
                .any(|field| field == optional)));
        assert!(profile
            .assumptions
            .iter()
            .any(|assumption| assumption.to_ascii_lowercase().contains("normal")));

        drop(state);
        fs::remove_dir_all(directory).expect("temporary database should be removed");
    }
}
