'use client'

import { use, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageLoader } from '@/components/layout/page-loader'
import { supabase } from '@/lib/supabase'
import { sortJudgesById } from '@/lib/evaluation/judge-utils'
import { formatVersionName, formatVersionStatus } from '@/lib/versions/version-format'
import type { Deck, Judge } from '@/lib/types'
import { useRequireRole } from '@/hooks/use-require-role'

interface DeckWithTeam extends Deck {
  teams: { team_name: string }
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
}

const PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const
const TARGET_TOTAL_EVALUATIONS = 3

type AssignmentSummaryRow = {
  assignment_id: string
  assignment_type?: 'ai' | 'human' | null
  judge_id?: string | null
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
}

function formatReviewMode(mode?: 'ai' | 'human' | 'hybrid' | null): string {
  switch (mode) {
    case 'human':
      return 'Human review'
    case 'hybrid':
      return 'AI and human review'
    case 'ai':
    default:
      return 'AI evaluation'
  }
}

function getJudgeSubtitle(judge: Judge): string {
  const parts = [judge.title, judge.firm].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : 'Reviewer persona'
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

export default function AssignPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [judges, setJudges] = useState<Judge[]>([])
  const [selectedJudges, setSelectedJudges] = useState<string[]>([])
  const [requiredAiCount, setRequiredAiCount] = useState(TARGET_TOTAL_EVALUATIONS)
  const [existingAiCount, setExistingAiCount] = useState(0)
  const [existingHumanCount, setExistingHumanCount] = useState(0)
  const [availablePanels, setAvailablePanels] = useState<string[]>([...PANEL_NAMES])
  const [assigning, setAssigning] = useState(false)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  const selectedJudgeRows = useMemo(
    () => selectedJudges
      .map((judgeId) => judges.find((judge) => judge.judge_id === judgeId))
      .filter((judge): judge is Judge => Boolean(judge)),
    [judges, selectedJudges]
  )

  const versionLabel = deck ? formatVersionName(deck.branch_name, deck.branch_order) : 'Initial pitch'
  const reviewModeLabel = deck ? formatReviewMode(deck.requested_evaluation_mode) : 'AI evaluation'
  const statusLabel = deck ? formatVersionStatus(deck.status) : 'Ready'
  const canAssign = requiredAiCount === 0 || selectedJudges.length === requiredAiCount

  useEffect(() => {
    if (!authorized) return
    void fetchDeckAndJudges()
  }, [authorized, resolvedParams.id])

  const fetchDeckAndJudges = async () => {
    setLoading(true)

    try {
      const { data: deckData, error: deckError } = await supabase
        .from('decks')
        .select(`
          *,
          teams (
            team_name
          )
        `)
        .eq('deck_id', resolvedParams.id)
        .single()

      if (deckError || !deckData) {
        throw new Error('Deck not found')
      }

      setDeck(deckData as DeckWithTeam)

      const { data: existingAssignments, error: assignmentsError } = await supabase
        .from('assignments')
        .select('assignment_id, assignment_type, judge_id, panel_name, status')
        .eq('deck_id', resolvedParams.id)

      if (assignmentsError) {
        throw new Error('Failed to fetch existing assignments')
      }

      const activeAssignments = ((existingAssignments || []) as AssignmentSummaryRow[]).filter(
        (assignment) => assignment.status !== 'failed'
      )
      const aiAssignments = activeAssignments.filter(
        (assignment) => (assignment.assignment_type || 'ai') === 'ai'
      )
      const humanAssignments = activeAssignments.filter(
        (assignment) => assignment.assignment_type === 'human'
      )
      const existingAiJudgeIds = aiAssignments
        .map((assignment) => assignment.judge_id)
        .filter((id): id is string => Boolean(id))

      const usedPanels = new Set(
        aiAssignments
          .map((assignment) => assignment.panel_name)
          .filter((name): name is string => Boolean(name))
      )
      const remainingPanels = PANEL_NAMES.filter((panel) => !usedPanels.has(panel))

      setExistingAiCount(aiAssignments.length)
      setExistingHumanCount(humanAssignments.length)
      setAvailablePanels(remainingPanels)
      setRequiredAiCount(
        Math.max(
          0,
          TARGET_TOTAL_EVALUATIONS - aiAssignments.length - humanAssignments.length
        )
      )
      setSelectedJudges([])

      const { data: judgesData, error: judgesError } = await supabase
        .from('judges')
        .select('*')
        .order('current_workload', { ascending: true })

      if (judgesError) {
        throw new Error('Failed to fetch judges')
      }

      const { data: conflictingAssignments } = await supabase
        .from('assignments')
        .select(`
          judge_id,
          decks!inner (
            team_id,
            version
          )
        `)
        .eq('decks.team_id', deckData.team_id)
        .neq('decks.version', deckData.version)

      const conflictingJudges = conflictingAssignments?.map((assignment) => assignment.judge_id) || []
      const availableJudges = ((judgesData || []) as Judge[]).filter(
        (judge) =>
          !conflictingJudges.includes(judge.judge_id) &&
          !existingAiJudgeIds.includes(judge.judge_id)
      )

      setJudges(sortJudgesById(availableJudges))
    } catch (error) {
      console.error('Error fetching data:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to load judge setup')
    } finally {
      setLoading(false)
    }
  }

  const autoAssignJudges = () => {
    if (requiredAiCount === 0) {
      setSelectedJudges([])
      toast.message('This version already has enough reviewers')
      return
    }

    if (judges.length < requiredAiCount) {
      toast.error('Not enough available judges for this panel')
      return
    }

    const sortedJudges = [...judges].sort((a, b) => a.current_workload - b.current_workload)
    const selected = sortedJudges.slice(0, requiredAiCount).map((judge) => judge.judge_id)
    setSelectedJudges(selected)
  }

  const handleJudgeToggle = (judgeId: string) => {
    if (requiredAiCount === 0) return

    setSelectedJudges((previous) => {
      if (previous.includes(judgeId)) {
        return previous.filter((id) => id !== judgeId)
      }

      if (previous.length >= requiredAiCount) {
        toast.error(`Choose exactly ${requiredAiCount} judge${requiredAiCount === 1 ? '' : 's'}`)
        return previous
      }

      return [...previous, judgeId]
    })
  }

  const handleAssign = async () => {
    if (requiredAiCount === 0) {
      router.push(`/admin/decks/${resolvedParams.id}/results`)
      return
    }

    if (selectedJudges.length !== requiredAiCount) {
      toast.error(`Choose exactly ${requiredAiCount} judge${requiredAiCount === 1 ? '' : 's'}`)
      return
    }

    setAssigning(true)

    try {
      const assignments = selectedJudges.map((judgeId, index) => ({
        deck_id: resolvedParams.id,
        judge_id: judgeId,
        panel_name: availablePanels[index] || `Panel ${existingAiCount + index + 1}`,
        status: 'pending',
      }))

      const { error: assignError } = await supabase
        .from('assignments')
        .insert(assignments)

      if (assignError) {
        throw new Error(assignError.message || 'Failed to create assignments')
      }

      for (const judgeId of selectedJudges) {
        const selectedJudge = judges.find((judge) => judge.judge_id === judgeId)
        const nextWorkload = (selectedJudge?.current_workload || 0) + 1

        const { error: workloadError } = await supabase
          .from('judges')
          .update({ current_workload: nextWorkload })
          .eq('judge_id', judgeId)

        if (workloadError) {
          console.error(`Failed to update workload for judge ${judgeId}:`, workloadError)
        }
      }

      await supabase
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', resolvedParams.id)

      toast.success('Judges assigned')
      router.push(`/admin/decks/${resolvedParams.id}/results`)
    } catch (error) {
      console.error('Assignment error:', error)
      const message = error instanceof Error ? error.message : 'Failed to assign judges'
      toast.error(message)
    } finally {
      setAssigning(false)
    }
  }

  if (checking) {
    return <PageLoader label="Checking access" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading judge setup" />
  }

  if (!deck) {
    return (
      <div className="min-h-[calc(100vh-72px)] bg-[#fbfcf8] px-6 py-10 text-[#0e0f0c] sm:px-8 lg:px-12">
        <div className="mx-auto max-w-[1720px] rounded-[32px] border border-[#d9ddd2] bg-white p-10">
          <h1 className="text-4xl font-black">Submission not found</h1>
          <p className="mt-3 max-w-2xl text-base font-bold text-[#4b4d49]">
            The uploaded file may have been removed or you may not have access to assign reviewers.
          </p>
          <Button className="mt-8 rounded-full bg-[#0e0f0c] px-7 py-6 text-base font-black text-white hover:bg-[#20221d]" onClick={() => router.push('/admin/submissions')}>
            Back to submissions
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[calc(100vh-72px)] bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
      <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.86fr)_minmax(720px,1.14fr)]">
        <section className="flex min-h-[680px] flex-col justify-between rounded-[36px] bg-[#0e0f0c] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)]">
          <div>
            <p className="text-sm font-black text-[#9fe870]">Admin judge setup</p>
            <h1 className="mt-8 max-w-[720px] text-5xl font-black leading-[0.95] md:text-6xl">
              Assign the evaluation panel.
            </h1>
            <p className="mt-6 max-w-[620px] text-lg font-bold leading-8 text-white/65">
              Choose the reviewers who will score this version. Admins can balance workload, avoid duplicate judge coverage, and send the file to results when the panel is ready.
            </p>
          </div>

          <div className="space-y-3">
            {[
              ['1. Submission', `${deck.teams.team_name} is ready for judge setup.`],
              ['2. Panel', requiredAiCount > 0 ? `Choose ${requiredAiCount} judge${requiredAiCount === 1 ? '' : 's'} for this run.` : 'The required panel is already covered.'],
              ['3. Results', 'Continue to generate or view the evaluation report.'],
            ].map(([title, copy]) => (
              <div key={title} className="rounded-[20px] border border-white/12 bg-white/[0.03] p-5">
                <div className="text-base font-black">{title}</div>
                <p className="mt-2 text-sm font-bold leading-6 text-white/55">{copy}</p>
              </div>
            ))}
          </div>
        </section>

        <Card className="rounded-[36px] border-[#d9ddd2] bg-white shadow-none">
          <CardContent className="p-7 md:p-10 xl:p-12">
            <div className="flex flex-col gap-6 border-b border-[#d9ddd2] pb-8 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full border border-[#d9ddd2] bg-white px-4 py-2 text-sm font-black">
                    {versionLabel}
                  </span>
                  <span className="rounded-full border border-[#d9ddd2] bg-white px-4 py-2 text-sm font-black">
                    {statusLabel}
                  </span>
                </div>
                <h2 className="mt-5 text-4xl font-black tracking-normal md:text-5xl">
                  Set up judges
                </h2>
                <p className="mt-3 max-w-3xl text-base font-bold leading-7 text-[#4b4d49]">
                  {deck.teams.team_name} uses {reviewModeLabel.toLowerCase()}. Pick the exact judge panel or let the system fill the open seats by lowest workload.
                </p>
              </div>

              <div className="grid min-w-[280px] grid-cols-2 gap-3">
                <div className="rounded-[22px] bg-[#f7f8f4] p-4">
                  <div className="text-xs font-black uppercase text-[#5a5d57]">AI judges</div>
                  <div className="mt-2 text-3xl font-black">{existingAiCount}</div>
                </div>
                <div className="rounded-[22px] bg-[#f7f8f4] p-4">
                  <div className="text-xs font-black uppercase text-[#5a5d57]">Human reviews</div>
                  <div className="mt-2 text-3xl font-black">{existingHumanCount}</div>
                </div>
                <div className="col-span-2 rounded-[22px] bg-[#dff4d2] p-4">
                  <div className="text-xs font-black uppercase text-[#25450f]">Needed now</div>
                  <div className="mt-2 text-3xl font-black">{requiredAiCount}</div>
                </div>
              </div>
            </div>

            {requiredAiCount === 0 ? (
              <div className="mt-8 rounded-[28px] bg-[#dff4d2] p-6">
                <h3 className="text-2xl font-black">Panel is already covered</h3>
                <p className="mt-2 max-w-3xl text-base font-bold leading-7 text-[#2c431d]">
                  This version already has enough assigned reviewers. Continue to the results screen to generate or inspect the report.
                </p>
              </div>
            ) : (
              <div className="mt-8">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <h3 className="text-2xl font-black">Choose reviewers</h3>
                    <p className="mt-1 text-sm font-bold text-[#4b4d49]">
                      Select {requiredAiCount} judge{requiredAiCount === 1 ? '' : 's'} for this evaluation.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={autoAssignJudges}
                    className="h-12 rounded-full border-[#d9ddd2] px-6 text-sm font-black shadow-sm"
                  >
                    Auto-select judges
                  </Button>
                </div>

                {judges.length === 0 ? (
                  <div className="mt-6 rounded-[28px] border border-[#d9ddd2] bg-[#f7f8f4] p-8">
                    <h4 className="text-2xl font-black">No available judges</h4>
                    <p className="mt-2 max-w-3xl text-base font-bold leading-7 text-[#4b4d49]">
                      All compatible judges are already used for this team or no judge records exist. Add or update judges before assigning this version.
                    </p>
                  </div>
                ) : (
                  <div className="mt-6 grid gap-4 md:grid-cols-2">
                    {judges.map((judge) => {
                      const selected = selectedJudges.includes(judge.judge_id)
                      const disabled = !selected && selectedJudges.length >= requiredAiCount
                      const focusTags = getJudgeFocus(judge)

                      return (
                        <button
                          key={judge.judge_id}
                          type="button"
                          disabled={disabled}
                          onClick={() => handleJudgeToggle(judge.judge_id)}
                          className={[
                            'min-h-[220px] rounded-[28px] border p-5 text-left transition',
                            selected
                              ? 'border-[#25450f] bg-[#9fe870] text-[#0e0f0c]'
                              : 'border-[#d9ddd2] bg-[#fbfcf8] text-[#0e0f0c] hover:border-[#aeb5a8]',
                            disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
                          ].join(' ')}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <h4 className="text-2xl font-black">{judge.name}</h4>
                              <p className="mt-1 text-sm font-black text-[#454745]">
                                {getJudgeSubtitle(judge)}
                              </p>
                            </div>
                            <span className="rounded-full bg-white px-4 py-2 text-sm font-black">
                              {selected ? 'Selected' : getWorkloadLabel(judge.current_workload)}
                            </span>
                          </div>

                          <p className="mt-5 line-clamp-3 text-sm font-bold leading-6 text-[#454745]">
                            {judge.personality || judge.investment_strategy || 'Balanced reviewer for early-stage pitch evaluation.'}
                          </p>

                          <div className="mt-5 flex flex-wrap gap-2">
                            {focusTags.map((tag) => (
                              <span key={tag} className="rounded-full border border-black/10 bg-white/75 px-3 py-1 text-xs font-black">
                                {tag}
                              </span>
                            ))}
                          </div>

                          <div className="mt-5 grid grid-cols-3 gap-2">
                            <div className="rounded-[16px] bg-white/75 p-3">
                              <div className="text-[11px] font-black uppercase text-[#5a5d57]">Strict</div>
                              <div className="mt-1 text-xl font-black">{judge.traits?.strictness ?? 3}/5</div>
                            </div>
                            <div className="rounded-[16px] bg-white/75 p-3">
                              <div className="text-[11px] font-black uppercase text-[#5a5d57]">Risk</div>
                              <div className="mt-1 text-xl font-black">{judge.traits?.risk_tolerance ?? 3}/5</div>
                            </div>
                            <div className="rounded-[16px] bg-white/75 p-3">
                              <div className="text-[11px] font-black uppercase text-[#5a5d57]">Queue</div>
                              <div className="mt-1 text-xl font-black">{judge.current_workload}</div>
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="mt-8 rounded-[28px] bg-[#f7f8f4] p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="text-sm font-black uppercase text-[#5a5d57]">Selected panel</div>
                  <div className="mt-2 text-2xl font-black">
                    {requiredAiCount === 0
                      ? 'No new judges needed'
                      : `${selectedJudges.length}/${requiredAiCount} selected`}
                  </div>
                </div>

                {selectedJudgeRows.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {selectedJudgeRows.map((judge, panelIndex) => (
                      <span key={judge.judge_id} className="rounded-full bg-white px-4 py-2 text-sm font-black">
                        {availablePanels[panelIndex] || `Panel ${existingAiCount + panelIndex + 1}`}: {judge.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-3 border-t border-[#d9ddd2] pt-8 sm:flex-row sm:items-center sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-full border-[#d9ddd2] px-7 text-base font-black shadow-sm"
                onClick={() => router.push('/admin/submissions')}
              >
                Back to submissions
              </Button>
              <Button
                type="button"
                onClick={handleAssign}
                disabled={!canAssign || assigning}
                className="h-12 rounded-full bg-[#9fe870] px-8 text-base font-black text-[#123300] hover:bg-[#8bdd60]"
              >
                {assigning ? 'Assigning judges' : requiredAiCount > 0 ? 'Assign judges and continue' : 'Continue to results'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
