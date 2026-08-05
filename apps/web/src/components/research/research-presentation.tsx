import type { ResearchStatus } from '@/lib/research/types'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export const RESEARCH_STATUS_COLORS: Record<ResearchStatus, string> = {
  complete: '#79c84a',
  complete_with_caveats: '#e6b800',
  partial: '#e98b2a',
  planned: '#a7ada5',
  blocked: '#d76565',
  invalidated: '#0e0f0c',
}

export function researchStatusLabel(status: ResearchStatus) {
  if (status === 'complete_with_caveats') return 'Complete with caveats'
  return status.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase())
}

export function researchStatusClasses(status: ResearchStatus) {
  if (status === 'complete') return 'border-[#b6df9c] bg-[#e2f6d5] text-[#163300]'
  if (status === 'complete_with_caveats') return 'border-[#ead16b] bg-[#fff4c7] text-[#5a4700]'
  if (status === 'partial') return 'border-[#efb982] bg-[#ffe8d2] text-[#713909]'
  if (status === 'blocked') return 'border-[#e9aaaa] bg-[#ffe2e2] text-[#741d1d]'
  if (status === 'invalidated') return 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
  return 'border-[#cfd3cd] bg-[#eef0ec] text-[#454745]'
}

export function ResearchStatusBadge({
  status,
  className,
}: {
  status: ResearchStatus
  className?: string
}) {
  return (
    <Badge variant="outline" className={cn('font-black', researchStatusClasses(status), className)}>
      {researchStatusLabel(status)}
    </Badge>
  )
}

export function formatResearchDate(value: string | null | undefined) {
  if (!value) return 'Not recorded'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatResearchBytes(value: number) {
  if (value < 1024) return `${value} B`
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 ** 2).toFixed(1)} MB`
}

export function shortResearchEra(era: string) {
  if (era.startsWith('Dataset construction')) return 'Foundational studies'
  if (era.startsWith('A5/A8')) return 'A5/A8 calibration'
  if (era.startsWith('Model reliability')) return 'Model reliability'
  if (era.startsWith('Cohort scale')) return 'Cohort evaluation'
  if (era.startsWith('Desktop')) return 'Blind review'
  return era
}

