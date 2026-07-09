'use client'

import {
  FileText,
  Loader2,
  ShieldCheck,
  SkipForward,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  AssistantArtifact,
  AssistantProposedAction,
  AssistantValidationResult,
} from '@/lib/evaluation-profile-assistant/types'
import type { EvaluationMetric } from '@/lib/types'

type ReviewQueuePanelProps = {
  artifact: AssistantArtifact | null
  actions: AssistantProposedAction[]
  validation: AssistantValidationResult | null
  canSave: boolean
  saving: boolean
  onAccept: (action?: AssistantProposedAction) => void
  onEdit: () => void
  onSkip: (action?: AssistantProposedAction) => void
  onReject: (action?: AssistantProposedAction) => void
}

function totalWeight(metrics: EvaluationMetric[]) {
  return metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
}

export function ReviewQueuePanel({
  artifact,
  actions,
  validation,
  canSave,
  saving,
  onAccept,
  onEdit,
  onSkip,
  onReject,
}: ReviewQueuePanelProps) {
  const profile = artifact?.type === 'profile_draft' ? artifact.profile : null
  const action = actions[0]
  if (!profile && !action) return null

  const actionTarget = action?.target || (profile ? 'evaluation_profile' : 'artifact')
  const createsFullProfile = actionTarget === 'evaluation_profile' || Boolean(profile)
  const validationTone = validation?.errors.length
    ? 'danger'
    : validation?.warnings.length
      ? 'warning'
      : 'success'

  return (
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.12)] bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
            <ShieldCheck className="size-4" />
            Human review
          </div>
          <h3 className="mt-2 text-xl font-black text-[#0e0f0c]">
            {action?.label || 'Review current draft'}
          </h3>
          <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">
            {action?.summary || 'Review the generated artifact before anything is saved.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReviewStatusPill label={actionTarget.replaceAll('_', ' ')} tone="neutral" />
          <ReviewStatusPill label={action?.requiresApproval === false ? 'optional approval' : 'approval required'} tone="warning" />
          {validation ? <ReviewStatusPill label={validation.status.replaceAll('_', ' ')} tone={validationTone} /> : null}
        </div>
      </div>

      {profile ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <ReviewStat label="Criteria" value={String(profile.metrics.length)} />
          <ReviewStat label="Judges" value={String(profile.judges.length)} />
          <ReviewStat label="Weight" value={`${totalWeight(profile.metrics)}%`} />
        </div>
      ) : null}

      {createsFullProfile ? (
        <div className="mt-4 rounded-[18px] border border-[#f2d48b] bg-[#fff7d8] px-4 py-3 text-sm font-semibold leading-6 text-[#5f4200]">
          This proposal creates a full profile: rubric, instructions, and judge group. Rubric-only and judge-only drafts need separate artifact support before they can be accepted independently.
        </div>
      ) : null}

      {profile ? (
        <div className="mt-4 grid gap-2">
          <ReviewList title="Criteria" items={profile.metrics.map((metric) => `${metric.name} (${metric.weight}%)`)} />
          <ReviewList title="Judges" items={profile.judges.map((judge) => judge.name)} />
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-[rgba(14,15,12,0.10)] pt-4">
        <Button type="button" variant="outline" onClick={() => onReject(action)} disabled={saving}>
          <X className="size-4" />
          Reject
        </Button>
        <Button type="button" variant="outline" onClick={() => onSkip(action)} disabled={saving}>
          <SkipForward className="size-4" />
          Skip
        </Button>
        <Button type="button" variant="secondary" onClick={onEdit} disabled={saving || !profile}>
          <FileText className="size-4" />
          Edit
        </Button>
        <Button type="button" onClick={() => onAccept(action)} disabled={saving || !canSave || !profile}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
          Accept
        </Button>
      </div>
    </section>
  )
}

function ReviewStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] bg-[#fbfcf8] px-4 py-3">
      <div className="text-[10px] font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <div className="mt-1 text-lg font-black text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function ReviewList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-[16px] bg-[#fbfcf8] px-4 py-3">
      <div className="text-[10px] font-black uppercase tracking-wide text-[#454745]">{title}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <ReviewStatusPill key={item} label={item} tone="neutral" />
        ))}
      </div>
    </div>
  )
}

function ReviewStatusPill({
  label,
  tone,
}: {
  label: string
  tone: 'neutral' | 'success' | 'warning' | 'danger'
}) {
  return (
    <span
      className={[
        'inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[10px] font-black uppercase',
        tone === 'success' ? 'bg-[#e2f6d5] text-[#163300]' : '',
        tone === 'warning' ? 'bg-[#fff3cf] text-[#6a4a00]' : '',
        tone === 'danger' ? 'bg-[#ffe4e1] text-[#7a241f]' : '',
        tone === 'neutral' ? 'bg-white text-[#454745]' : '',
      ].filter(Boolean).join(' ')}
    >
      {label}
    </span>
  )
}
