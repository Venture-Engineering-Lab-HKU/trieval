'use client'

import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { authFetch } from '@/lib/api-client'
import { searchRecordSchema, type CompetitorSearchRecord } from './contracts'

export type CompetitorResearch = ReturnType<typeof useCompetitorResearch>
export function useCompetitorResearch(actorId: string, versionId: string, enabled = true) {
  const key = `${actorId}:${versionId}`
  const scope = useRef({ key, generation: 0 })
  if (scope.current.key !== key) scope.current = { key, generation: scope.current.generation + 1 }
  const generation = scope.current.generation
  const mounted = useRef(true)
  const latch = useRef<symbol | null>(null)
  const reloadRequired = useRef(true)
  const autoAttempted = useRef('')
  const [state, setState] = useState<{ key: string; searches: CompetitorSearchRecord[]; configured: boolean } | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsReload, setNeedsReload] = useState(false)
  const [revision, setRevision] = useState(0)
  const [now, setNow] = useState<number | null>(null)
  const current = () => mounted.current && scope.current.key === key && scope.current.generation === generation
  const endpoint = `/api/user/versions/${encodeURIComponent(versionId)}/growth/competitors/research`
  useEffect(() => {
    if (!enabled) return
    mounted.current = true
    latch.current = null; reloadRequired.current = true; setRunning(false); setLoading(true); setError(null)
    let active = true
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await authFetch(endpoint, { cache: 'no-store', signal: controller.signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.error || 'Saved research could not be loaded.')
        const searches = z.array(searchRecordSchema).max(5).parse(body.searches)
        if (searches.some(row => row.deck_id !== versionId)) throw new Error('Saved discovery belongs to a different version.')
        if (active && current()) { reloadRequired.current = false; setNeedsReload(false); setState({ key, searches, configured: body.configured === true }) }
      } catch (failure) {
        if (active && current()) { reloadRequired.current = true; setNeedsReload(true); setError(failure instanceof Error ? failure.message : 'Saved research could not be read.') }
      } finally { if (active && current()) setLoading(false) }
    })()
    return () => { active = false; mounted.current = false; controller.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision, enabled])
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    refresh()
    const timer = setInterval(refresh, 30_000)
    return () => clearInterval(timer)
  }, [])
  const active = state?.key === key ? state : null
  const cooldownMinutes = now !== null && active?.searches[0]
    ? Math.max(0, Math.ceil((Date.parse(active.searches[0].started_at) + 300_000 - now) / 60_000)) : 0
  const pending = active?.searches.find(row => row.status === 'running' && (now === null || Date.parse(row.started_at) + 180_000 > now))
  const run = async (refresh = false) => {
    if (!enabled || !current() || latch.current || pending || reloadRequired.current || !active?.configured) return false
    const token = Symbol()
    latch.current = token; setRunning(true); setError(null)
    try {
      const response = await authFetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: crypto.randomUUID(), refresh }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Research failed. Reload saved research before retrying.')
      const search = searchRecordSchema.parse(body.search)
      if (search.deck_id !== versionId) throw new Error('Research returned a different version. Reload saved research.')
      if (!current()) return false
      setState(previous => ({ key, configured: true, searches: [search, ...(previous?.key === key ? previous.searches.filter(row => row.request_id !== search.request_id) : [])].slice(0, 5) }))
      return search.status === 'completed'
    } catch (failure) { if (current()) { reloadRequired.current = true; setError(failure instanceof Error ? failure.message : 'Research failed. Reload saved research.'); setNeedsReload(true) } return false }
    finally { if (latch.current === token) { latch.current = null; if (current()) setRunning(false) } }
  }
  useEffect(() => {
    const latest = active?.searches[0]
    const needsDiscovery = !latest || (latest.status === 'completed' && !latest.result?.brief)
    if (!enabled || loading || !active?.configured || !needsDiscovery || needsReload || autoAttempted.current === key) return
    autoAttempted.current = key
    void run()
    // The command latch and persistent search records prevent repeat discovery.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, loading, active, needsReload])
  useEffect(() => {
    if (!pending || running || !enabled) return
    const timer = setTimeout(() => setRevision(value => value + 1), 5000)
    return () => clearTimeout(timer)
  }, [pending, running, enabled, revision])
  return { searches: active?.searches || [], configured: active?.configured || false, loading, error, now, cooldownMinutes, needsReload, requestInFlight: running,
    running: running || !!pending, run, reload: () => { if (!latch.current && current()) setRevision(value => value + 1) } }
}
