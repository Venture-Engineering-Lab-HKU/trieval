'use client'

import { use, type ReactNode } from 'react'
import { TeamWorkspaceProvider } from './_components/team-workspace-provider'

export default function TeamWorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return <TeamWorkspaceProvider key={id} cohortId={id}>{children}</TeamWorkspaceProvider>
}
