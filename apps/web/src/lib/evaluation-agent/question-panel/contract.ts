// The saved-report contract of the Jev question panel ('jev-questions' in
// scoring-config.ts). Kept free of imports so report readers can use it.

/** Starts with 'judge-owned-pitch-report-' so report pages treat these as judge-owned reports. */
export const QUESTION_PANEL_REPORT_VERSION = 'judge-owned-pitch-report-jev-questions-v1'
export const QUESTION_PANEL_PIPELINE = 'jev_question_panel'
/** The rubric parts every judge of the panel is scored on, fixed by the method rather than the saved rubric. */
export const QUESTION_PANEL_PART_IDS: readonly string[] = ['novelty', 'market', 'solution', 'team']
