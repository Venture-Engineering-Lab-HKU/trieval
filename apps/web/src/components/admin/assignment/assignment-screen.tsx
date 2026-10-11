'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ContentState } from '@/components/layout/content-state'
import { SubmissionJudgeCard } from '@/components/submissions/submission-judge-card'
import { formatVersionName, formatVersionStatus } from '@/lib/versions/version-format'
import type { AssignmentDeck } from '@/lib/evaluation/admin-assignment-contracts'
import type { Judge } from '@/lib/types'
import { AdminOperationsHero, AdminOperationsSection, AdminOperationsShell, AdminOperationsStats } from '../admin-operations'

function formatReviewMode(mode?: 'ai' | 'human' | 'hybrid'): string {
  return mode === 'human' ? 'Human review' : mode === 'hybrid' ? 'AI and human review' : 'AI evaluation'
}

function getJudgeFocus(judge: Judge): string[] {
  const focus = judge.traits?.industry_focus
  if (Array.isArray(focus) && focus.length > 0) return focus.slice(0, 3)
  if (judge.expertise) return [judge.expertise]
  return ['Generalist']
}

function getWorkloadLabel(workload: number): string {
  if (workload <= 1) return 'Light workload'
  if (workload <= 3) return 'Moderate workload'
  return 'Heavy workload'
}

// Presentation only: the caller owns eligibility, exact-count guards and writes.
export function AssignmentScreen({ deck, judges, selectedJudges, selectedJudgeRows, requiredAiCount, existingAiCount,
  existingHumanCount, availablePanels, assigning, canAssign, onAutoSelect, onToggleJudge, onAssign, onBack,
}: {
  deck: AssignmentDeck
  judges: Judge[]
  selectedJudges: string[]
  selectedJudgeRows: Judge[]
  requiredAiCount: number
  existingAiCount: number
  existingHumanCount: number
  availablePanels: string[]
  assigning: boolean
  canAssign: boolean
  onAutoSelect: () => void
  onToggleJudge: (id: string) => void
  onAssign: () => void
  onBack: () => void
}) {
  return <AdminOperationsShell>
    <AdminOperationsHero eyebrow="Admin judge setup" title="Assign the evaluation panel"
      description={`${deck.teams.team_name} uses ${formatReviewMode(deck.requested_evaluation_mode).toLowerCase()}. Fill open seats by lowest workload or choose the exact panel.`}>
      <div className="mb-5 flex flex-wrap gap-2">
        <Badge variant="outline">{formatVersionName(deck.branch_name, deck.branch_order)}</Badge>
        <Badge variant="secondary">{formatVersionStatus(deck.status)}</Badge>
      </div>
      <AdminOperationsStats columnsClassName="grid-cols-2 sm:grid-cols-3" items={[
        { label: 'AI judges', value: existingAiCount }, { label: 'Human reviews', value: existingHumanCount },
        { label: 'Needed now', value: requiredAiCount, tone: 'success' },
      ]} />
    </AdminOperationsHero>
    <div className="@container min-w-0">
      <AdminOperationsSection title="Choose reviewers"
        description={requiredAiCount > 0 ? `Select ${requiredAiCount} judge${requiredAiCount === 1 ? '' : 's'} for this evaluation.` : 'The required panel is already covered.'}
        actions={requiredAiCount > 0 ? <Button type="button" variant="outline" onClick={onAutoSelect}>Auto-select judges</Button> : undefined}>
        {requiredAiCount === 0 ? <ContentState kind="empty" title="Panel is already covered"
          description="This version already has enough assigned reviewers. Continue to results to generate or inspect the report." />
          : judges.length === 0 ? <ContentState kind="empty" title="No available judges"
            description="All compatible judges are already used for this team or no judge records exist. Add or update judges before assigning this version."
            action={<Button asChild variant="outline"><Link href="/admin/judges">Manage judges</Link></Button>} />
            : <div role="group" aria-label="Evaluation panel reviewers" className="grid min-w-0 gap-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {judges.map(judge => <SubmissionJudgeCard key={judge.judge_id}
                judge={{ ...judge, personality: judge.personality || judge.investment_strategy || 'Balanced reviewer for early-stage pitch evaluation.' }}
                selected={selectedJudges.includes(judge.judge_id)}
                disabled={!selectedJudges.includes(judge.judge_id) && selectedJudges.length >= requiredAiCount}
                showInvestmentStrategy={false} tags={getJudgeFocus(judge)} badge={getWorkloadLabel(judge.current_workload)}
                facts={[
                  { label: 'Strictness', value: `${judge.traits?.strictness ?? 3}/5` },
                  { label: 'Risk tolerance', value: `${judge.traits?.risk_tolerance ?? 3}/5` },
                  { label: 'Queue', value: judge.current_workload },
                ]} onToggle={() => onToggleJudge(judge.judge_id)} />)}
            </div>}
        <div className="mt-6 min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4" role="status" aria-live="polite">
          <h3 className="text-base font-semibold">Selected panel</h3>
          <p className="mt-1 text-sm text-muted-foreground">{requiredAiCount === 0 ? 'No new judges needed' : `${selectedJudges.length}/${requiredAiCount} selected`}</p>
          {selectedJudgeRows.length > 0 ? <ul className="mt-3 flex flex-wrap gap-2">{selectedJudgeRows.map((judge, index) => (
            <li key={judge.judge_id} className="max-w-full break-words rounded-[var(--radius-control)] border border-border bg-card px-3 py-2 text-sm">
              {availablePanels[index] || `Panel ${existingAiCount + index + 1}`}: {judge.name}
            </li>
          ))}</ul> : null}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-border pt-5" aria-busy={assigning}>
          <Button type="button" variant="outline" onClick={onBack}>Back to submissions</Button>
          <Button type="button" onClick={onAssign} disabled={!canAssign || assigning}>
            {assigning ? 'Assigning judges' : requiredAiCount > 0 ? 'Assign judges and continue' : 'Continue to results'}
          </Button>
        </div>
      </AdminOperationsSection>
    </div>
  </AdminOperationsShell>
}
