'use client'

import { useId, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatJudgeDisplayName, formatJudgeSubtitle } from '@/lib/evaluation/judge-utils'

type JudgeDisplay = {
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  persona_type?: string | null
  source?: string
  personality?: string | null
  investment_strategy?: string | null
  expertise?: string | null
  years_in_vc?: number | null
}

// Caller owns selection limits and reviewer identity; this view grants no access.
export function SubmissionJudgeCard({
  judge, selected, disabled, showCustomBadge = false, expertiseLimit = 3, showInvestmentStrategy = true, tags: suppliedTags, badge, facts, onToggle,
}: {
  judge: JudgeDisplay
  selected: boolean
  disabled: boolean
  showCustomBadge?: boolean
  expertiseLimit?: number
  showInvestmentStrategy?: boolean
  tags?: string[]
  badge?: ReactNode
  facts?: Array<{ label: string; value: ReactNode }>
  onToggle: () => void
}) {
  const descriptionId = useId()
  const describedBy = [badge ? `${descriptionId}-badge` : null, facts?.length ? `${descriptionId}-facts` : null].filter(Boolean).join(' ') || undefined
  const tags = suppliedTags ?? (judge.expertise
    ? judge.expertise.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, expertiseLimit)
    : [])
  return (
    <Button type="button" variant="outline"
      aria-label={`Select judge ${formatJudgeDisplayName(judge)}`}
      aria-describedby={describedBy}
      aria-pressed={selected} disabled={disabled} onClick={onToggle}
      className={`h-auto min-h-11 max-w-full flex-col items-stretch whitespace-normal break-words p-4 text-left ${selected ? 'border-primary bg-success-surface text-success hover:bg-success-surface' : 'bg-muted/40'}`}>
      <span className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block text-base font-semibold">{formatJudgeDisplayName(judge)}</span>
          <span className="mt-1 block text-sm font-normal">{formatJudgeSubtitle(judge)}</span>
        </span>
        <span className="flex max-w-full flex-wrap items-center gap-2">
          {badge ? <span id={`${descriptionId}-badge`} className="rounded-full bg-card px-2 py-1 text-xs text-card-foreground">{badge}</span> : null}
          {showCustomBadge && judge.source === 'custom' ? (
            <span className="rounded-full bg-success-surface px-2 py-1 text-xs">Custom</span>
          ) : null}
          {selected ? <CheckCircle2 className="size-5" aria-hidden="true" /> : null}
        </span>
      </span>
      {judge.personality ? (
        <span className="mt-2 text-sm font-normal">
          {judge.personality}{judge.years_in_vc ? ` · ${judge.years_in_vc}yr VC` : ''}
        </span>
      ) : null}
      {showInvestmentStrategy && judge.investment_strategy ? <span className="mt-1 text-sm font-normal italic">{judge.investment_strategy}</span> : null}
      {tags.length ? (
        <span className="mt-3 flex flex-wrap gap-2">
          {tags.map(tag => <span key={tag} className="rounded-full bg-card px-2 py-1 text-xs text-card-foreground">{tag}</span>)}
        </span>
      ) : null}
      {facts?.length ? <span id={`${descriptionId}-facts`} className="mt-3 grid grid-cols-3 gap-2">
        {facts.map(fact => <span key={fact.label} className="min-w-0 rounded-[var(--radius-control)] bg-card p-2 text-card-foreground">
          <span className="block break-words text-xs font-normal text-muted-foreground">{fact.label}</span>
          <span className="mt-1 block break-words text-sm font-semibold">{fact.value}</span>
        </span>)}
      </span> : null}
    </Button>
  )
}
