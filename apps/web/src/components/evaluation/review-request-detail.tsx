'use client'

import type { ReactNode } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ReviewStatusPill } from '@/components/evaluation/review-status-pill'
import { PageFrame } from '@/components/layout/page-frame'
import { MaterialLink } from '@/components/submissions/material-link'

export type ReviewRequestAssignmentItem = {
  id: string
  name: string
  email?: string
  panel: string
  assignedAt: string
  status: string
}

export type ReviewRequestApprovalItem = {
  id: string
  name: string
  email?: string
  requestedAt: string
}

export function ReviewRequestDetail({ title, status, version, mode, requestedLabel, notes, fileUrl, position, total,
  assignments, approvals, approvalUnavailable, evaluatorUnavailable, assignmentState, decidingRequestId, onBack, onPrevious, onNext, onAssign, onApprove, onReject,
  onRetryAssignments, onRetryApprovals, assignmentForm,
}: {
  title: string
  status: string
  version: string
  mode: string
  requestedLabel?: string
  notes?: string | null
  fileUrl?: string | null
  position: number
  total: number
  assignments: ReviewRequestAssignmentItem[]
  approvals: ReviewRequestApprovalItem[]
  approvalUnavailable: boolean
  evaluatorUnavailable?: boolean
  assignmentState: 'loading' | 'unavailable' | 'ready'
  decidingRequestId: string | null
  onBack: () => void
  onPrevious: () => void
  onNext: () => void
  onAssign: () => void
  onApprove: (id: string) => void
  onReject: (id: string) => void
  onRetryAssignments: () => void
  onRetryApprovals: () => void
  assignmentForm?: ReactNode
}) {
  return (
    <PageFrame width="wide" className="xl:h-[100dvh] xl:overflow-hidden" contentClassName="@container min-w-0 space-y-4 xl:grid xl:h-full xl:grid-rows-[auto_minmax(0,1fr)] xl:gap-4 xl:space-y-0">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2">
          <Button type="button" variant="ghost" size="icon" className="-ml-2 mt-0.5 shrink-0" onClick={onBack} aria-label="Back to review requests"><ArrowLeft className="size-4" /></Button>
          <div className="min-w-0">
          <h1 className="text-[1.875rem] font-black leading-9 tracking-[-0.04em]">{title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] font-medium text-muted-foreground">
            <strong className="capitalize text-foreground">{status.replaceAll('_', ' ')}</strong>
            <span>{version}</span><span>{mode}</span>{requestedLabel ? <span>{requestedLabel}</span> : null}
          </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-[var(--radius-control)] border border-border bg-card p-0.5">
            <Button type="button" variant="ghost" size="icon-sm" onClick={onPrevious} disabled={total < 2} aria-label="Previous review request"><ChevronLeft className="size-4" /></Button>
            <span className="px-2 text-[0.6875rem] font-semibold tabular-nums">{position} of {total}</span>
            <Button type="button" variant="ghost" size="icon-sm" onClick={onNext} disabled={total < 2} aria-label="Next review request"><ChevronRight className="size-4" /></Button>
          </div>
          {fileUrl ? <Button asChild variant="outline"><MaterialLink fileUrl={fileUrl} target="_blank" rel="noreferrer">Open PDF <ExternalLink className="size-3.5" /></MaterialLink></Button> : null}
          <Button type="button" data-open-assignment="true" onClick={onAssign}><Plus className="size-4" />Assign evaluator</Button>
        </div>
      </header>

      {evaluatorUnavailable ? <p role="status" className="rounded-[var(--radius-control)] border border-warning bg-warning/20 px-3 py-2 text-xs font-semibold text-warning-foreground">Evaluator list unavailable. Existing assignments are still shown, but new evaluators cannot be selected until the list reloads.</p> : null}

      <div className="grid min-h-0 min-w-0 gap-4 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(24rem,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <section className="min-h-[9.75rem] rounded-[var(--radius-panel)] border border-border bg-card px-[1.375rem] py-5">
            <h2 className="text-base font-black">Request notes</h2>
            <p className="mt-4 text-base font-semibold leading-6 text-foreground">{notes?.trim() || 'No request notes were provided.'}</p>
          </section>

          <section className="min-h-0 flex-1 rounded-[var(--radius-panel)] border border-border bg-card px-[1.375rem] py-5">
            <div className="flex items-center justify-between gap-3">
              <div><h2 className="text-base font-black">Assignments</h2><p className="mt-1 text-xs font-semibold text-muted-foreground">Evaluators with access to this submission.</p></div>
              <Button type="button" variant="outline" onClick={onAssign}>Add evaluator</Button>
            </div>
            <div className="mt-3 divide-y divide-border">
              {assignmentState === 'loading' ? <p className="py-5 text-sm text-muted-foreground">Loading assignments…</p> : null}
              {assignmentState === 'unavailable' ? <div className="flex flex-wrap items-center justify-between gap-3 py-5"><p className="text-sm text-muted-foreground">Assignments could not be loaded.</p><Button type="button" variant="outline" size="sm" onClick={onRetryAssignments}>Retry</Button></div> : null}
              {assignmentState === 'ready' && assignments.length === 0 ? <p className="py-5 text-sm text-muted-foreground">No human assignments yet.</p> : null}
              {assignmentState === 'ready' ? assignments.map((assignment) => (
                <article key={assignment.id} className="grid min-w-0 gap-3 py-3 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto_auto] sm:items-center">
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-muted text-[0.6875rem] font-black">{assignment.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span>
                  <div className="min-w-0"><h3 className="text-sm font-bold">{assignment.name}</h3>{assignment.email ? <p className="mt-0.5 break-all text-xs font-semibold text-muted-foreground">{assignment.email}</p> : null}</div>
                  <p className="text-xs font-semibold text-muted-foreground">{assignment.panel}<br />Assigned {assignment.assignedAt}</p>
                  <ReviewStatusPill status={assignment.status} />
                </article>
              )) : null}
            </div>
          </section>
        </div>

        <section className="min-h-0 min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-[1.375rem] py-5">
          <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-black">Pending approvals</h2><p className="mt-3 max-w-xs text-xs font-semibold leading-5 text-muted-foreground">Evaluators asking to review this submission. A team owner decides.</p></div><span className="text-xs font-semibold">{approvals.length} waiting</span></div>
          {approvalUnavailable ? <div className="mt-4"><p className="text-sm text-muted-foreground">Approval requests could not be loaded.</p><Button type="button" variant="outline" size="sm" className="mt-3" onClick={onRetryApprovals}>Retry</Button></div> : null}
          {!approvalUnavailable && approvals.length === 0 ? <p className="mt-5 text-sm text-muted-foreground">No pending requests for this submission.</p> : null}
          <div className="mt-3 divide-y divide-border">
            {approvals.map((approval) => (
              <article key={approval.id} className="grid gap-3 py-4 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:items-center">
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-muted text-[0.6875rem] font-black">{approval.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span>
                <div className="min-w-0"><h3 className="text-sm font-bold">{approval.name}</h3>{approval.email ? <p className="mt-0.5 break-all text-xs font-semibold text-muted-foreground">{approval.email}</p> : null}<p className="mt-1 text-xs font-semibold text-muted-foreground">Asked {approval.requestedAt}</p></div>
                <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={decidingRequestId === approval.id} onClick={() => onReject(approval.id)}>Reject</Button><Button type="button" disabled={decidingRequestId === approval.id} onClick={() => onApprove(approval.id)}>Approve</Button></div>
              </article>
            ))}
          </div>
        </section>
      </div>
      {assignmentForm}
    </PageFrame>
  )
}
