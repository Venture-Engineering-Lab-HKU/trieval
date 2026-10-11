'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { readResearch } from './read-research'

export function useResearchRead<T>(actorId: string | null, enabled: boolean, url: string, valid: (value: unknown) => value is T) {
  const key = actorId && enabled ? JSON.stringify([actorId, url]) : null
  const scope = useRef({ key })
  if (scope.current.key !== key) scope.current = { key }
  const activation = scope.current
  const generation = useRef(0), active = useRef(false)
  const [result, setResult] = useState<{ scope: typeof activation; data: T | null; loading: boolean; error: string }>({ scope: activation, data: null, loading: true, error: '' })
  const load = useCallback(async (retry = false) => {
    if (!key || !active.current || scope.current !== activation) return
    const id = ++generation.current
    const current = () => active.current && scope.current === activation && generation.current === id
    setResult({ scope: activation, data: null, loading: true, error: '' })
    try {
      const data = await readResearch(url, valid, retry)
      if (current()) setResult({ scope: activation, data, loading: false, error: '' })
    } catch {
      if (current()) setResult({ scope: activation, data: null, loading: false, error: 'Could not load the current research selection. Retry the read; no publication data was changed.' })
    }
  }, [key, activation, url, valid])
  useEffect(() => {
    const mounted = active, requests = generation
    if (!key) return
    mounted.current = true
    void load()
    return () => { mounted.current = false; requests.current++ }
  }, [key, load])
  const visible = key && result.scope === activation ? result : { data: null, loading: true, error: '' }
  return { ...visible, retry: () => void load(true), activation: key }
}
