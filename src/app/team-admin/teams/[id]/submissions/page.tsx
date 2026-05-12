'use client'

import Link from 'next/link'
import { useEffect, useMemo } from 'react'
import { Mail } from 'lucide-react'
import { formatVersionName } from '@/lib/versions/version-format'
import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import {
  EmptyState,
  ExportCsvButton,
  MetricTile,
  Panel,
  SectionHeader,
  StatePill,
  TeamDetailShell,
  TeamNotFound,
  deckMaterialLabel,
  deckTeamName,
  formatDate,
  formatScore,
  pitchVideoStatus,
  reviewModeLabel,
  submissionStatusLabel,
  submissionStatusTone,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

export default function TeamSubmissionsPage() {
  const { cohort, cohortLoading, submissions, submissionsLoading, members, loadSubmissions, loadMembers } = useTeamWorkspace()

  useEffect(() => {
    void loadSubmissions()
    void loadMembers()
  }, [loadMembers, loadSubmissions])

  const summary = useMemo(() => {
    const reportReady = submissions.filter((deck) => deck.status === 'completed' || typeof deck.average_score === 'number').length
    const assigned = submissions.filter((deck) => deck.status === 'assigned').length
    const evaluating = submissions.filter((deck) => deck.status === 'evaluating').length
    const missingVideos = submissions.filter((deck) => pitchVideoStatus(deck) === 'missing').length
    const failed = submissions.filter((deck) => deck.status === 'failed').length
    return { total: submissions.length, reportReady, assigned, evaluating, missingVideos, failed }
  }, [submissions])

  const entrepreneurEmails = useMemo(() => (
    members
      .filter((member) => member.role === 'entrepreneur')
      .map((member) => member.profiles?.email)
      .filter((email): email is string => Boolean(email))
  ), [members])

  const missingUrlMailto = useMemo(() => {
    if (!cohort || summary.missingVideos === 0 || entrepreneurEmails.length === 0) return null
    const subject = encodeURIComponent(`Pitch video URL needed for ${cohort.name}`)
    const body = encodeURIComponent([
      `Hello,`,
      ``,
      `Please submit the YouTube URL for your pitch video for ${cohort.name}.`,
      `We are missing pitch video URLs for ${summary.missingVideos} submission${summary.missingVideos === 1 ? '' : 's'}.`,
      ``,
      `Thank you.`,
    ].join('\n'))
    return `mailto:${entrepreneurEmails.join(',')}?subject=${subject}&body=${body}`
  }, [cohort, entrepreneurEmails, summary.missingVideos])

  if (cohortLoading) return <PageLoader label="Loading submissions" />
  if (!cohort) return <TeamNotFound />

  return (
    <TeamDetailShell
      cohort={cohort}
      active="submissions"
      actions={
        <>
          {missingUrlMailto ? (
            <Button asChild>
              <a href={missingUrlMailto}>
                <Mail className="size-4" />
                Email missing URLs
              </a>
            </Button>
          ) : null}
          <ExportCsvButton cohortId={cohort.cohort_id} />
        </>
      }
    >
      <SectionHeader
        title="Submissions"
        description="Deck files, pitch video coverage, evaluation status, and report availability."
      />
      {submissionsLoading && submissions.length === 0 ? <EmptyState message="Loading submissions..." /> : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <MetricTile label="Submitted" value={summary.total} detail="Deck rows" tone="accent" />
        <MetricTile label="Video missing" value={summary.missingVideos} detail="Pitch URL not attached" />
        <MetricTile label="Assigned" value={summary.assigned} detail="Waiting evaluation" />
        <MetricTile label="Evaluating" value={summary.evaluating} detail="In progress" />
        <MetricTile label="Reports" value={summary.reportReady} detail="Report available" />
        <MetricTile label="Failed" value={summary.failed} detail="Needs attention" />
      </section>

      <Panel>
        {submissions.length === 0 ? (
          <EmptyState message="No submissions yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-separate border-spacing-y-2">
              <thead>
                <tr className="text-left text-[11px] font-black uppercase text-[#454745]">
                  <th className="px-3 py-1">Team</th>
                  <th className="px-3 py-1">Material</th>
                  <th className="px-3 py-1">Pitch video</th>
                  <th className="px-3 py-1">Review status</th>
                  <th className="px-3 py-1">Mode</th>
                  <th className="px-3 py-1">Report</th>
                  <th className="px-3 py-1">Action</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((deck) => {
                  const videoSubmitted = pitchVideoStatus(deck) === 'submitted'
                  const hasReport = deck.status === 'completed' || typeof deck.average_score === 'number'

                  return (
                    <tr key={deck.deck_id} className="bg-[#fbfcf8] text-sm font-bold">
                      <td className="rounded-l-[16px] px-3 py-3 font-black">{deckTeamName(deck)}</td>
                      <td className="px-3 py-3">
                        {deckMaterialLabel(deck)}
                        <span className="block text-xs font-semibold text-[#454745]">
                          {formatVersionName(deck.branch_name, deck.branch_order)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {videoSubmitted && deck.pitch_video_url ? (
                          <a href={deck.pitch_video_url} target="_blank" rel="noreferrer" className="font-black text-[#163300] hover:text-[#0e0f0c]">
                            Submitted
                          </a>
                        ) : (
                          <StatePill tone={videoSubmitted ? 'good' : 'warn'}>{videoSubmitted ? 'Submitted' : 'Missing'}</StatePill>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatePill tone={submissionStatusTone(deck.status)}>{submissionStatusLabel(deck.status)}</StatePill>
                      </td>
                      <td className="px-3 py-3">{reviewModeLabel(deck.requested_evaluation_mode)}</td>
                      <td className="px-3 py-3">
                        {typeof deck.average_score === 'number'
                          ? `${formatScore(deck.average_score)} / ${deck.scale_max ?? 10}`
                          : '-'}
                        {deck.evaluation_count ? (
                          <span className="block text-xs font-semibold text-[#454745]">{deck.evaluation_count} evaluations</span>
                        ) : null}
                      </td>
                      <td className="rounded-r-[16px] px-3 py-3">
                        <div className="flex flex-wrap gap-3">
                          {deck.file_url ? (
                            <a href={deck.file_url} target="_blank" rel="noreferrer" className="font-black text-[#163300] hover:text-[#0e0f0c]">
                              Open deck
                            </a>
                          ) : null}
                          {hasReport ? (
                            <Link href={`/admin/decks/${deck.deck_id}/results`} className="font-black text-[#163300] hover:text-[#0e0f0c]">
                              Open report
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {submissions.length > 0 ? (
        <p className="text-xs font-semibold text-[#454745]">
          Last updated from submission and report records on {formatDate(new Date().toISOString())}.
        </p>
      ) : null}
    </TeamDetailShell>
  )
}
