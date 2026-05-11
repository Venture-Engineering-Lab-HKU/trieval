'use client'

import type { ReactNode } from 'react'
import { Activity, FileText, Target, Users } from 'lucide-react'

interface CohortStats {
  totalDecks: number
  entrepreneurCount: number
  evaluatorCount: number
  averageScore: number | null
  recommendedRate?: number | null
}

interface StatCard {
  label: string
  value: string
  icon: ReactNode
  accent?: boolean
}

export function CohortStatsCards({ stats }: { stats: CohortStats }) {
  const cards: StatCard[] = [
    {
      label: 'Entrepreneurs',
      value: String(stats.entrepreneurCount),
      icon: <Users className="size-4" />,
      accent: true,
    },
    {
      label: 'Evaluators',
      value: String(stats.evaluatorCount),
      icon: <Users className="size-4" />,
    },
    {
      label: 'Submissions',
      value: String(stats.totalDecks),
      icon: <FileText className="size-4" />,
    },
    {
      label: 'Avg score',
      value: stats.averageScore !== null ? stats.averageScore.toFixed(1) : '—',
      icon: <Target className="size-4" />,
    },
  ]

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className={`rounded-[22px] p-5 ${
            card.accent ? 'bg-[#9fe870]' : 'bg-[#fbfcf8]'
          }`}
        >
          <div className={`flex items-center justify-between gap-3 ${card.accent ? 'text-[#163300]' : 'text-[#454745]'}`}>
            <div className="text-xs font-black uppercase tracking-wider">{card.label}</div>
            {card.icon}
          </div>
          <div className={`mt-3 text-4xl font-black leading-none ${card.accent ? 'text-[#163300]' : 'text-[#0e0f0c]'}`}>
            {card.value}
          </div>
        </div>
      ))}
    </div>
  )
}

// A simpler inline stat pill used in sub-pages
export function StatPill({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-[#fbfcf8] px-3 py-2 text-sm ring-1 ring-[rgba(14,15,12,0.08)]">
      <span className="font-black text-[#454745]">{label}</span>
      <span className="font-black text-[#0e0f0c]">{value}</span>
    </div>
  )
}

// Tiny metric card for dashboard detail rows
export function MiniMetric({
  label,
  value,
  icon,
}: {
  label: string
  value: string | number
  icon: ReactNode
}) {
  return (
    <div className="rounded-[18px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-2 text-[#454745]">
        <div className="text-xs font-black uppercase tracking-wider">{label}</div>
        {icon}
      </div>
      <div className="mt-2 text-2xl font-black leading-none text-[#0e0f0c]">{value}</div>
    </div>
  )
}
