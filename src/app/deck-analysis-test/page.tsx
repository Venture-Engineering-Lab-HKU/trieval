'use client'

import { ChangeEvent, FormEvent, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  FileQuestion,
  FileText,
  GitBranch,
  Image as ImageIcon,
  LayoutDashboard,
  ListChecks,
  Loader2,
  MessageSquareText,
  Search,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ReportWorkspace } from '@/components/submission-report-workspace'
import type { BranchPayload, EvaluationReport, ReportViewMode } from '@/components/submission-report-workspace'
import { cn } from '@/lib/utils'
import type { DeckAnalysisResult, DeckQuestionAnswer } from '@/lib/deck-analysis/test-analyzer'

const DEFAULT_QUESTIONS = [
  'How many pages does this deck have?',
  'How many words are in the deck?',
  'How many infographics are present?',
  'What is the target market?',
  'What sections are missing or weak?',
].join('\n')

type AnalyzeResponse = {
  ok: boolean
  file: {
    name: string
    size: number
    type: string
  }
  deterministic: {
    page_count: number | null
    word_count: number | null
    char_count: number | null
    extraction_status: string
    extraction_error?: string
  }
  analysis: DeckAnalysisResult
  model: string
  durationMs: number
}

type AskResponse = {
  ok: boolean
  result: DeckQuestionAnswer
  model: string
}

type Status = 'idle' | 'running' | 'ready' | 'error'
type PageMode = 'sample' | 'analysis'

type PilotJudgeRow = {
  judge_code: string
  judge_name: string
  judge_persona: string
  overall_score_0_100: number
  recommendation: 'yes' | 'borderline' | 'no'
  investor_readiness_0_10: number
  evidence_traction_0_10: number
  narrative_emotion_0_10: number
  risk_execution_0_10: number
  visual_deck_quality_0_10: number
  strengths: string[]
  concerns: string[]
  recommendations: string[]
  slide_references: string[]
  persona_effect_notes: string
}

const PILOT_DECK = {
  fileName: 'D10_vulcan_coalition.pdf',
  deckName: 'Vulcan Coalition',
  source: 'Gemini pilot, repeat 1',
  model: 'Gemini direct PDF review',
}

const PILOT_METRICS = [
  {
    id: 'investor_readiness',
    name: 'Investor Readiness',
    description: 'Opportunity, team, business model, ask, and investability.',
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    description: 'Metrics, customers, pilots, revenue, validation, and repeatability.',
  },
  {
    id: 'narrative_emotion',
    name: 'Narrative & Emotion',
    description: 'Pain, empathy, story flow, confidence, and clarity.',
  },
  {
    id: 'risk_execution',
    name: 'Risk & Execution',
    description: 'GTM, milestones, feasibility, risk mitigation, and defensibility.',
  },
  {
    id: 'visual_deck_quality',
    name: 'Visual Deck Quality',
    description: 'Slide design, information hierarchy, demo quality, visual proof, and professionalism.',
  },
]

const PILOT_JUDGE_ROWS: PilotJudgeRow[] = [
  {
    judge_code: 'J01',
    judge_name: 'Maya (Early-Stage Vision Investor)',
    judge_persona: 'Upside tolerant seed investor',
    overall_score_0_100: 92,
    recommendation: 'yes',
    investor_readiness_0_10: 9,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 10,
    risk_execution_0_10: 8,
    visual_deck_quality_0_10: 9,
    strengths: [
      'Extremely compelling mission turning a social problem into a business advantage through AI data labeling.',
      'Scientifically backed narrative showing how disabilities can create advantages for specific data tasks.',
      'Massive vision to create 1,000,000 jobs globally within 3-5 years.',
    ],
    concerns: [
      'Global expansion requires navigating disability labor laws across countries.',
      'The quota partner system creates dependency on local government regulations.',
      'Rapid advances in automated AI labeling could pressure the manual data labeling market.',
    ],
    recommendations: [
      'Address how Vulcan will stay competitive against automated AI labeling tools.',
      'Outline the international expansion strategy beyond Thailand.',
      'Highlight potential proprietary AI models built by Vulcan.',
    ],
    slide_references: ['FIRST AI STARTUP', 'Scientific Proof', 'IN THE NEXT 3-5 YEARS'],
    persona_effect_notes: 'Fully bought into the powerful, scientifically backed narrative of leveraging disabled talent for high-tech outputs.',
  },
  {
    judge_code: 'J02',
    judge_name: 'Daniel (Financial Risk Reviewer)',
    judge_persona: 'Commercially strict investment committee member',
    overall_score_0_100: 76,
    recommendation: 'borderline',
    investor_readiness_0_10: 8,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 8,
    risk_execution_0_10: 7,
    visual_deck_quality_0_10: 8,
    strengths: [
      'Brilliant B2B model converting mandatory disability employment quotas into funded data labeling work.',
      'Strong partner traction demonstrating B2B willingness to pay or participate.',
      'Clear multiple revenue streams: data labeling, AI models, and AI products.',
    ],
    concerns: [
      'Specific financial figures, current revenue, and funding ask are not present in the deck.',
      'Margins and unit economics of training PWDs versus offshore labeling farms are not detailed.',
      'Profitability depends heavily on the quota partner subsidy model.',
    ],
    recommendations: [
      'Add current MRR or ARR and a specific fundraising ask.',
      'Provide a cost comparison against competitors like Amazon Mechanical Turk.',
      'Detail P&L and gross margins for generated AI products.',
    ],
    slide_references: ['Problems we want to solve', 'OUR REVENUE MODEL', 'QUOTA PARTNERS in 2022'],
    persona_effect_notes: 'Liked the regulatory go-to-market insight, but needed hard financial metrics, burn rate, and a clear ask for a full yes.',
  },
  {
    judge_code: 'J03',
    judge_name: 'Priya (Technical Diligence Partner)',
    judge_persona: 'Feasibility and defensibility focused',
    overall_score_0_100: 87,
    recommendation: 'yes',
    investor_readiness_0_10: 8,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 8,
    risk_execution_0_10: 9,
    visual_deck_quality_0_10: 9,
    strengths: [
      'Custom working platform includes accessible design choices such as shortcuts for blind users and visual interfaces for deaf users.',
      'Shows diverse AI outputs including face mask detection, text-to-speech, and polygon segmentation.',
      'Team includes a Chief Research Officer, AI scientists, and software engineers.',
    ],
    concerns: [
      'Quality control at scale with 600+ remote PWD workers requires substantial technical infrastructure.',
      'Accessible hardware logistics for thousands of workers are operationally complex.',
      'Real-time client-to-Vulcan Lab data pipeline architecture is not deeply explained.',
    ],
    recommendations: [
      'Explain the automated QA/QC pipeline used to verify label accuracy.',
      'Detail the proprietary nature of the RueJai Home OS integration.',
      'Show technical architecture diagrams for the Vulcan Lab ecosystem.',
    ],
    slide_references: ['Vulcan working platform', 'VULCAN MODEL', 'MEET OUR TEAM'],
    persona_effect_notes: 'Convinced by the specialized platform adaptations and breadth of technical capabilities shown in the examples.',
  },
  {
    judge_code: 'J04',
    judge_name: 'Elena (Design Story Operator)',
    judge_persona: 'Narrative, UX, and clarity sensitive',
    overall_score_0_100: 95,
    recommendation: 'yes',
    investor_readiness_0_10: 9,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 10,
    risk_execution_0_10: 9,
    visual_deck_quality_0_10: 10,
    strengths: [
      'Powerful visual evidence shows real PWDs working and a large 600-person Zoom proof point.',
      'Story flows from macroeconomic problem to scientific justification and then practical UI.',
      'Modern slide design uses consistent purple branding and clear iconography.',
    ],
    concerns: [
      'The working ecosystem slide is slightly dense with small text.',
      'The media coverage slide is cluttered.',
      'The deck lacks a final specific investor call to action.',
    ],
    recommendations: [
      'Simplify the ecosystem diagram to highlight the core flow.',
      'Clean up media clippings to focus on a few major impact headlines.',
      'Add a clear investment or partnership call to action at the end.',
    ],
    slide_references: ['Vulcan Coalition Working Ecosystem', 'OUR Vulcan Hero', 'Vulcan Coalition on Media Coverage'],
    persona_effect_notes: 'Highest marks for design and story; the deck balances emotional impact with professional execution and visual proof.',
  },
  {
    judge_code: 'J05',
    judge_name: 'Marcus (Market Adoption Reviewer)',
    judge_persona: 'Customer adoption and GTM focused',
    overall_score_0_100: 94,
    recommendation: 'yes',
    investor_readiness_0_10: 9,
    evidence_traction_0_10: 10,
    narrative_emotion_0_10: 9,
    risk_execution_0_10: 9,
    visual_deck_quality_0_10: 9,
    strengths: [
      'Staggering B2B traction with quota partners including Agoda, SC Asset, and Central Group.',
      'Supply-side scale is proven with up to 600 AI trainers operating in 2022.',
      'B2B value proposition lets companies solve legal quota needs while getting CSR value and data output.',
    ],
    concerns: [
      'Customers may churn if cheaper offshore data alternatives win despite CSR benefits.',
      'Moving from 600 to 1,000+ employees requires significant management bandwidth.',
      'International markets may not have equivalent quota partner legal frameworks.',
    ],
    recommendations: [
      'Highlight quota partner retention rates year over year.',
      'Detail the sales team strategy for acquiring new B2B partners.',
      'Explain how GTM adapts in markets without mandatory disability hiring laws.',
    ],
    slide_references: ['QUOTA PARTNERS in 2022', 'OUR Vulcan Hero', 'VULCAN MODEL'],
    persona_effect_notes: 'The quota partner logo slide is strong evidence of market adoption and product-market fit.',
  },
  {
    judge_code: 'J06',
    judge_name: 'Nora (Product-Led Growth Reviewer)',
    judge_persona: 'Product adoption and retention focused',
    overall_score_0_100: 89,
    recommendation: 'yes',
    investor_readiness_0_10: 8,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 9,
    risk_execution_0_10: 8,
    visual_deck_quality_0_10: 9,
    strengths: [
      'The accessible working platform is a concrete product artifact rather than a vague service claim.',
      'The 600-worker proof point suggests the workflow can activate and coordinate a meaningful supply base.',
      'Product visuals make the specialized user experience easier to trust.',
    ],
    concerns: [
      'Retention, task completion frequency, and worker activation metrics are not shown.',
      'The deck does not explain the product loop that keeps both clients and workers engaged.',
      'Scaling onboarding across different disabilities may require more product automation than shown.',
    ],
    recommendations: [
      'Add worker activation, retention, and task completion metrics.',
      'Show the client and worker onboarding flow as a product loop.',
      'Explain what product features improve accuracy or throughput over time.',
    ],
    slide_references: ['Vulcan working platform', 'OUR Vulcan Hero', 'VULCAN MODEL'],
    persona_effect_notes: 'Rewarded the real product surfaces and usage scale, but wanted retention and product-loop evidence.',
  },
  {
    judge_code: 'J07',
    judge_name: 'Isaac (Enterprise Sales Operator)',
    judge_persona: 'Enterprise revenue and procurement focused',
    overall_score_0_100: 82,
    recommendation: 'borderline',
    investor_readiness_0_10: 8,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 8,
    risk_execution_0_10: 8,
    visual_deck_quality_0_10: 8,
    strengths: [
      'Quota partner logos show a credible enterprise buyer wedge.',
      'The model ties legal compliance, CSR value, and data work into one enterprise proposition.',
      'The deck makes the customer pain understandable for HR and CSR stakeholders.',
    ],
    concerns: [
      'Sales cycle length, contract value, renewal rate, and procurement owner are not quantified.',
      'Enterprise buying risk is hidden behind partner logos without deal details.',
      'The deck does not separate paid customers from CSR or quota partners.',
    ],
    recommendations: [
      'Show ACV, sales cycle, renewal rate, and pipeline stage definitions.',
      'Clarify which logos are paid customers versus partners.',
      'Add one enterprise case study with problem, contract, delivery, and result.',
    ],
    slide_references: ['QUOTA PARTNERS in 2022', 'OUR REVENUE MODEL', 'Problems we want to solve'],
    persona_effect_notes: 'Saw a strong enterprise wedge, but treated the score as borderline until contract quality is explicit.',
  },
  {
    judge_code: 'J08',
    judge_name: 'Sofia (Impact & Mission Reviewer)',
    judge_persona: 'Mission, stakeholder trust, and outcome focused',
    overall_score_0_100: 96,
    recommendation: 'yes',
    investor_readiness_0_10: 9,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 10,
    risk_execution_0_10: 9,
    visual_deck_quality_0_10: 10,
    strengths: [
      'The mission is unusually clear: create high-value AI work for people with disabilities.',
      'The deck connects social impact to economic value rather than treating impact as a side story.',
      'Visual proof of real workers and media coverage strengthens trust.',
    ],
    concerns: [
      'Impact measurement is not formalized beyond worker count and ambition.',
      'Worker income, retention, and quality-of-life outcomes are not quantified.',
      'International expansion could dilute stakeholder trust without local partners.',
    ],
    recommendations: [
      'Add an impact dashboard with income, retention, worker satisfaction, and client outcomes.',
      'Show safeguards for fair pay and worker dignity.',
      'Name the local partners needed for global expansion.',
    ],
    slide_references: ['OUR Vulcan Hero', 'Scientific Proof', 'IN THE NEXT 3-5 YEARS'],
    persona_effect_notes: 'Gave the highest score because the mission, proof, and commercial model reinforce each other.',
  },
  {
    judge_code: 'J09',
    judge_name: 'Omar (Founder Resilience Reviewer)',
    judge_persona: 'Founder execution and operating cadence focused',
    overall_score_0_100: 90,
    recommendation: 'yes',
    investor_readiness_0_10: 9,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 9,
    risk_execution_0_10: 9,
    visual_deck_quality_0_10: 9,
    strengths: [
      'The team appears to have built a real operating system around a difficult labor and data problem.',
      'The deck shows resilience through coalition building, platform design, and partner acquisition.',
      'Execution proof is stronger than a typical early-stage impact deck.',
    ],
    concerns: [
      'The founder operating cadence and weekly execution metrics are not shown.',
      'Hiring needs and management structure for global scale are vague.',
      'The deck does not explain what broke during scaling and how the team fixed it.',
    ],
    recommendations: [
      'Add operating cadence, org chart, and key hires needed for the next milestone.',
      'Show one hard scaling lesson and the system built in response.',
      'Clarify founder responsibilities across product, partnerships, and operations.',
    ],
    slide_references: ['MEET OUR TEAM', 'VULCAN MODEL', 'Vulcan Coalition Working Ecosystem'],
    persona_effect_notes: 'Rewarded real operating complexity and team proof, while asking for clearer scaling cadence.',
  },
  {
    judge_code: 'J10',
    judge_name: 'Lina (Data & Metrics Reviewer)',
    judge_persona: 'Quant evidence and measurement quality focused',
    overall_score_0_100: 84,
    recommendation: 'yes',
    investor_readiness_0_10: 8,
    evidence_traction_0_10: 9,
    narrative_emotion_0_10: 8,
    risk_execution_0_10: 8,
    visual_deck_quality_0_10: 9,
    strengths: [
      'The deck includes concrete scale markers: 600 workers, named partners, and a million-job ambition.',
      'The quota partner slide provides stronger evidence than generic traction language.',
      'The work examples make the data-labeling capability tangible.',
    ],
    concerns: [
      'The deck lacks denominators, time windows, revenue, retention, and accuracy metrics.',
      'Partner counts are not connected to contract value or recurring usage.',
      'Quality metrics for labeled data are not visible.',
    ],
    recommendations: [
      'Add a metric table with time windows, denominators, retention, revenue, and accuracy.',
      'Separate vanity scale metrics from recurring commercial metrics.',
      'Show QA accuracy benchmarks versus industry alternatives.',
    ],
    slide_references: ['QUOTA PARTNERS in 2022', 'Vulcan working platform', 'OUR REVENUE MODEL'],
    persona_effect_notes: 'Scored positively because scale proof exists, but held back because measurement definitions are incomplete.',
  },
]

function formatNumber(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return '-'
  return new Intl.NumberFormat().format(value)
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function joinSentences(items: string[]) {
  return items.join(' ')
}

function scoreTo100(value: number) {
  return Number((value * 10).toFixed(1))
}

function buildPilotReport(row: PilotJudgeRow): EvaluationReport {
  const criterionScores = {
    investor_readiness: scoreTo100(row.investor_readiness_0_10),
    evidence_traction: scoreTo100(row.evidence_traction_0_10),
    narrative_emotion: scoreTo100(row.narrative_emotion_0_10),
    risk_execution: scoreTo100(row.risk_execution_0_10),
    visual_deck_quality: scoreTo100(row.visual_deck_quality_0_10),
  }

  return {
    evaluation_id: `pilot-${PILOT_DECK.fileName}-${row.judge_code}`,
    overall_score: row.overall_score_0_100,
    pass_fail: row.recommendation === 'yes',
    recommend_vote: row.recommendation === 'yes' ? 'Y' : 'N',
    feedback_pros: joinSentences(row.strengths),
    feedback_cons: joinSentences(row.concerns),
    feedback_recommendations: joinSentences(row.recommendations),
    created_at: '2026-07-01T00:00:00.000Z',
    criterion_scores: criterionScores,
    metrics_config: PILOT_METRICS.map((metric, index) => ({
      ...metric,
      weight: Number((100 / PILOT_METRICS.length).toFixed(1)),
      order: index + 1,
      min_score: 0,
      max_score: 100,
      score_step: 1,
    })),
    assignment_type: 'ai',
    panel_name: PILOT_DECK.model,
    judge_name: row.judge_name,
    visual_evidence: [
      {
        rubric_id: 'gemini_direct_pdf_review',
        rubric_name: 'Gemini direct PDF review',
        score: row.overall_score_0_100,
        recommendation: row.recommendation,
        visual_grounding: `Referenced deck evidence: ${row.slide_references.join(', ')}.`,
        judge_specific_take: row.persona_effect_notes,
        criterion_scores: {
          investor_readiness: row.investor_readiness_0_10,
          evidence_traction: row.evidence_traction_0_10,
          narrative_emotion: row.narrative_emotion_0_10,
          risk_execution: row.risk_execution_0_10,
          visual_deck_quality: row.visual_deck_quality_0_10,
        },
        criterion_reasoning: {
          primary_strength: row.strengths[0],
          primary_concern: row.concerns[0],
          recommended_fix: row.recommendations[0],
          persona_effect: row.persona_effect_notes,
        },
        slide_references: row.slide_references.map((reference, index) => ({
          slide_number: index + 1,
          reason: reference,
        })),
      },
    ],
  }
}

function buildPilotSampleBranch(): BranchPayload {
  const reports = PILOT_JUDGE_ROWS.map(buildPilotReport)

  return {
    branch_id: 'pilot-production-sample',
    branch_name: PILOT_DECK.deckName,
    branch_notes: 'Static sample mapped from the manual LLM pilot output.',
    branch_order: 1,
    status: 'completed',
    file_url: null,
    content_type: 'pdf',
    source_type: 'upload',
    requested_evaluation_mode: 'ai',
    request_notes: 'Approval sample for Gemini-direct production integration.',
    created_at: '2026-07-01T00:00:00.000Z',
    latest_report: reports[0] || null,
    reports,
  }
}

function confidenceClass(confidence?: string) {
  if (confidence === 'high') return 'bg-[#e2f6d5] text-[#163300]'
  if (confidence === 'medium') return 'bg-[#fff5cc] text-[#5f4700]'
  return 'bg-[#ffe1df] text-[#8a1f1f]'
}

function FactTile({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail?: string
}) {
  return (
    <div className="min-h-28 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-3 text-3xl font-black leading-none text-[#0e0f0c]">{value}</div>
      {detail ? <div className="mt-2 text-xs font-bold leading-5 text-[#454745]">{detail}</div> : null}
    </div>
  )
}

function SectionBlock({
  title,
  value,
}: {
  title: string
  value: string
}) {
  return (
    <div className="min-h-28 rounded-[18px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{title.replace(/_/g, ' ')}</div>
      <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{value || 'Not stated'}</p>
    </div>
  )
}

function EmptyState() {
  return (
    <div className="grid min-h-[420px] place-items-center rounded-[28px] border border-dashed border-[rgba(14,15,12,0.18)] bg-white p-8 text-center">
      <div>
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
          <FileQuestion className="size-7" />
        </div>
        <h2 className="mt-5 text-2xl font-black text-[#0e0f0c]">No deck analyzed yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm font-semibold leading-6 text-[#454745]">
          Upload a PDF or image and run the test analysis to inspect factual extraction before this becomes a full product mode.
        </p>
      </div>
    </div>
  )
}

function AnalysisResults({ response }: { response: AnalyzeResponse }) {
  const analysis = response.analysis
  const visualRows = Object.entries(analysis.visual_counts || {})
  const sections = Object.entries(analysis.section_summaries || {})

  return (
    <div className="space-y-5">
      <div className="rounded-[28px] bg-[#0e0f0c] p-5 text-white">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-black uppercase text-white/70">
              <Sparkles className="size-3.5" />
              {response.model}
            </div>
            <h2 className="mt-4 text-3xl font-black leading-tight">{analysis.detected_title || 'Unknown deck'}</h2>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-white/70">
              {analysis.one_sentence_summary || 'No summary returned.'}
            </p>
          </div>
          <div className={cn('w-fit rounded-full px-4 py-2 text-xs font-black uppercase', confidenceClass(analysis.confidence))}>
            {analysis.confidence || 'low'} confidence
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <FactTile
          label="Parser pages"
          value={formatNumber(response.deterministic.page_count)}
          detail={`Model observed ${formatNumber(analysis.page_count_observed)}`}
        />
        <FactTile
          label="Parser words"
          value={formatNumber(response.deterministic.word_count)}
          detail={`Model estimated ${formatNumber(analysis.estimated_total_words)}`}
        />
        <FactTile
          label="Infographics"
          value={formatNumber(analysis.visual_counts?.infographic_count)}
          detail={analysis.counting_notes || 'Vision-classified count'}
        />
        <FactTile
          label="Runtime"
          value={`${Math.max(1, Math.round(response.durationMs / 1000))}s`}
          detail={`${response.file.type} / ${formatFileSize(response.file.size)}`}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-[28px] bg-white p-5">
          <div className="flex items-center gap-2">
            <Search className="size-5 text-[#163300]" />
            <h3 className="text-lg font-black">Target and sections</h3>
          </div>
          <div className="mt-4 rounded-[20px] bg-[#e2f6d5] p-4">
            <div className="text-xs font-black uppercase text-[#163300]">Target market</div>
            <p className="mt-2 text-base font-black leading-7 text-[#0e0f0c]">{analysis.target_market || 'Not stated'}</p>
            {analysis.customer_segments?.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {analysis.customer_segments.map((segment) => (
                  <span key={segment} className="rounded-full bg-white px-3 py-1 text-xs font-black text-[#163300]">
                    {segment}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {sections.map(([key, value]) => (
              <SectionBlock key={key} title={key} value={value} />
            ))}
          </div>
        </section>

        <section className="rounded-[28px] bg-white p-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-5 text-[#163300]" />
            <h3 className="text-lg font-black">Visual counts</h3>
          </div>
          <div className="mt-4 space-y-2">
            {visualRows.map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-3 rounded-[16px] bg-[#fbfcf8] px-3 py-2">
                <span className="text-xs font-black uppercase text-[#454745]">{key.replace(/_/g, ' ')}</span>
                <span className="text-base font-black text-[#0e0f0c]">{formatNumber(value)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {analysis.custom_answers?.length ? (
        <section className="rounded-[28px] bg-white p-5">
          <div className="flex items-center gap-2">
            <MessageSquareText className="size-5 text-[#163300]" />
            <h3 className="text-lg font-black">Template questions</h3>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {analysis.custom_answers.map((item) => (
              <div key={item.question_id} className="rounded-[18px] bg-[#fbfcf8] p-4">
                <div className="text-sm font-black text-[#0e0f0c]">{item.question}</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{item.answer}</p>
                <div className={cn('mt-3 w-fit rounded-full px-3 py-1 text-xs font-black uppercase', confidenceClass(item.confidence))}>
                  {item.confidence}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-[28px] bg-white p-5">
        <div className="flex items-center gap-2">
          <FileText className="size-5 text-[#163300]" />
          <h3 className="text-lg font-black">Slide scan</h3>
        </div>
        <div className="mt-4 grid gap-3">
          {(analysis.slide_summaries || []).map((slide) => (
            <div key={`${slide.page_number}-${slide.likely_section}`} className="grid gap-4 rounded-[20px] bg-[#fbfcf8] p-4 md:grid-cols-[90px_minmax(0,1fr)]">
              <div>
                <div className="text-xs font-black uppercase text-[#454745]">Page</div>
                <div className="mt-1 text-3xl font-black">{slide.page_number}</div>
                <div className={cn('mt-3 w-fit rounded-full px-2.5 py-1 text-[11px] font-black uppercase', confidenceClass(slide.confidence))}>
                  {slide.confidence}
                </div>
              </div>
              <div>
                <div className="text-sm font-black capitalize text-[#0e0f0c]">{slide.likely_section.replace(/_/g, ' ')}</div>
                <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{slide.summary}</p>
                {slide.key_facts?.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {slide.key_facts.slice(0, 4).map((fact) => (
                      <span key={fact} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-[#454745]">
                        {fact}
                      </span>
                    ))}
                  </div>
                ) : null}
                {slide.visual_notes ? (
                  <p className="mt-3 text-xs font-bold leading-5 text-[#454745]">{slide.visual_notes}</p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      {(analysis.notable_numbers?.length || analysis.missing_information?.length || analysis.manual_review_flags?.length) ? (
        <section className="grid gap-5 lg:grid-cols-3">
          <ListPanel title="Notable numbers" items={analysis.notable_numbers} />
          <ListPanel title="Missing information" items={analysis.missing_information} />
          <ListPanel title="Manual review flags" items={analysis.manual_review_flags} />
        </section>
      ) : null}
    </div>
  )
}

function ListPanel({ title, items }: { title: string; items?: string[] }) {
  return (
    <div className="rounded-[24px] bg-white p-5">
      <div className="text-sm font-black text-[#0e0f0c]">{title}</div>
      {items?.length ? (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item} className="text-sm font-semibold leading-6 text-[#454745]">
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm font-semibold text-[#454745]">None returned.</p>
      )}
    </div>
  )
}

function IntegrationFlow() {
  const steps = [
    {
      icon: FileText,
      title: 'PDF upload',
      body: 'Keep the existing submission/version workflow. The user uploads a PDF exactly as they do today.',
    },
    {
      icon: Sparkles,
      title: 'Gemini direct review',
      body: 'Send the actual PDF to Gemini, one judge persona at a time or in bounded parallel batches.',
    },
    {
      icon: Database,
      title: 'Normalize result',
      body: 'Convert Gemini fields into production report fields: scores, metrics, strengths, concerns, and recommendations.',
    },
    {
      icon: LayoutDashboard,
      title: 'Render existing report',
      body: 'Use the same ReportWorkspace used by user submissions, with optional deck evidence shown when available.',
    },
  ]

  return (
    <section className="rounded-[28px] bg-white p-5">
      <div className="flex items-center gap-2">
        <GitBranch className="size-5 text-[#163300]" />
        <h2 className="text-xl font-black">Integration flow</h2>
      </div>
      <div className="mt-5 grid gap-3 xl:grid-cols-4">
        {steps.map((step, index) => {
          const Icon = step.icon
          return (
            <div key={step.title} className="rounded-[22px] bg-[#fbfcf8] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="grid size-10 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                  <Icon className="size-5" />
                </div>
                {index < steps.length - 1 ? <ArrowRight className="hidden size-5 text-[#454745] xl:block" /> : null}
              </div>
              <div className="mt-4 text-sm font-black text-[#0e0f0c]">{step.title}</div>
              <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{step.body}</p>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function AdapterContractPanel() {
  const rows = [
    {
      label: 'Keep',
      title: 'Existing report fields',
      body: 'Do not break the current frontend. Gemini strengths, concerns, and recommendations map directly to feedback_pros, feedback_cons, and feedback_recommendations.',
    },
    {
      label: 'Change',
      title: 'Score scale',
      body: 'Use 0-100 for overall and criteria in this pipeline, with metrics_config.max_score = 100. That preserves 80/90-range meaning.',
    },
    {
      label: 'Add',
      title: 'Evidence extension',
      body: 'Add optional visual_evidence/source_evidence JSON for slide references, visual grounding, criterion reasoning, and persona-specific notes.',
    },
  ]

  return (
    <section className="rounded-[28px] bg-white p-5">
      <div className="flex items-center gap-2">
        <ListChecks className="size-5 text-[#163300]" />
        <h2 className="text-xl font-black">Adapter contract</h2>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        {rows.map((row) => (
          <div key={row.title} className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
            <div className="w-fit rounded-full bg-[#e2f6d5] px-3 py-1 text-xs font-black uppercase text-[#163300]">{row.label}</div>
            <div className="mt-4 text-base font-black text-[#0e0f0c]">{row.title}</div>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{row.body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function ProductionSampleMode() {
  const branch = useMemo(() => buildPilotSampleBranch(), [])
  const [selectedReportId, setSelectedReportId] = useState<string | null>(branch.reports[0]?.evaluation_id || null)
  const [reportViewMode, setReportViewMode] = useState<ReportViewMode>('compact')
  const selectedReport = branch.reports.find((report) => report.evaluation_id === selectedReportId) || branch.reports[0] || null
  const average = branch.reports.length
    ? branch.reports.reduce((sum, report) => sum + report.overall_score, 0) / branch.reports.length
    : 0
  const max = branch.reports.length ? Math.max(...branch.reports.map((report) => report.overall_score)) : 0
  const min = branch.reports.length ? Math.min(...branch.reports.map((report) => report.overall_score)) : 0

  return (
    <div className="space-y-5">
      <section className="rounded-[28px] bg-[#0e0f0c] p-6 text-white">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-black uppercase text-white/70">
              <ShieldCheck className="size-3.5" />
              Production report sample
            </div>
            <h2 className="mt-4 text-3xl font-black leading-tight">{PILOT_DECK.deckName}</h2>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-white/70">
              Real Gemini pilot output mapped into the current submission report structure. This is the approval sample for production integration, not a chart-only benchmark.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4 lg:min-w-[560px]">
            <div className="rounded-[18px] bg-white/10 p-4">
              <div className="text-xs font-black uppercase text-white/50">Panel avg</div>
              <div className="mt-2 text-3xl font-black">{average.toFixed(1)}</div>
            </div>
            <div className="rounded-[18px] bg-white/10 p-4">
              <div className="text-xs font-black uppercase text-white/50">Range</div>
              <div className="mt-2 text-3xl font-black">{min.toFixed(0)}-{max.toFixed(0)}</div>
            </div>
            <div className="rounded-[18px] bg-white/10 p-4">
              <div className="text-xs font-black uppercase text-white/50">Judges</div>
              <div className="mt-2 text-3xl font-black">{branch.reports.length}</div>
            </div>
            <div className="rounded-[18px] bg-white/10 p-4">
              <div className="text-xs font-black uppercase text-white/50">Criteria</div>
              <div className="mt-2 text-3xl font-black">{PILOT_METRICS.length}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[28px] bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl font-black">Report view</h2>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Both views keep all five scores visible. Compact view shortens the evidence detail.
            </p>
          </div>
          <div className="flex w-full gap-2 rounded-[18px] bg-[#fbfcf8] p-2 sm:w-auto">
            {(['compact', 'detailed'] as ReportViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setReportViewMode(mode)}
                className={cn(
                  'flex-1 rounded-[14px] px-4 py-2 text-sm font-black capitalize transition sm:flex-none',
                  reportViewMode === mode
                    ? 'bg-[#0e0f0c] text-white'
                    : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                )}
              >
                {mode === 'compact' ? 'Compact' : 'Detailed'}
              </button>
            ))}
          </div>
        </div>
      </section>

      <ReportWorkspace
        branch={branch}
        selectedReport={selectedReport}
        selectedReportId={selectedReportId}
        onReportSelect={setSelectedReportId}
        viewMode={reportViewMode}
      />

      <IntegrationFlow />
      <AdapterContractPanel />
    </div>
  )
}

export default function DeckAnalysisTestPage() {
  const [mode, setMode] = useState<PageMode>('sample')
  const [file, setFile] = useState<File | null>(null)
  const [questions, setQuestions] = useState(DEFAULT_QUESTIONS)
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState<string | null>(null)
  const [response, setResponse] = useState<AnalyzeResponse | null>(null)
  const [askText, setAskText] = useState('What should I know about this deck before evaluating it?')
  const [askStatus, setAskStatus] = useState<Status>('idle')
  const [askError, setAskError] = useState<string | null>(null)
  const [answer, setAnswer] = useState<DeckQuestionAnswer | null>(null)

  const canAnalyze = Boolean(file) && status !== 'running'
  const canAsk = Boolean(response?.analysis && askText.trim()) && askStatus !== 'running'

  const fileKind = useMemo(() => {
    if (!file) return null
    return file.type.startsWith('image/') ? 'image' : 'pdf'
  }, [file])

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] || null
    setFile(nextFile)
    setResponse(null)
    setAnswer(null)
    setError(null)
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return

    setStatus('running')
    setError(null)
    setResponse(null)
    setAnswer(null)

    const formData = new FormData()
    formData.append('file', file)
    formData.append('questions', questions)

    try {
      const res = await fetch('/api/dev/deck-analysis-test', {
        method: 'POST',
        body: formData,
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Deck analysis failed')
      setResponse(payload as AnalyzeResponse)
      setStatus('ready')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Deck analysis failed')
      setStatus('error')
    }
  }

  async function askQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!response?.analysis || !askText.trim()) return

    setAskStatus('running')
    setAskError(null)
    setAnswer(null)

    try {
      const res = await fetch('/api/dev/deck-analysis-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ask',
          analysis: response.analysis,
          question: askText.trim(),
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Question answering failed')
      setAnswer((payload as AskResponse).result)
      setAskStatus('ready')
    } catch (nextError) {
      setAskError(nextError instanceof Error ? nextError.message : 'Question answering failed')
      setAskStatus('error')
    }
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-4 py-6 text-[#0e0f0c] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-5 border-b border-[rgba(14,15,12,0.10)] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#e2f6d5] px-4 py-2 text-xs font-black uppercase text-[#163300]">
              <Sparkles className="size-4" />
              Deck intelligence sample
            </div>
            <h1 className="mt-4 text-4xl font-black tracking-normal text-[#0e0f0c] sm:text-5xl">
              Confirm the production report shape
            </h1>
            <p className="mt-3 max-w-3xl text-base font-semibold leading-7 text-[#454745]">
              Review a real Gemini pilot output adapted into the current submission report UI before we wire it into production.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-black uppercase text-[#454745]">
            {status === 'ready' ? <CheckCircle2 className="size-4 text-[#163300]" /> : <AlertCircle className="size-4" />}
            Ephemeral test route
          </div>
        </header>

        <div className="mt-6 flex flex-wrap gap-2 rounded-[22px] bg-white p-2">
          <button
            type="button"
            onClick={() => setMode('sample')}
            className={cn(
              'rounded-[16px] px-4 py-3 text-sm font-black transition',
              mode === 'sample' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
            )}
          >
            Production report sample
          </button>
          <button
            type="button"
            onClick={() => setMode('analysis')}
            className={cn(
              'rounded-[16px] px-4 py-3 text-sm font-black transition',
              mode === 'analysis' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
            )}
          >
            Factual extraction test
          </button>
        </div>

        {mode === 'sample' ? (
          <main className="mt-6">
            <ProductionSampleMode />
          </main>
        ) : (
          <div className="mt-6 grid gap-6 xl:grid-cols-[390px_minmax(0,1fr)]">
            <aside className="space-y-5">
              <Card className="bg-white">
                <CardContent className="p-5">
                  <form onSubmit={analyze} className="space-y-5">
                    <label
                      htmlFor="deck-file"
                      className="block cursor-pointer rounded-[24px] border border-dashed border-[rgba(14,15,12,0.22)] bg-[#fbfcf8] p-5 transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
                    >
                      <input
                        id="deck-file"
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
                        onChange={onFileChange}
                        className="sr-only"
                      />
                      <div className="flex items-start gap-4">
                        <div className="grid size-12 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                          {fileKind === 'image' ? <ImageIcon className="size-6" /> : <UploadCloud className="size-6" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-base font-black text-[#0e0f0c]">
                            {file ? file.name : 'Choose a PDF or image'}
                          </div>
                          <div className="mt-1 text-sm font-semibold text-[#454745]">
                            {file ? formatFileSize(file.size) : 'PDF, PNG, JPG, or WebP'}
                          </div>
                        </div>
                      </div>
                    </label>

                    <div>
                      <label htmlFor="analysis-questions" className="text-sm font-black text-[#0e0f0c]">
                        Target questions
                      </label>
                      <textarea
                        id="analysis-questions"
                        value={questions}
                        onChange={(event) => setQuestions(event.target.value)}
                        className="mt-2 min-h-44 w-full resize-y rounded-[20px] border border-[rgba(14,15,12,0.14)] bg-white p-4 text-sm font-semibold leading-6 text-[#0e0f0c] outline-none transition focus:border-[#9fe870] focus:ring-4 focus:ring-[#9fe870]/20"
                      />
                    </div>

                    {error ? (
                      <div className="rounded-[18px] bg-[#ffe1df] p-4 text-sm font-bold leading-6 text-[#8a1f1f]">
                        {error}
                      </div>
                    ) : null}

                    <Button type="submit" size="lg" disabled={!canAnalyze} className="w-full">
                      {status === 'running' ? <Loader2 className="size-5 animate-spin" /> : <Sparkles className="size-5" />}
                      {status === 'running' ? 'Analyzing' : 'Run analysis'}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardContent className="p-5">
                  <form onSubmit={askQuestion} className="space-y-4">
                    <div>
                      <label htmlFor="ask-question" className="text-sm font-black text-[#0e0f0c]">
                        Ask this deck
                      </label>
                      <textarea
                        id="ask-question"
                        value={askText}
                        onChange={(event) => setAskText(event.target.value)}
                        className="mt-2 min-h-28 w-full resize-y rounded-[20px] border border-[rgba(14,15,12,0.14)] bg-white p-4 text-sm font-semibold leading-6 text-[#0e0f0c] outline-none transition focus:border-[#9fe870] focus:ring-4 focus:ring-[#9fe870]/20"
                        disabled={!response?.analysis}
                      />
                    </div>

                    {askError ? (
                      <div className="rounded-[18px] bg-[#ffe1df] p-4 text-sm font-bold leading-6 text-[#8a1f1f]">
                        {askError}
                      </div>
                    ) : null}

                    <Button type="submit" variant="outline" disabled={!canAsk} className="w-full">
                      {askStatus === 'running' ? <Loader2 className="size-4 animate-spin" /> : <MessageSquareText className="size-4" />}
                      Ask question
                    </Button>

                    {answer ? (
                      <div className="rounded-[20px] bg-[#fbfcf8] p-4">
                        <div className={cn('w-fit rounded-full px-3 py-1 text-xs font-black uppercase', confidenceClass(answer.confidence))}>
                          {answer.confidence} confidence
                        </div>
                        <p className="mt-3 text-sm font-semibold leading-6 text-[#0e0f0c]">{answer.answer}</p>
                        {answer.evidence?.length ? (
                          <div className="mt-3 space-y-1">
                            {answer.evidence.map((item) => (
                              <div key={item} className="text-xs font-bold leading-5 text-[#454745]">
                                {item}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </form>
                </CardContent>
              </Card>
            </aside>

            <main>
              {response ? <AnalysisResults response={response} /> : <EmptyState />}
            </main>
          </div>
        )}
      </div>
    </div>
  )
}
