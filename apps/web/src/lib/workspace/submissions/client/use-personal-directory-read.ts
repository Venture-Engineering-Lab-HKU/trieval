'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { DirectoryReadState } from '../directory-contracts'

const emptyRows: never[] = []

// Shared read lifecycle only. Sources, projections, access decisions and failure
// feedback stay with their domain/route owners. No automatic write retry.
export function usePersonalDirectoryRead<Row>({ actorId, authLoading, readRows, onReadError }: {
  actorId: string | null
  authLoading: boolean
  readRows: (fresh?: boolean) => Promise<Row[]>
  onReadError?: () => void
}) {
  const key = authLoading ? null : actorId
  const [read, setRead] = useState<{ actorId: string | null; state: DirectoryReadState; rows: Row[]; error: string | null }>({ actorId: null, state: 'loading', rows: [], error: null })
  const generation = useRef(0)
  const active = useRef(false)
  const scope = useRef(key)
  scope.current = key

  const load = useCallback(async (fresh = false) => {
    if (!key || !active.current || scope.current !== key) return
    const requestId = ++generation.current
    const current = () => active.current && scope.current === key && generation.current === requestId
    setRead({ actorId: key, state: 'loading', rows: [], error: null })
    try {
      const rows = await readRows(fresh)
      if (!current()) return
      setRead({ actorId: key, state: 'ready', rows, error: null })
    } catch (error) {
      if (!current()) return
      setRead({ actorId: key, state: 'unavailable', rows: [], error: error instanceof Error ? error.message : 'Failed to load submissions' })
      onReadError?.()
    }
  }, [key, readRows, onReadError])

  useEffect(() => {
    if (!key) {
      // Forget ready/error data during sign-out or auth hydration. Re-enabling
      // the same actor must not briefly re-expose a previous activation's rows.
      setRead(previous => previous.actorId === null ? previous : { actorId: null, state: 'loading', rows: [], error: null })
      return
    }
    const mounted = active
    const reads = generation
    mounted.current = true
    void load()
    return () => { mounted.current = false; reads.current++ }
  }, [key, load])

  const current = !!key && read.actorId === key
  const readState = current ? read.state : 'loading'
  return {
    readState,
    rows: current && read.state === 'ready' ? read.rows : emptyRows,
    loadError: current && read.state === 'unavailable' ? read.error : null,
    retry: () => void load(true),
  }
}
