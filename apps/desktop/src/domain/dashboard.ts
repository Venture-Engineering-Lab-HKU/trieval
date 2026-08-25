export type ExperimentStatus =
  | "draft"
  | "queued"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export type LocalDocumentSource = "local-files" | "folder" | "drive";
export type EvaluationMode = "efficient" | "detailed";
export type ExperimentProtocol = "standard" | "blind-a5-a8" | "team-composition";
export type ExportFormat = "xlsx" | "csv" | "json" | "pdf";
export type OutputField = string;

export type DocumentCandidate = {
  sourcePath: string;
  sourceType: LocalDocumentSource;
  displayName: string;
  fileSize: number;
  pageCount: number;
  contentHash: string;
  validationStatus: "ready" | "duplicate";
  warning: string | null;
};

export type DocumentSelection = Pick<DocumentCandidate, "sourcePath" | "sourceType">;

export type DocumentIssue = {
  sourcePath: string;
  displayName: string;
  code: string;
  message: string;
};

export type DocumentInspection = {
  documents: DocumentCandidate[];
  issues: DocumentIssue[];
  discoveredCount: number;
  readyCount: number;
  duplicateCount: number;
  rejectedCount: number;
};

export type ProfileSubcriterion = {
  subcriterion_id: string;
  name: string;
  description: string;
  weight: number;
};

export type ProfileScoreAnchor = {
  score: number;
  label: string;
  description: string;
};

export type ProfileCalibrationExample = {
  label: string;
  example: string;
  expected_score: number;
  reasoning: string;
};

export type ProfileDimension = {
  dimension_id: string;
  name: string;
  description: string;
  weight: number;
  score_min: number;
  score_max: number;
  score_step: number;
  subcriteria: ProfileSubcriterion[];
  evidence_requirements: string[];
  score_anchors: ProfileScoreAnchor[];
  order: number;
  calibration_examples: ProfileCalibrationExample[];
};

export type ProfileJudge = {
  judge_id: string;
  name: string;
  role: string;
  expertise: string;
  personality: string;
  strictness: number;
  risk_tolerance: number;
  title: string;
  firm: string;
  years_experience: string;
  investment_strategy: string;
  industry_focus: string;
  experience_level: number;
  prompt_override: string;
  role_label: string;
  authoring_mode: "form" | "prompt" | string;
};

export type EvaluationProfile = {
  profile_id: string;
  name: string;
  purpose: string;
  version: number;
  read_only: boolean;
  dimensions: ProfileDimension[];
  judges: ProfileJudge[];
  evaluator_instructions: string;
  default_output_fields: OutputField[];
  description: string;
  guidance: string;
  assumptions: string[];
  preferred_model: string | null;
  preferred_reasoning_effort: string | null;
  source_pack_id: string | null;
  rubric_name: string;
  rubric_description: string;
  rejection_reasons: string[];
  prompt_name: string;
  prompt_description: string;
  prompt_template: string;
  visual_prompt_template: string;
  guidance_prompt: string;
};

export type ProfileSourceSelection = {
  sourcePath: string;
};

export type ProfileSourceCandidate = {
  sourcePath: string;
  displayName: string;
  sourceType: string;
  fileSize: number;
  contentHash: string;
  extractionStatus: "readable" | "partially-readable" | "ocr-required" | "empty";
  summary: string;
  sheetNames: string[];
  warning: string | null;
};

export type ProfileSourceIssue = {
  sourcePath: string;
  displayName: string;
  code: string;
  message: string;
};

export type ProfileSourceInspection = {
  sources: ProfileSourceCandidate[];
  issues: ProfileSourceIssue[];
};

export type DraftProfileInput = {
  name: string;
  goal: string;
  sources: ProfileSourceSelection[];
};

export type ProfileDraftOutcome = {
  draftId: string;
  sourcePackId: string;
  profile: EvaluationProfile;
  sources: ProfileSourceCandidate[];
  validationMessages: string[];
};

export type SaveProfileInput = {
  draftId: string;
  sourcePackId: string;
  profile: EvaluationProfile;
};

export type SaveProfileOutcome = {
  profileVersionId: string;
  snapshot: DashboardSnapshot;
};

export type SaveEvaluationProfileInput = {
  profile: EvaluationProfile;
};

export type ScoutAttachmentSelection = {
  sourcePath: string;
};

export type ScoutMessage = {
  messageId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  attachments: string[];
  createdAt: string;
};

export type ScoutSourceSummary = {
  sourceId: string;
  displayName: string;
  sourceType: string;
  extractionStatus: string;
  summary: string;
  createdAt: string;
};

export type ScoutApprovalRequest = {
  approvalId: string;
  toolName: string;
  title: string;
  summary: string;
  proposedProfile: EvaluationProfile;
};

export type ScoutSessionSnapshot = {
  sessionId: string;
  profileId: string | null;
  messages: ScoutMessage[];
  sources: ScoutSourceSummary[];
  pendingApproval: ScoutApprovalRequest | null;
};

export type ScoutTurnInput = {
  sessionId: string | null;
  message: string;
  profile: EvaluationProfile;
  attachments: ScoutAttachmentSelection[];
};

export type ScoutTurnOutcome = {
  session: ScoutSessionSnapshot;
  traceId: string;
};

export type ScoutApprovalOutcome = {
  session: ScoutSessionSnapshot;
  appliedProfile: EvaluationProfile | null;
};

export type CreateExperimentInput = {
  name: string;
  profileVersionId: string;
  executionEngine: "Codex" | "Claude";
  sourceType: LocalDocumentSource;
  outputFormats: ExportFormat[];
  documents: DocumentSelection[];
  selectedDimensionIds: string[];
  selectedJudgeIds: string[];
  repetitions: number;
  evaluationMode: EvaluationMode;
  requestedOutputFields: OutputField[];
  customOutputInstruction: string | null;
  concurrency: number;
  protocolKind: ExperimentProtocol;
};

export type ExperimentSummary = {
  experimentId: string;
  name: string;
  profileName: string;
  status: ExperimentStatus;
  executionEngine: string | null;
  engineModel: string | null;
  evaluationMode: EvaluationMode;
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  waitingTasks: number;
  runningTasks: number;
  documentCount: number;
  progressPercent: number;
  errorMessage: string | null;
  startedAt: string | null;
  updatedAt: string;
};

export type ProfileSummary = {
  profileId: string;
  profileVersionId: string;
  name: string;
  purpose: string;
  version: number;
  dimensionCount: number;
  judgeCount: number;
  isSystem: boolean;
};

export type ConnectionSummary = {
  connectionId: string;
  provider: string;
  status: string;
  authenticationCategory: string | null;
  accountLabel: string | null;
  lastCheckedAt: string | null;
  model: string | null;
  resolvedModel: string | null;
  availableModels: string[];
};

export type RunnerSummary = {
  name: string;
  platform: string;
  connectionStatus: string;
  lastSeenAt: string;
  remoteTransport: string;
};

export type DashboardSnapshot = {
  schemaVersion: number;
  dataSource: string;
  databasePath: string;
  runner: RunnerSummary;
  experiments: ExperimentSummary[];
  profiles: ProfileSummary[];
  connections: ConnectionSummary[];
};

export type CreateExperimentOutcome = {
  experimentId: string;
  snapshot: DashboardSnapshot;
};

export type ExperimentDocumentDetail = {
  documentId: string;
  displayName: string;
  pageCount: number | null;
  fileSize: number | null;
  validationStatus: string;
  pairId: string | null;
  blindSlot: "X" | "Y" | null;
};

export type EvaluationTaskDetail = {
  taskId: string;
  documentId: string;
  documentName: string;
  judgeId: string;
  judgeName: string;
  dimensionIds: string[];
  repetition: number;
  status: string;
  attemptCount: number;
  progressMessage: string | null;
  errorMessage: string | null;
  result: {
    document_id: string;
    document_name?: string;
    judge_id?: string;
    repetition?: number;
    dimension_results?: Array<{
      dimension_id: string;
      score: number;
      subcriterion_results?: Array<{
        subcriterion_id: string;
        score: number;
      }>;
      evidence?: string;
      reasoning?: string;
      recommendations?: string;
      [field: string]: unknown;
    }>;
    overall_score?: number;
    pair_id?: string;
    guessed_a8_deck_slot?: "X" | "Y";
    guessed_a5_deck_slot?: "X" | "Y";
    confidence_1to5?: number;
    confidence_label?: string;
    rationale?: string;
    evidence_x?: string;
    evidence_y?: string;
    audit_protocol_version?: string;
    source_pages_reviewed?: number;
    all_pages_reviewed?: boolean;
    team_page_status?: "present" | "absent" | "uncertain";
    team_page_numbers?: number[];
    advisor_page_status?: "present" | "absent" | "uncertain";
    advisor_page_numbers?: number[];
    total_team_member_count?: number | null;
    founding_team_count?: number | null;
    c_suite_count?: number | null;
    advisor_count?: number | null;
    female_presenting_team_member_count?: number | null;
    team_members?: TeamAuditPerson[];
    advisors?: TeamAuditPerson[];
    confidence?: "high" | "medium" | "low";
    requires_human_review?: boolean;
    review_reasons?: string[];
    notes?: string;
    verification?: {
      agreement: "independent-exact-match" | "adjudicated-disagreement";
      independentPasses: number;
      adjudicationPasses: number;
      coreFieldsMatchedBeforeAdjudication: boolean;
    };
    [field: string]: unknown;
  } | null;
  engineMetadata: Record<string, unknown> | null;
  taskKind: "rubric" | "classification";
  phase: 1 | 2;
  pairId: string | null;
  blindSlot: "X" | "Y" | null;
};

export type TeamAuditPerson = {
  name_as_printed: string;
  title_as_printed: string;
  category: "founder" | "co-founder" | "executive" | "team-member" | "advisor" | "unclear";
  founding_team_member: boolean;
  membership_basis: string;
  c_suite_title: string | null;
  female_presentation: "yes" | "no" | "unclear";
  female_presentation_basis: string;
  page_number: number;
  evidence: string;
  classification_reason: string;
};

export type ExportSummary = {
  exportId: string;
  format: ExportFormat;
  filePath: string;
  createdAt: string;
};

export type ExperimentDetail = {
  experiment: ExperimentSummary;
  profile: EvaluationProfile;
  selectedDimensionIds: string[];
  selectedJudgeIds: string[];
  repetitions: number;
  requestedOutputFields: OutputField[];
  plannedExports: ExportFormat[];
  concurrency: number;
  documentRepresentation: string;
  protocolKind: ExperimentProtocol;
  documents: ExperimentDocumentDetail[];
  tasks: EvaluationTaskDetail[];
  exports: ExportSummary[];
};

export type CodexLoginStart = {
  authUrl: string;
  loginId: string;
};

export type ExportOutcome = {
  format: ExportFormat;
  filePath: string;
};

export type ViewId =
  | "overview"
  | "new-experiment"
  | "experiments"
  | "profiles"
  | "connections";
