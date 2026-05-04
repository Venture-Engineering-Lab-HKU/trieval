'use client'

import { EvaluationMetric } from '@/lib/types'
import { BarChart3 } from 'lucide-react'

interface DynamicScoresDisplayProps {
  criterionScores: Record<string, number>
  metricsConfig: EvaluationMetric[]
  // Legacy fields for backward compatibility
  legacyScores?: {
    score_novelty?: number
    score_usefulness?: number
    score_team?: number
    score_market?: number
    score_traction?: number
    score_financials?: number
    score_story_design?: number
  }
}

export function DynamicScoresDisplay({
  criterionScores,
  metricsConfig,
  legacyScores,
}: DynamicScoresDisplayProps) {
  const scaleMax =
    metricsConfig && metricsConfig.length > 0
      ? Math.max(...metricsConfig.map((m) => m.max_score ?? 7))
      : 7

  // Determine if we should use dynamic scores or legacy scores
  const useDynamic = criterionScores && Object.keys(criterionScores).length > 0 && metricsConfig

  if (!useDynamic && legacyScores) {
    // Fallback to legacy display
    const legacyMetrics = [
      { name: 'Novelty', value: legacyScores.score_novelty },
      { name: 'Usefulness', value: legacyScores.score_usefulness },
      { name: 'Team', value: legacyScores.score_team },
      { name: 'Market', value: legacyScores.score_market },
      { name: 'Traction', value: legacyScores.score_traction },
      { name: 'Financials', value: legacyScores.score_financials },
      { name: 'Story/Design', value: legacyScores.score_story_design },
    ].filter((m) => m.value !== undefined && m.value !== null)

    if (legacyMetrics.length === 0) return null

    return (
      <div className="rounded-xl bg-slate-50 p-5 ring-1 ring-slate-200">
        <div className="flex items-center gap-2 mb-4">
          <BarChart3 className="size-5 text-[#9fe870]" />
          <h4 className="text-lg font-semibold" style={{ color: '#0e0f0c' }}>
            Detailed Scores
          </h4>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {legacyMetrics.map((metric) => (
            <div
              key={metric.name}
              className="text-center p-4 rounded-xl bg-white ring-1 ring-slate-200 shadow-sm"
            >
              <div className="text-xs uppercase tracking-wide text-slate-500 mb-2">
                {metric.name}
              </div>
              <div className="text-2xl font-bold" style={{ color: '#0e0f0c' }}>
                {metric.value}
                <span className="text-sm text-slate-400">/{scaleMax}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // Dynamic display
  if (!metricsConfig || metricsConfig.length === 0) return null

  const sortedMetrics = [...metricsConfig].sort((a, b) => a.order - b.order)

  return (
    <div className="rounded-xl bg-slate-50 p-5 ring-1 ring-slate-200">
      <div className="flex items-center gap-2 mb-4">
        <BarChart3 className="size-5 text-[#9fe870]" />
        <h4 className="text-lg font-semibold" style={{ color: '#0e0f0c' }}>
          Detailed Scores
        </h4>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {sortedMetrics.map((metric) => {
          const score = criterionScores[metric.id] || 0
          const high = scaleMax * 0.8
          const mid = scaleMax * 0.55
          const scoreColor = score >= high ? '#9fe870' : score >= mid ? '#163300' : '#6B7280'

          return (
            <div
              key={metric.id}
              className="text-center p-4 rounded-xl bg-white ring-1 ring-slate-200 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="text-xs uppercase tracking-wide text-slate-500 mb-1">
                {metric.name}
              </div>
              <div className="text-xs text-slate-400 mb-2">{metric.weight}% weight</div>
              <div className="text-2xl font-bold" style={{ color: scoreColor }}>
                {score.toFixed(1)}
                <span className="text-sm text-slate-400">/{metric.max_score ?? scaleMax}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
