import type { ResearchStatus } from '@/lib/research/types'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export const RESEARCH_STATUS_COLORS: Record<ResearchStatus, string> = {
  complete: 'var(--success)',
  complete_with_caveats: 'var(--warning)',
  partial: 'var(--chart-5)',
  planned: 'var(--muted-foreground)',
  blocked: 'var(--destructive)',
  invalidated: 'var(--foreground)',
}

export function researchStatusLabel(status: ResearchStatus) {
  if (status === 'complete_with_caveats') return 'Complete with caveats'
  return status.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase())
}

export function researchStatusClasses(status: ResearchStatus) {
  if (status === 'complete') return 'border-border bg-success-surface text-success'
  if (status === 'complete_with_caveats') return 'border-border bg-warning/20 text-warning-foreground'
  if (status === 'partial') return 'border-border bg-warning/20 text-warning-foreground'
  if (status === 'blocked') return 'border-border bg-danger-surface text-destructive'
  if (status === 'invalidated') return 'border-primary bg-primary text-primary-foreground'
  return 'border-border bg-muted text-muted-foreground'
}

export function ResearchStatusBadge({
  status,
  className,
}: {
  status: ResearchStatus
  className?: string
}) {
  return (
    <Badge variant="outline" className={cn('font-semibold', researchStatusClasses(status), className)}>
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

