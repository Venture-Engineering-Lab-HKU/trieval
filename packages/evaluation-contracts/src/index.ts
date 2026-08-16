/**
 * Portable evaluation contracts shared by the desktop and hosted products.
 *
 * The hosted application may persist these fields across Supabase records,
 * but it exposes the same self-contained shape that the desktop app uses when
 * it creates an experiment snapshot.
 */

export type ExperimentProtocol = "standard" | "blind-a5-a8";
export type EvaluationMode = "efficient" | "detailed";
export type ExecutionEngine =
  | "Codex"
  | "OpenAI"
  | "DeepSeek"
  | "Groq"
  | "Gemini"
  | "Claude"
  | "Antigravity";
export type OutputField = string;

export type DocumentRepresentation =
  | "text_linear"
  | "page_images"
  | "hybrid_text_plus_images"
  | "ocr_text_plus_images";

/**
 * A historical representation that can still occur in saved desktop/web
 * records. It is intentionally not part of DocumentRepresentation because it
 * cannot be selected for a new run.
 */
export type LegacyDocumentRepresentation = "provider_native_pdf";

export const CONTROLLED_DOCUMENT_REPRESENTATIONS = [
  "text_linear",
  "page_images",
  "hybrid_text_plus_images",
  "ocr_text_plus_images",
] as const satisfies readonly DocumentRepresentation[];

export function isControlledDocumentRepresentation(
  value: unknown,
): value is DocumentRepresentation {
  return typeof value === "string" &&
    (CONTROLLED_DOCUMENT_REPRESENTATIONS as readonly string[]).includes(value);
}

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

export type StandardEvaluationRun = {
  protocol_kind: "standard";
  profile_version_id: string;
  execution_engine: ExecutionEngine;
  selected_dimension_ids: string[];
  selected_judge_ids: string[];
  reviewer_count?: number;
  repetitions: number;
  evaluation_mode: EvaluationMode;
  requested_output_fields: OutputField[];
  custom_output_instruction: string | null;
  concurrency: number;
  document_representation: DocumentRepresentation;
};
