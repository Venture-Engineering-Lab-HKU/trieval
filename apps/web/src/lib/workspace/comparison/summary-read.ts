import type { AdminDeckEvaluationSummary } from '@/lib/evaluation/reports/summary-read'
import { asOne as asSingle } from '@/lib/evaluation/reports/relations'
import { normalizeComparisonTrack, resolveJudgeComparisonTracks } from '@/lib/workspace/comparison-track'
import { normalizeComparisonGroupJudgeAssignmentMode } from './config'
import type {
  ComparisonGroupRow,
  ComparisonGroupJudgeRow,
  ComparisonGroupSummary,
  ComparisonDeckSummary,
  DeckRow,
  EvaluationRow,
  VideoAnalysisRow,
} from './summary-contracts'

function safeNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function comparisonSummaryJudges(groupJudges: ComparisonGroupJudgeRow[] | null) {
  const judges = (groupJudges || []).map((row) => {
    const judge = asSingle(row.judges)
    const resolvedTracks = resolveJudgeComparisonTracks({
      comparison_tracks: judge?.comparison_tracks,
      expertise: judge?.expertise,
      traits: judge?.traits,
    })
    return {
      judge_id: row.judge_id,
      panel_name: row.panel_name,
      position: row.position,
      name: judge?.name || row.judge_id,
      current_workload: safeNumber(judge?.current_workload),
      title: judge?.title || '',
      firm: judge?.firm || '',
      expertise: judge?.expertise || '',
      years_in_vc: safeNumber(judge?.years_in_vc),
      comparison_tracks: resolvedTracks,
    }
  })
  return judges
}

// Ranking and aggregation remain comparison-owned, not a shared scoring policy.
export function comparisonGroupSummary(
  group: ComparisonGroupRow,
  judges: ComparisonGroupSummary['judges'],
  decks: DeckRow[],
  evaluationSummaries: Map<string, AdminDeckEvaluationSummary>,
  evaluations: EvaluationRow[],
  videoAnalyses: VideoAnalysisRow[],
): ComparisonGroupSummary {
  const evaluationsByDeck = new Map<string, EvaluationRow[]>()
  const videoAnalysisByDeck = new Map<string, VideoAnalysisRow>()
  for (const evaluation of evaluations) {
    const assignment = asSingle(evaluation.assignments)
    const deckId = assignment?.deck_id
    if (!deckId) continue

    const existing = evaluationsByDeck.get(deckId)
    if (existing) {
      existing.push(evaluation)
    } else {
      evaluationsByDeck.set(deckId, [evaluation])
    }
  }

  for (const analysis of videoAnalyses) {
    videoAnalysisByDeck.set(analysis.deck_id, analysis)
  }

  const deckSummaries: ComparisonDeckSummary[] = decks.map((deck) => {
    const team = asSingle(deck.teams)
    const deckEvaluations = evaluationsByDeck.get(deck.deck_id) || []
    const evaluationSummary = evaluationSummaries.get(deck.deck_id)
    const videoAnalysis = videoAnalysisByDeck.get(deck.deck_id)

    let scoreTotal = 0
    let passVotes = 0
    let failVotes = 0

    for (const evaluation of deckEvaluations) {
      scoreTotal += safeNumber(evaluation.overall_score)
      const vote = evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N')
      if (vote === 'Y') {
        passVotes += 1
      } else {
        failVotes += 1
      }
    }

    const evaluationsCount = evaluationSummary?.evaluation_count ?? deckEvaluations.length
    const averageScore = evaluationSummary
      ? evaluationSummary.average_score
      : evaluationsCount > 0
        ? Number((scoreTotal / evaluationsCount).toFixed(2))
        : null
    const resolvedPassVotes = evaluationSummary?.pass_count ?? passVotes
    const resolvedFailVotes = evaluationSummary
      ? Math.max(evaluationsCount - resolvedPassVotes, 0)
      : failVotes

    return {
      deck_id: deck.deck_id,
      team_id: deck.team_id,
      team_name: team?.team_name || 'Unknown Team',
      version: deck.version,
      content_type: deck.content_type || 'pdf',
      source_type: deck.source_type || 'upload',
      status: deck.status,
      file_url: deck.file_url,
      created_at: deck.created_at,
      evaluations_count: evaluationsCount,
      average_score: averageScore,
      pass_votes: resolvedPassVotes,
      fail_votes: resolvedFailVotes,
      pass_rate: evaluationSummary?.pass_rate || `${resolvedPassVotes}/${evaluationsCount || 0}`,
      rank: null,
      video_analysis_status: videoAnalysis?.status || null,
      video_analysis_summary: videoAnalysis?.summary || null,
    }
  })

  const rankingPool = [...deckSummaries]
    .filter((row) => row.average_score !== null)
    .sort((a, b) => {
      const passDiff = b.pass_votes - a.pass_votes
      if (passDiff !== 0) return passDiff
      const scoreDiff = safeNumber(b.average_score) - safeNumber(a.average_score)
      if (scoreDiff !== 0) return scoreDiff
      const failDiff = a.fail_votes - b.fail_votes
      if (failDiff !== 0) return failDiff
      return a.team_name.localeCompare(b.team_name)
    })

  rankingPool.forEach((row, index) => {
    row.rank = index + 1
  })

  const rankedById = new Map(rankingPool.map((row) => [row.deck_id, row.rank]))
  const rankedDecks = deckSummaries
    .map((row) => ({
      ...row,
      rank: rankedById.get(row.deck_id) || null,
    }))
    .sort((a, b) => {
      if (a.rank && b.rank) return a.rank - b.rank
      if (a.rank && !b.rank) return -1
      if (!a.rank && b.rank) return 1
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })

  const totals = {
    total_decks: rankedDecks.length,
    uploaded: rankedDecks.filter((deck) => deck.status === 'uploaded').length,
    assigned: rankedDecks.filter((deck) => deck.status === 'assigned').length,
    evaluating: rankedDecks.filter((deck) => deck.status === 'evaluating').length,
    completed: rankedDecks.filter((deck) => deck.status === 'completed').length,
    failed: rankedDecks.filter((deck) => deck.status === 'failed').length,
    total_evaluations: rankedDecks.reduce((sum, deck) => sum + deck.evaluations_count, 0),
  }

  return {
    group: {
      ...(group as ComparisonGroupRow),
      track: normalizeComparisonTrack((group as { track?: unknown }).track),
      judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(
        (group as { judge_assignment_mode?: unknown }).judge_assignment_mode
      ),
    },
    judges,
    decks: rankedDecks,
    totals,
  }
}
