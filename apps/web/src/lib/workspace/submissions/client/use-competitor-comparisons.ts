'use client'

import { useEffect, useRef, useState } from 'react'
import {
  competitorStorageKey, MAX_COMPETITOR_COMPARISONS, readCompetitorComparisons,
  serializeCompetitorComparisons, validateCompetitorDraft,
  type CompetitorComparison, type CompetitorDraft, type CompetitorFieldErrors,
} from '../competitor-comparison'

type BrowserStorage = Pick<Storage, 'getItem' | 'setItem'>
type Resource = {
  key: string
  phase: 'loading' | 'ready' | 'error' | 'conflict'
  entries: CompetitorComparison[]
  baseline: string | null
  error: string | null
}
type SaveResult = { ok: true } | { ok: false; error: string; fields?: CompetitorFieldErrors }

export function useCompetitorComparisons({ actorId, versionId, storage }: {
  actorId: string
  versionId: string
  storage?: BrowserStorage
}) {
  const key = competitorStorageKey(actorId, versionId)
  const scope = useRef({ key, revision: 0 })
  if (scope.current.key !== key) scope.current = { key, revision: scope.current.revision + 1 }
  const revision = scope.current.revision
  const current = useRef<Resource | null>(null)
  const [resource, setResource] = useState<Resource | null>(null)
  const [reload, setReload] = useState(0)
  const browserStorage = () => storage || window.localStorage
  const publish = (next: Resource) => { current.current = next; setResource(next) }

  useEffect(() => {
    let next: Resource
    try {
      const baseline = (storage || window.localStorage).getItem(key)
      next = { key, phase: 'ready', entries: readCompetitorComparisons(baseline), baseline, error: null }
    } catch {
      next = { key, phase: 'error', entries: [], baseline: null, error: 'Saved comparisons could not be read. Nothing has been overwritten.' }
    }
    current.current = next
    setResource(next)
    return () => { if (current.current?.key === key) current.current = null }
  }, [key, reload, storage])

  const active = resource?.key === key ? resource : null
  const ready = active?.phase === 'ready'

  const commit = (entries: CompetitorComparison[]): SaveResult => {
    const previous = current.current
    if (scope.current.key !== key || scope.current.revision !== revision || previous?.key !== key || previous.phase !== 'ready') {
      return { ok: false, error: 'Reload this version’s saved comparisons before making changes.' }
    }
    try {
      if (browserStorage().getItem(key) !== previous.baseline) {
        const error = 'Comparisons changed in another tab. Reload saved comparisons, then save your draft again.'
        publish({ ...previous, phase: 'conflict', error })
        return { ok: false, error }
      }
      const baseline = serializeCompetitorComparisons(entries)
      browserStorage().setItem(key, baseline)
      publish({ ...previous, entries, baseline, error: null })
      return { ok: true }
    } catch {
      const error = 'The change could not be saved in this browser. Try again.'
      publish({ ...previous, error })
      return { ok: false, error }
    }
  }

  const save = (value: CompetitorDraft, id?: string): SaveResult => {
    const validation = validateCompetitorDraft(value)
    if (!validation.valid) return { ok: false, error: 'Check the highlighted fields.', fields: validation.errors }
    const entries = current.current?.key === key ? current.current.entries : []
    if (id && !entries.some((entry) => entry.id === id)) return { ok: false, error: 'This comparison was removed. Add it as a new comparison instead.' }
    if (!id && entries.length >= MAX_COMPETITOR_COMPARISONS) return { ok: false, error: `Keep up to ${MAX_COMPETITOR_COMPARISONS} companies per version.` }
    if (entries.some((entry) => entry.id !== id && entry.companyName.toLowerCase() === validation.draft.companyName.toLowerCase())) {
      return { ok: false, error: 'This company is already listed. Edit its existing comparison.' }
    }
    const entry = { ...validation.draft, id: id || crypto.randomUUID(), updatedAt: new Date().toISOString() }
    return commit(id ? entries.map((item) => item.id === id ? entry : item) : [...entries, entry])
  }

  const remove = (id: string) => {
    const entries = current.current?.key === key ? current.current.entries : []
    return commit(entries.filter((entry) => entry.id !== id))
  }

  const reloadSaved = () => {
    if (scope.current.key !== key || scope.current.revision !== revision) return
    publish({ key, phase: 'loading', entries: [], baseline: null, error: null })
    setReload((value) => value + 1)
  }

  return {
    entries: active?.entries || [], ready, loading: !active || active.phase === 'loading',
    error: active?.error || null, conflict: active?.phase === 'conflict', save, remove, reloadSaved,
  }
}
