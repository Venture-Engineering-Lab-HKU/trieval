export const REPORT_DISPLAY_STORAGE_KEY = 'trieval-report-output-fields-v1'

export const REPORT_OUTPUT_OPTIONS = [
  { value: 'reasoning', label: 'Reasoning' },
  { value: 'evidence', label: 'Evidence' },
  { value: 'recommendations', label: 'Recommendations' },
  { value: 'risks', label: 'Risks' },
] as const

export type ReportOutputField = (typeof REPORT_OUTPUT_OPTIONS)[number]['value']

export const DEFAULT_REPORT_OUTPUT_FIELDS: ReportOutputField[] = REPORT_OUTPUT_OPTIONS.map(({ value }) => value)

const REPORT_OUTPUT_FIELD_SET = new Set<string>(DEFAULT_REPORT_OUTPUT_FIELDS)

export function isReportOutputField(value: unknown): value is ReportOutputField {
  return typeof value === 'string' && REPORT_OUTPUT_FIELD_SET.has(value)
}

export function normalizeReportOutputFields(value: unknown): ReportOutputField[] {
  if (!Array.isArray(value)) return [...DEFAULT_REPORT_OUTPUT_FIELDS]
  return [...new Set(value.filter(isReportOutputField))]
}
