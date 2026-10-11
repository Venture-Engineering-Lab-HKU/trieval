'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { CohortSelector } from '@/components/teams/cohort-selector'
import { PageLoader } from '@/components/layout/page-loader'
import { AdminOperationsHero, AdminOperationsSection, AdminOperationsShell, AdminOperationsStats } from '@/components/admin/admin-operations'
import { useComparisonGroups } from '@/lib/workspace/comparison/use-comparison-groups'
import { statusLabel, statusTone, formatPanelMode } from '@/lib/workspace/comparison/list-view'
import { CreateComparisonGroupModal } from './create-comparison-group-modal'

export function ComparisonGroupsScreen({checking, authorized}: {checking: boolean; authorized: boolean}) {
  const router = useRouter()
  const {
    loading,
    creating,
    groupName,
    selectedTrack,
    judgeAssignmentMode,
    selectedJudgeIds,
    queue,
    judges,
    groups,
    showCreateModal,
    cohortFilter,
    fileInputRef,
    trackJudges,
    queueSummary,
    groupSummary,
    createDisabled,
    handleFiles,
    updateQueueItem,
    removeQueueItem,
    clearQueue,
    toggleJudge,
    handleCreateGroup,
    setGroupName,
    setSelectedTrack,
    setJudgeAssignmentMode,
    setSelectedJudgeIds,
    setShowCreateModal,
    setCohortFilter,
  } = useComparisonGroups({ authorized, navigate: (url) => router.push(url) })
  if (checking) {
    return <PageLoader label="Opening review groups" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading review groups" />
  }
  return (
    <AdminOperationsShell maxWidthClassName="max-w-[1600px]">
      <AdminOperationsHero
        eyebrow="Admin batch review"
        title="Review groups"
        description="Batch-run pitch evaluations, control reviewer panels, and inspect readiness from one admin queue."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <CohortSelector
              value={cohortFilter}
              onChange={(id) => setCohortFilter(id)}
              placeholder="All Teams"
              includeAll
              className="w-44"
            />
            <Button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="h-12 w-full rounded-full bg-primary px-7 text-sm font-semibold text-success hover:bg-accent sm:w-fit"
            >
              Create group
            </Button>
          </div>
        }
      >
        <AdminOperationsStats
          items={[
            { label: 'Groups', value: groupSummary.total },
            { label: 'Submissions', value: groupSummary.totalSubmissions },
            { label: 'Running', value: groupSummary.runningGroups, tone: 'warning' },
            { label: 'Report ready', value: groupSummary.readyGroups, tone: 'success' },
          ]}
        />
      </AdminOperationsHero>

      <AdminOperationsSection
        title="Existing groups"
        description="Open a group to manage uploads, run evaluations, or inspect results."
        actions={
          <Badge
            variant="outline"
            className="w-fit rounded-full border-border bg-muted/40 px-4 py-2 font-semibold"
          >
            {groups.length} total
          </Badge>
        }
      >

          {groups.length === 0 ? (
            <div className="m-6 rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 p-10 text-center">
              <h3 className="text-2xl font-semibold">No review groups yet</h3>
              <p className="mx-auto mt-2 max-w-lg text-sm font-bold leading-6 text-muted-foreground">
                Create the first batch to start comparing pitch submissions.
              </p>
              <Button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="mt-5 h-11 rounded-full bg-primary px-7 text-sm font-semibold text-success hover:bg-accent"
              >
                Create group
              </Button>
            </div>
          ) : (
            <div className="space-y-2 p-5 md:p-6">
              {/* Column header row */}
              <div className="hidden px-5 pb-1 2xl:grid min-w-0 2xl:grid-cols-[minmax(0,1fr)_140px_220px_80px_80px_110px_120px] 2xl:gap-4">
                {['Group', 'Status', 'Track & panel', 'Submissions', 'Reports', 'Assessments', ''].map((col) => (
                  <div key={col} className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{col}</div>
                ))}
              </div>

              {groups.map((group) => (
                <article
                  key={group.group_id}
                  className="grid min-w-0 items-center gap-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 px-5 py-4 transition hover:border-primary 2xl:grid-cols-[minmax(0,1fr)_140px_220px_80px_80px_110px_120px] 2xl:gap-4"
                >
                  {/* Name + date */}
                  <div className="min-w-0">
                    <div className="break-words text-lg font-semibold">{group.name}</div>
                    <div className="mt-0.5 text-xs font-bold text-muted-foreground">
                      Created {new Date(group.created_at).toLocaleDateString()}
                    </div>
                  </div>

                  {/* Status */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground 2xl:hidden">Status</div>
                    <Badge variant="outline" className={`rounded-full px-3 py-1 font-semibold ${statusTone(group.status)}`}>
                      {statusLabel(group.status)}
                    </Badge>
                  </div>

                  {/* Track + panel */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground 2xl:hidden">Track & panel</div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline" className="rounded-full border-border bg-card px-3 py-1 font-semibold">
                        {group.track}
                      </Badge>
                      <Badge variant="secondary" className="rounded-full bg-success-surface px-3 py-1 font-semibold text-success">
                        {formatPanelMode(group.judge_assignment_mode)}
                      </Badge>
                    </div>
                  </div>

                  {/* Submissions */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground 2xl:hidden">Submissions</div>
                    <div className="text-xl font-semibold">{group.totals?.total_decks || 0}</div>
                  </div>

                  {/* Reports */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground 2xl:hidden">Reports</div>
                    <div className="text-xl font-semibold">{group.totals?.completed || 0}</div>
                  </div>

                  {/* Assessments */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground 2xl:hidden">Assessments</div>
                    <div className="text-xl font-semibold">{group.totals?.total_evaluations || 0}</div>
                  </div>

                  {/* Action */}
                  <div>
                    <Link href={`/admin/comparison-groups/${group.group_id}`}>
                      <Button
                        variant="outline"
                        className="h-10 w-full rounded-full border-border px-5 text-xs font-semibold shadow-none hover:border-primary hover:bg-card"
                      >
                        Open
                      </Button>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
      </AdminOperationsSection>

      {/* ── Create modal ── */}
      {showCreateModal && (
        <CreateComparisonGroupModal
          creating={creating}
          groupName={groupName}
          selectedTrack={selectedTrack}
          judgeAssignmentMode={judgeAssignmentMode}
          selectedJudgeIds={selectedJudgeIds}
          queue={queue}
          judges={judges}
          fileInputRef={fileInputRef}
          trackJudges={trackJudges}
          queueSummary={queueSummary}
          createDisabled={createDisabled}
          handleFiles={handleFiles}
          updateQueueItem={updateQueueItem}
          removeQueueItem={removeQueueItem}
          clearQueue={clearQueue}
          toggleJudge={toggleJudge}
          handleCreateGroup={handleCreateGroup}
          setGroupName={setGroupName}
          setSelectedTrack={setSelectedTrack}
          setJudgeAssignmentMode={setJudgeAssignmentMode}
          setSelectedJudgeIds={setSelectedJudgeIds}
          setShowCreateModal={setShowCreateModal}
        />
      )}
    </AdminOperationsShell>
  )
}
