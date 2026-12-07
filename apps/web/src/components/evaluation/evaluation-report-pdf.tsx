import type { ReactNode } from 'react'
import { Document, Font, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer'
import { sentenceCase } from '@/lib/evaluation/reports/results-view'
import type { ReportPdfFindings, ReportPdfModel } from '@/lib/evaluation/reports/report-pdf-model'

// Loaded on demand by report-pdf-download.ts. Import it statically nowhere else:
// the PDF renderer must stay out of the report pages' initial JavaScript.
const LATIN = 'TriEval Inter'
const CHINESE = 'TriEval Noto Sans SC'
const CHINESE_TEXT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}　-〿＀-￯]/u
const MATRIX_COLUMNS = 6

// PDF equivalents of the light tokens in globals.css, which CSS variables cannot reach.
const color = { text: '#0e0f0c', muted: '#5c6059', border: '#dfe1dc', surface: '#f5f7f2', accent: '#9fe870', success: '#163300', danger: '#8a1f1f' }

const styles = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 56, paddingHorizontal: 44, fontSize: 9.5, color: color.text },
  accent: { width: 36, height: 4, backgroundColor: color.accent, marginBottom: 12 },
  title: { fontSize: 21, fontWeight: 700, lineHeight: 1.2 },
  meta: { marginTop: 6, fontSize: 9.5, lineHeight: 1.45, color: color.muted },
  // Set here, not on the page: react-pdf drops fixed footers when the page has a line
  // height, and resolves line height against the font size set on the same element.
  block: { flexShrink: 0, fontSize: 9.5, lineHeight: 1.45 },
  section: { marginTop: 22 },
  h2: { fontSize: 14, fontWeight: 700, lineHeight: 1.3 },
  h3: { fontSize: 11, fontWeight: 700, lineHeight: 1.35 },
  label: { fontSize: 8.5, fontWeight: 700, marginTop: 9, marginBottom: 2 },
  bold: { fontWeight: 700 },
  muted: { color: color.muted },
  note: { marginTop: 3, color: color.muted },
  row: { flexDirection: 'row', borderBottomWidth: 0.75, borderBottomColor: color.border, paddingVertical: 5 },
  headRow: { backgroundColor: color.surface, fontSize: 8, fontWeight: 700 },
  score: { width: 44, textAlign: 'right', fontWeight: 700 },
  heading: { marginTop: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: color.text, paddingTop: 8 },
  bullet: { flexDirection: 'row', marginTop: 2 },
  footer: { position: 'absolute', bottom: 26, left: 44, right: 44, flexDirection: 'row', justifyContent: 'space-between', fontSize: 8, color: color.muted },
})

let registeredBase: string | null = null
function registerFonts(base: string) {
  if (registeredBase === base) return
  Font.register({ family: LATIN, fonts: [
    { src: `${base}/Inter-Regular.ttf`, fontWeight: 400 },
    { src: `${base}/Inter-Bold.ttf`, fontWeight: 700 },
  ] })
  Font.register({ family: CHINESE, src: `${base}/NotoSansSC-Regular.ttf` })
  // Chinese wraps between characters; only oversized tokens such as URLs are split.
  Font.registerHyphenationCallback((word, fallback) => {
    if (CHINESE_TEXT.test(word)) return fallback ? fallback(word) : [...word]
    return word.length > 30 ? (word.match(/.{1,12}/gu) || [word]).map((string) => ({ string, hyphen: null })) : [word]
  })
  registeredBase = base
}

// The page is one flat list of small blocks, each placed whole. Do not nest sections in
// container views: react-pdf then overlaps or drops rows at some page breaks. Only long
// text may split, because unbreakable content taller than a page is cut off.
type Block = { node: ReactNode; splits?: boolean }
const isLong = (...texts: Array<string | null>) => texts.join('').length > 800

/** Puts a heading in the same block as whatever follows it, so it is never stranded. */
function withHeading(heading: ReactNode, blocks: Block[]): Block[] {
  const [first, ...rest] = blocks
  return first ? [{ node: <>{heading}{first.node}</>, splits: first.splits }, ...rest] : [{ node: heading }]
}

const label = (title: string, tone = color.text) => <Text style={[styles.label, { color: tone }]}>{title}</Text>

function bullets(title: string, items: string[], tone?: string): Block[] {
  if (!items.length) return []
  return withHeading(label(title, tone), items.map((item) => ({
    node: <View style={styles.bullet}><Text style={{ width: 11 }}>•</Text><Text style={{ flex: 1 }}>{item}</Text></View>,
    splits: isLong(item),
  })))
}

function paragraph(title: string, text: string | null, tone?: string): Block[] {
  return text ? withHeading(label(title, tone), [{ node: <Text>{text}</Text>, splits: isLong(text) }]) : []
}

function scoredRow(name: string, detail: string | null, text: string | null, score: string): Block {
  return {
    node: <View style={styles.row}>
      <View style={{ width: 128, paddingRight: 8 }}>
        <Text style={styles.bold}>{name}</Text>
        {detail ? <Text style={[styles.muted, { fontSize: 8 }]}>{detail}</Text> : null}
      </View>
      <Text style={{ flex: 1 }}>{text || ''}</Text>
      <Text style={styles.score}>{score}</Text>
    </View>,
    splits: isLong(text),
  }
}

function findingBlocks(value: ReportPdfFindings): Block[] {
  return [
    ...paragraph('What the material shows', value.grounding),
    ...bullets('Strengths', value.strengths, color.success),
    ...bullets('Concerns', value.concerns, color.danger),
    ...bullets('Recommendations', value.actions),
    ...(value.criteria.length ? withHeading(label('Sub-scores and reasoning'), value.criteria.map((item) => scoredRow(item.name, null, item.reasoning, item.score))) : []),
    ...(value.references.length ? [{ node: <Text style={[styles.muted, { marginTop: 6 }]}>Evidence: {value.references.join(', ')}</Text> }] : []),
  ]
}

function sectionHeading(title: string, note: string) {
  return <View style={styles.section}><Text style={styles.h2}>{title}</Text><Text style={styles.note}>{note}</Text></View>
}

function matrixBlocks({ categories, rows }: ReportPdfModel['matrix']): Block[] {
  if (!rows.length) return []
  const starts = Array.from({ length: Math.ceil(categories.length / MATRIX_COLUMNS) }, (_, index) => index * MATRIX_COLUMNS)
  const cells = (values: string[], start: number) => values.slice(start, start + MATRIX_COLUMNS)
    .map((value, index) => <Text key={index} style={{ flex: 1, textAlign: 'center', paddingHorizontal: 2 }}>{value}</Text>)
  return withHeading(
    sectionHeading('Scores', 'Out of 10. Each judge scores separately, so there is no combined score. A dash means the category could not be scored.'),
    starts.flatMap((start) => withHeading(
      <View style={[styles.row, styles.headRow, { marginTop: 10 }]}><Text style={{ width: 120, paddingLeft: 6 }}>Judge</Text>{cells(categories, start)}</View>,
      rows.map((row) => ({ node: <View style={styles.row}><Text style={[styles.bold, { width: 120, paddingLeft: 6 }]}>{row.judge}</Text>{cells(row.scores, start)}</View> })),
    )),
  )
}

function improvementBlocks(improvements: ReportPdfModel['improvements']): Block[] {
  if (!improvements.length) return []
  return withHeading(
    sectionHeading('What to improve next', 'Most important first. Missing evidence means it was not shown in this submission.'),
    improvements.map((item, index) => ({
      node: <View style={[styles.row, { paddingVertical: 8 }]}>
        <Text style={[styles.h3, { width: 20 }]}>{index + 1}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.bold}>{item.action}</Text>
          <Text style={[styles.muted, { fontSize: 8.5 }]}>{[`${item.priority} priority`, item.categoryName, ...item.references].join(' · ')}</Text>
          {item.reason ? <Text style={{ marginTop: 3 }}><Text style={styles.bold}>Why: </Text>{item.reason}</Text> : null}
          {item.nextStep ? <Text style={{ marginTop: 3 }}><Text style={styles.bold}>Try next: </Text>{item.nextStep}</Text> : null}
        </View>
      </View>,
      splits: isLong(item.action, item.reason, item.nextStep),
    })),
  )
}

function categoryBlocks(category: ReportPdfModel['categories'][number]): Block[] {
  return withHeading(<View style={styles.heading}><Text style={styles.h2}>{category.name}</Text></View>, [
    ...category.groups.flatMap((group) => category.groups.length > 1
      ? withHeading(<Text style={[styles.h3, { marginTop: 10 }]}>Findings from {group.judges.join(', ')}</Text>, findingBlocks(group.findings))
      : findingBlocks(group.findings)),
    ...withHeading(label('Judge opinions'), category.opinions.map((item) => scoredRow(item.judge, item.role, item.take, item.score))),
  ])
}

function judgeReportBlocks(report: ReportPdfModel['judgeReports'][number]): Block[] {
  return withHeading(
    <View style={styles.heading}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={styles.h2}>{report.name}</Text>
        {report.role ? <Text style={styles.muted}>{report.role}</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.h2}>{report.overallScore}</Text>
        <Text style={styles.muted}>{report.decision}</Text>
      </View>
    </View>,
    [
      ...paragraph('Comment', report.comment),
      ...paragraph('Strengths', report.strengths, color.success),
      ...paragraph('Concerns', report.concerns, color.danger),
      ...paragraph('Recommendations', report.actions),
      ...bullets('Rejection reasons', report.rejectionReasons),
      ...report.rubrics.flatMap((rubric) => withHeading(
        <View style={[styles.row, { marginTop: 12 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{rubric.name}</Text>
            {rubric.recommendation ? <Text style={[styles.muted, { fontSize: 8.5 }]}>{sentenceCase(rubric.recommendation)}</Text> : null}
          </View>
          <Text style={[styles.h3, styles.score]}>{rubric.score}</Text>
        </View>,
        [
          ...(rubric.takeaway ? [{ node: <Text style={{ marginTop: 5 }}>{rubric.takeaway}</Text>, splits: isLong(rubric.takeaway) }] : []),
          ...findingBlocks(rubric.findings),
        ],
      )),
    ],
  )
}

export function EvaluationReportPdf({ model }: { model: ReportPdfModel }) {
  const fontFamily = CHINESE_TEXT.test(JSON.stringify(model)) ? [LATIN, CHINESE] : [LATIN]
  const evaluated = model.evaluatedAt?.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const meta = [model.versionName, model.teamName, evaluated ? `Evaluated ${evaluated}` : null, `${model.judgeCount} ${model.judgeCount === 1 ? 'judge' : 'judges'}`]
  const blocks = [
    ...matrixBlocks(model.matrix),
    ...improvementBlocks(model.improvements),
    ...model.categories.flatMap(categoryBlocks),
    ...model.judgeReports.flatMap(judgeReportBlocks),
  ]

  return <Document title={`Evaluation report: ${model.title}`} creator="TriEval" producer="TriEval" language="en">
    <Page size="A4" style={[styles.page, { fontFamily }]}>
      <View style={styles.accent} />
      <Text style={styles.title}>{model.title}</Text>
      <Text style={styles.meta}>Evaluation report · {meta.filter(Boolean).join(' · ')}</Text>
      {blocks.map((block, index) => <View key={index} style={styles.block} wrap={Boolean(block.splits)}>{block.node}</View>)}
      <View style={styles.footer} fixed>
        <Text style={{ width: 400, maxLines: 1, textOverflow: 'ellipsis' }}>TriEval · {model.title}</Text>
        <Text style={{ width: 100, textAlign: 'right' }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </View>
    </Page>
  </Document>
}

export function renderEvaluationReportPdf(model: ReportPdfModel, fontBase = '/fonts/report') {
  registerFonts(fontBase)
  return pdf(<EvaluationReportPdf model={model} />).toBlob()
}
