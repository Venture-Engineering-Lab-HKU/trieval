'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useAuth } from '@/components/layout/auth-provider'
import { TeamPageSkeleton } from '@/components/teams/workspace/team-workspace-ui'
import { useTeamWorkspaceState, type TeamWorkspaceState } from '@/lib/workspace/team-workspace/use-team-workspace'
export type { AiEvaluator } from '@/lib/workspace/team-workspace/contracts'

const TeamWorkspaceContext = createContext<TeamWorkspaceState | null>(null)

// Team reads start only after sign-in has settled. Starting them while the
// session is still being restored made a refreshed or shared team link fail
// with "Authentication session changed during request".
export function TeamWorkspaceProvider({ cohortId, children }: { cohortId: string; children: ReactNode }) {
  const { loading } = useAuth()
  if (loading) return <TeamPageSkeleton label="Opening team" />
  return <LoadedTeamWorkspaceProvider cohortId={cohortId}>{children}</LoadedTeamWorkspaceProvider>
}

function LoadedTeamWorkspaceProvider({ cohortId, children }: { cohortId: string; children: ReactNode }) {
  const value = useTeamWorkspaceState({ cohortId })
  return <TeamWorkspaceContext.Provider value={value}>{children}</TeamWorkspaceContext.Provider>
}

export function useTeamWorkspace() {
  const context = useContext(TeamWorkspaceContext)
  if (!context) throw new Error('useTeamWorkspace must be used inside TeamWorkspaceProvider')
  return context
}
