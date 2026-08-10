import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  CodexLoginStart,
  CreateExperimentInput,
  CreateExperimentOutcome,
  DashboardSnapshot,
  DocumentInspection,
  DraftProfileInput,
  EvaluationProfile,
  ExperimentDetail,
  ExperimentStatus,
  ExportFormat,
  ExportOutcome,
  LocalDocumentSource,
  ProfileDraftOutcome,
  ProfileSourceInspection,
  SaveEvaluationProfileInput,
  SaveProfileInput,
  SaveProfileOutcome,
  ScoutApprovalOutcome,
  ScoutAttachmentSelection,
  ScoutSessionSnapshot,
  ScoutTurnInput,
  ScoutTurnOutcome,
} from "../domain/dashboard";

export function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

function requireNative(): never {
  throw new Error("Real PDF evaluation is available in the installed TriEval desktop app.");
}

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) {
    return {
      schemaVersion: 0,
      dataSource: "native-app-required",
      databasePath: "",
      runner: {
        name: "Native app required",
        platform: navigator.platform,
        connectionStatus: "unavailable",
        lastSeenAt: new Date().toISOString(),
        remoteTransport: "not-configured",
      },
      experiments: [],
      profiles: [],
      connections: [],
    };
  }
  return invoke<DashboardSnapshot>("get_dashboard_snapshot");
}

export async function getProfileDefinition(
  profileVersionId: string,
): Promise<EvaluationProfile> {
  if (!isTauriRuntime()) requireNative();
  return invoke<EvaluationProfile>("get_profile_definition", { profileVersionId });
}

export async function createAndStartExperiment(
  input: CreateExperimentInput,
): Promise<CreateExperimentOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<CreateExperimentOutcome>("create_and_start_experiment", { input });
}

export async function pickLocalDocuments(
  sourceType: LocalDocumentSource,
): Promise<DocumentInspection | null> {
  if (!isTauriRuntime()) requireNative();
  const selected = await open(
    sourceType === "folder"
      ? {
          title: "Choose a folder containing PDFs",
          directory: true,
          multiple: false,
          recursive: true,
          fileAccessMode: "scoped",
        }
      : {
          title: "Choose PDF files",
          directory: false,
          multiple: true,
          fileAccessMode: "scoped",
          filters: [{ name: "PDF documents", extensions: ["pdf"] }],
        },
  );
  if (selected === null) return null;
  const paths = Array.isArray(selected) ? selected : [selected];
  return invoke<DocumentInspection>("inspect_local_documents", { paths, sourceType });
}

export async function importPublicGoogleDriveFolder(
  folderLink: string,
): Promise<DocumentInspection> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DocumentInspection>("inspect_public_google_drive_folder", { folderLink });
}

export async function pickProfileSources(): Promise<ProfileSourceInspection | null> {
  if (!isTauriRuntime()) requireNative();
  const selected = await open({
    title: "Choose rubric and judge source files",
    directory: false,
    multiple: true,
    fileAccessMode: "scoped",
    filters: [
      {
        name: "Profile sources",
        extensions: ["pdf", "xlsx", "xls", "xlsb", "xlsm", "ods"],
      },
    ],
  });
  if (selected === null) return null;
  const paths = Array.isArray(selected) ? selected : [selected];
  return invoke<ProfileSourceInspection>("inspect_profile_sources", { paths });
}

export async function draftProfileFromSources(
  input: DraftProfileInput,
): Promise<ProfileDraftOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<ProfileDraftOutcome>("draft_profile_from_sources", { input });
}

export async function saveProfileDraft(input: SaveProfileInput): Promise<SaveProfileOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<SaveProfileOutcome>("save_profile_draft", { input });
}

export async function saveEvaluationProfile(
  input: SaveEvaluationProfileInput,
): Promise<SaveProfileOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<SaveProfileOutcome>("save_evaluation_profile", { input });
}

export async function pickScoutAttachments(): Promise<ScoutAttachmentSelection[] | null> {
  if (!isTauriRuntime()) requireNative();
  const selected = await open({
    title: "Attach sources to this Scout message",
    directory: false,
    multiple: true,
    fileAccessMode: "scoped",
    filters: [
      {
        name: "PDFs and spreadsheets",
        extensions: ["pdf", "xlsx", "xls", "xlsb", "xlsm", "ods"],
      },
    ],
  });
  if (selected === null) return null;
  const paths = Array.isArray(selected) ? selected : [selected];
  return paths.map((sourcePath) => ({ sourcePath }));
}

export async function getScoutSession(
  sessionId: string | null,
  profileId: string | null,
): Promise<ScoutSessionSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<ScoutSessionSnapshot>("get_scout_session", { sessionId, profileId });
}

export async function clearScoutSessions(): Promise<void> {
  if (!isTauriRuntime()) requireNative();
  return invoke<void>("clear_scout_sessions");
}

export async function sendScoutMessage(input: ScoutTurnInput): Promise<ScoutTurnOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<ScoutTurnOutcome>("send_scout_message", { input });
}

export async function decideScoutApproval(
  sessionId: string,
  approvalId: string,
  decision: "approved" | "rejected",
): Promise<ScoutApprovalOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<ScoutApprovalOutcome>("decide_scout_approval", {
    input: { sessionId, approvalId, decision },
  });
}

export async function setExperimentStatus(
  experimentId: string,
  status: Extract<ExperimentStatus, "running" | "paused" | "cancelled">,
): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("set_experiment_status", { experimentId, status });
}

export async function retryFailedTasks(
  experimentId: string,
): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("retry_failed_tasks", { experimentId });
}

export async function getExperimentDetail(
  experimentId: string,
): Promise<ExperimentDetail> {
  if (!isTauriRuntime()) requireNative();
  return invoke<ExperimentDetail>("get_experiment_detail", { experimentId });
}

export async function refreshCodexConnection(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("refresh_codex_connection");
}

export async function beginCodexLogin(): Promise<CodexLoginStart> {
  if (!isTauriRuntime()) requireNative();
  return invoke<CodexLoginStart>("begin_codex_login");
}

export async function refreshClaudeConnection(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("refresh_claude_connection");
}

export async function beginClaudeLogin(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("begin_claude_login");
}

export async function refreshAntigravityConnection(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("refresh_antigravity_connection");
}

export async function beginAntigravityLogin(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("begin_antigravity_login");
}

export async function setConnectionModel(
  provider: "Codex" | "Claude" | "Antigravity",
  model: string | null,
): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) requireNative();
  return invoke<DashboardSnapshot>("set_connection_model", { provider, model });
}

export async function exportExperiment(
  experimentId: string,
  format: ExportFormat,
): Promise<ExportOutcome> {
  if (!isTauriRuntime()) requireNative();
  return invoke<ExportOutcome>("export_experiment", { experimentId, format });
}
