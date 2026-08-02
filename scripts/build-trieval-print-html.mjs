import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDirectory, '..')
const reportDirectory = path.join(projectRoot, 'reports', 'trieval-experiment', 'report')
const inputPath = path.join(reportDirectory, 'trieval-gemini-sensitivity-report.html')
const outputPath = path.join(reportDirectory, 'trieval-gemini-sensitivity-report-print.html')

const printStyles = `
<style id="trieval-print-cleanup">
@media print {
  .portable-surface-label,
  .portable-page-meta,
  .portable-description,
  .portable-inline-source,
  .portable-source-tooltip-content,
  .portable-sources {
    display: none !important;
  }

  .portable-page-header {
    grid-template-columns: 1fr !important;
  }

  .portable-page-heading h1 {
    margin-bottom: 0 !important;
  }

  .portable-block[data-artifact-block-id="pdf_finding"] {
    break-before: page;
    page-break-before: always;
  }
}
</style>
`

async function main() {
  const html = await fs.readFile(inputPath, 'utf8')
  if (!html.includes('</head>')) {
    throw new Error(`Cannot prepare print report because ${inputPath} has no closing head tag.`)
  }

  const cleaned = html.replace(/<style id="trieval-print-cleanup">[\s\S]*?<\/style>\s*/u, '')
  const printable = cleaned.replace('</head>', `${printStyles}</head>`)
  await fs.writeFile(outputPath, printable)
  console.log(`Print-ready report: ${outputPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
