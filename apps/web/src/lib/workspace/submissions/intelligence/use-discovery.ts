'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { activeAttempt, discoveryResponseSchema, discoveryStateSchema, type CompanyProvider, type DiscoveryKind, type DiscoveryResponse } from './contracts'
import { discoveryRequest, DiscoveryRequestError } from './client'

export function useDiscovery(actorId: string, versionId: string, kind: DiscoveryKind) {
  const key = `${actorId}:${versionId}:${kind}`, identity = useRef(key), generation = useRef(0), busy = useRef(false)
  const scopeRevision = useRef(0), mounted = useRef(true)
  if (identity.current !== key) { identity.current = key; scopeRevision.current++; generation.current++; busy.current = false }
  const scope = scopeRevision.current
  const [stored, setStored] = useState<{ key: string; value: DiscoveryResponse } | null>(null)
  const [loading, setLoading] = useState(true), [running, setRunning] = useState(false)
  const [errorState, setErrorState] = useState<{ key: string; message: string; code: string } | null>(null)
  const [tick, setTick] = useState(0)
  const path = `/api/user/versions/${versionId}/intelligence/${kind}`
  const data = stored?.key === key ? stored.value : null
  const error = errorState?.key === key ? errorState.message : null
  const current = (request: number) => mounted.current && identity.current === key && scopeRevision.current === scope && generation.current === request
  const reload = useCallback(async () => {
    if (!mounted.current || identity.current !== key || scopeRevision.current !== scope) return
    const request = ++generation.current
    setLoading(true); setErrorState(null)
    try {
      const value = discoveryResponseSchema.parse(await discoveryRequest(path))
      if (!current(request)) return
      setStored({ key, value })
    } catch (reason) {
      if (current(request)) setErrorState({ key, message: reason instanceof Error ? reason.message : 'Research could not be loaded.', code: reason instanceof DiscoveryRequestError ? reason.code : 'unavailable' })
    } finally { if (current(request)) { setLoading(false); setRunning(false); busy.current = false } }
    // Identity/generation refs deliberately guard every asynchronous completion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, path])
  useEffect(() => {
    const counter = generation
    mounted.current = true
    void reload()
    return () => { mounted.current = false; counter.current++ }
  }, [reload])
  const pending = !!data && activeAttempt(data.state)
  useEffect(() => {
    if (!pending || running || loading) return
    const timer = setTimeout(() => { setTick(tick + 1); void reload() }, 4000)
    return () => clearTimeout(timer)
  }, [pending, running, loading, reload, tick])
  const run = async (provider: CompanyProvider = 'web') => {
    if (!mounted.current || identity.current !== key || scopeRevision.current !== scope || busy.current || loading || !data || pending) return false
    busy.current = true; setRunning(true); setErrorState(null)
    const request = ++generation.current
    try {
      const result = await discoveryRequest(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: crypto.randomUUID(), provider: kind === 'companies' ? provider : 'web' }) })
      if (!result.state) throw new DiscoveryRequestError('Search completion could not be confirmed. Reload saved results.')
      const state = discoveryStateSchema.parse(result.state)
      if (!current(request)) return false
      setStored({ key, value: { ...data, state } })
      return state.attempt?.status === 'completed'
    } catch (reason) {
      if (current(request)) {
        setErrorState({ key, message: reason instanceof Error ? reason.message : 'Search did not complete.', code: reason instanceof DiscoveryRequestError ? reason.code : 'unavailable' })
        if (reason instanceof DiscoveryRequestError && reason.code === 'reconnect') setStored({ key, value: { ...data, connected: false } })
      }
      return false
    } finally { if (current(request)) { setRunning(false); busy.current = false } }
  }
  return { data, loading: loading || !data && !error,
    running: running || pending, error, errorCode: errorState?.key === key ? errorState.code : null, run, reload }
}
export type DiscoveryController = ReturnType<typeof useDiscovery>
