'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useTeamWorkspaceState, type TeamWorkspaceState } from '@/lib/workspace/team-workspace/use-team-workspace'
export type { AiEvaluator } from '@/lib/workspace/team-workspace/contracts'

const TeamWorkspaceContext = createContext<TeamWorkspaceState | null>(null)

export function TeamWorkspaceProvider({ cohortId, children }: { cohortId: string; children: ReactNode }) {
  const value = useTeamWorkspaceState({ cohortId })
  return <TeamWorkspaceContext.Provider value={value}>{children}</TeamWorkspaceContext.Provider>
}

export function useTeamWorkspace() {
  const context = useContext(TeamWorkspaceContext)
  if (!context) throw new Error('useTeamWorkspace must be used inside TeamWorkspaceProvider')
  return context
}
