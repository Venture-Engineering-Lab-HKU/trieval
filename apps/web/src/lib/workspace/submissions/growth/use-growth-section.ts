'use client'

import { useEffect, useRef, useState } from 'react'
import { authFetch } from '@/lib/api-client'
import { emptySection, parseSection, type GrowthSection, type SectionData, type SectionResource } from './contracts'

export type GrowthResource<K extends GrowthSection> = ReturnType<typeof useGrowthSection<K>>

type Resource<K extends GrowthSection> = SectionResource<K> & { key: string }
export function useGrowthSection<K extends GrowthSection>({ actorId, versionId, section }: { actorId: string; versionId: string; section: K }) {
  const key = `${actorId}:${versionId}:${section}`
  const scope = useRef({ key, generation: 0 })
  if (scope.current.key !== key) scope.current = { key, generation: scope.current.generation + 1 }
  const generation = scope.current.generation
  const live = useRef<Resource<K> | null>(null)
  const busy = useRef<symbol | null>(null)
  const mounted = useRef(true)
  const blockedRef = useRef(true)
  const [resource, setResource] = useState<Resource<K> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [forbidden, setForbidden] = useState(false)
  const [reload, setReload] = useState(0)
  const current = () => mounted.current && scope.current.key === key && scope.current.generation === generation
  const endpoint = `/api/user/versions/${encodeURIComponent(versionId)}/growth/${section}`

  useEffect(() => {
    let active = true
    mounted.current = true
    busy.current = null; setSaving(false)
    const controller = new AbortController()
    const read = async () => {
      live.current = null; blockedRef.current = true; setResource(null); setError(null); setBlocked(false); setForbidden(false)
      try {
        const response = await authFetch(endpoint, { cache: 'no-store', signal: controller.signal })
        const body = await response.json().catch(() => { throw new Error('Saved work could not be read. The service returned an unexpected response; please reload.') })
        if (response.status === 403 && active && current()) setForbidden(true)
        if (!response.ok) throw new Error(body.error || 'Saved work could not be loaded.')
        if (!Number.isInteger(body.revision) || body.revision < 0) throw new Error('Saved work has an unreadable revision.')
        const next = { key, data: parseSection(section, body.data), revision: body.revision, updatedAt: body.updatedAt }
        if (!active || !current()) return
        live.current = next; blockedRef.current = false; setResource(next)
      } catch (failure) {
        if (active && current()) { blockedRef.current = true; setError(failure instanceof Error ? failure.message : 'Saved work could not be loaded.'); setBlocked(true) }
      }
    }
    void read()
    return () => { active = false; mounted.current = false; controller.abort(); live.current = null }
    // The keyed scope plus generation also invalidates A -> B -> A callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload])

  const save = async (data: SectionData<K>): Promise<boolean> => {
    if (!current() || busy.current || blockedRef.current || live.current?.key !== key) return false
    const previous = live.current
    const commandToken = Symbol()
    busy.current = commandToken; setSaving(true); setError(null)
    let needsReload = false
    try {
      const parsed = parseSection(section, data)
      needsReload = true
      const response = await authFetch(endpoint, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: previous.revision, data: parsed }) })
      const body = await response.json().catch(() => { throw new Error('Save acknowledgement unavailable. Reload saved work before retrying.') })
      if (!response.ok) {
        needsReload = response.status === 409 || body.write_committed !== false
        throw new Error(body.error || 'The change could not be saved.')
      }
      if (body.write_committed !== true || body.revision !== previous.revision + 1) throw new Error('Save acknowledgement unavailable. Reload before retrying.')
      const next = { key, data: parseSection(section, body.data), revision: body.revision, updatedAt: body.updatedAt }
      if (!current()) return false
      live.current = next; setResource(next)
      return true
    } catch (failure) {
      if (current()) {
        const message = failure instanceof Error ? failure.message : 'Save acknowledgement unavailable. Reload before retrying.'
        setError(message)
        if (needsReload) { blockedRef.current = true; setBlocked(true) }
      }
      return false
    } finally { if (busy.current === commandToken) { busy.current = null; if (current()) setSaving(false) } }
  }
  const active = resource?.key === key ? resource : null
  return { data: active?.data || emptySection(section), ready: !!active && !blocked, loaded: !!active,
    loading: !active && !error, saving, error, blocked, forbidden, revision: active?.revision ?? 0, updatedAt: active?.updatedAt ?? null,
    save, reload: () => { if (current() && !busy.current) { live.current = null; setResource(null); setReload(v => v + 1) } } }
}
