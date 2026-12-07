import { buildReportPdfModel, reportPdfFileName, type ReportPdfInput } from './report-pdf-model'

// Built in the browser from the report already on screen: no extra read, upload or
// provider call. The renderer is fetched only when someone asks for a PDF.
export async function downloadReportPdf(input: ReportPdfInput) {
  const { renderEvaluationReportPdf } = await import('@/components/evaluation/evaluation-report-pdf')
  const blob = await renderEvaluationReportPdf(buildReportPdfModel(input))
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = reportPdfFileName(input.title, input.versionName)
  anchor.click()
  // Some browsers read a large blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
