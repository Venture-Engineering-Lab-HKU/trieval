'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { PageLoader } from '@/components/layout/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import { TeamDirectoryScreen } from '@/components/teams/admin/team-directory-screen'
import { readTeamDirectory } from '@/lib/workspace/team-management/read'
import type { AdminTeamRow as CohortRow, TeamReadState, TeamStatusFilter } from '@/lib/workspace/team-management/contracts'

export default function TeamsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [cohorts, setCohorts] = useState<CohortRow[]>([])
  const [readState, setReadState] = useState<TeamReadState>('loading')
  const [readStatus, setReadStatus] = useState<TeamStatusFilter>('active')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<TeamStatusFilter>('active')
  const [archiving, setArchiving] = useState<string | null>(null)
  const readGeneration = useRef(0)
  const readsMounted = useRef(false)
  const currentStatus = useRef(statusFilter)
  currentStatus.current = statusFilter

  const fetchCohorts = useCallback(async () => {
    // A command from an older filter must not invalidate the current read.
    if (!readsMounted.current || statusFilter !== currentStatus.current) return
    const generation = ++readGeneration.current
    setReadStatus(statusFilter)
    setReadState('loading')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token ?? ''
      const rows = await readTeamDirectory(statusFilter, token)
      if (generation !== readGeneration.current || statusFilter !== currentStatus.current) return
      setCohorts(rows)
      setReadState('ready')
    } catch {
      if (generation !== readGeneration.current || statusFilter !== currentStatus.current) return
      setReadState('unavailable')
      toast.error('Failed to load teams')
    }
  }, [statusFilter])

  useEffect(() => {
    if (!authorized) return
    const reads = readGeneration
    const mounted = readsMounted
    mounted.current = true
    void fetchCohorts()
    return () => { mounted.current = false; reads.current++ }
  }, [authorized, fetchCohorts])

  const handleArchive = async (cohortId: string, name: string) => {
    if (!confirm(`Archive "${name}"? It will leave the active team directory. Existing memberships and submissions are kept.`)) return
    setArchiving(cohortId)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      const res = await fetch(`/api/cohorts/${cohortId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        toast.error('Failed to archive team')
        return
      }
      toast.success(`"${name}" archived`)
      await fetchCohorts()
    } finally {
      setArchiving(null)
    }
  }

  const filteredCohorts = cohorts.filter((c) => {
    const q = searchTerm.toLowerCase()
    if (!q) return true
    return (
      c.name.toLowerCase().includes(q) ||
      (c.description ?? '').toLowerCase().includes(q) ||
      (c.admin_profile?.full_name ?? '').toLowerCase().includes(q)
    )
  })

  const stats = {
    total: cohorts.length,
    active: cohorts.filter((c) => c.status === 'active').length,
    totalMembers: cohorts.reduce((sum, c) => sum + (c.member_count ?? 0), 0),
    types: new Set(cohorts.map((c) => c.program_type).filter(Boolean)).size,
  }

  if (checking) return <PageLoader label="Opening Teams" />
  if (!authorized) return null
  const currentReadState = readStatus === statusFilter ? readState : 'loading'
  return <TeamDirectoryScreen cohorts={cohorts} filteredCohorts={filteredCohorts} stats={stats}
    readState={currentReadState} search={searchTerm} statusFilter={statusFilter} archiving={archiving}
    onSearchChange={setSearchTerm} onStatusFilterChange={setStatusFilter} onArchive={handleArchive}
    onRetry={() => void fetchCohorts()} />
}
