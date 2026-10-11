export type Tone = 'success' | 'warning' | 'danger' | 'neutral'

export type LiveCalibratedReviewer = {
  judge_id: string
  judge_name: string
  judge_title?: string
  overall_score: number
  overall_score_100: number
  pass_fail: boolean
  criterion_scores_100: Record<string, number>
  comments: string
  pros: string[]
  cons: string[]
  recommendations: string[]
}

export type LiveCalibratedResult = {
  ok: boolean
  pipeline: string
  provider: string
  judge_count: number
  score_health: {
    mean: number
    max: number
    range: number
    pct_ge_7: number
    pct_ge_8: number
    upper_scale_used: boolean
  }
  reviewers: LiveCalibratedReviewer[]
}
