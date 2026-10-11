'use client'

// Compatibility entry: route consumers keep their existing import path while
// presentation, transport commands and read/display contracts have clear owners.
export * from '@/components/teams/workspace/team-workspace-ui'
export { ExportCsvButton } from '@/components/teams/workspace/export-csv-button'
export * from '@/lib/workspace/team-workspace/presentation'
export type { TeamSection, CohortDetail, AnalyticsSummary, DeckRow, Member } from '@/lib/workspace/team-workspace/contracts'
