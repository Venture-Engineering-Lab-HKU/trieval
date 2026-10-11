'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import type { ResearchArtifact } from '../types'
import { validResearchDetail } from './read-research'
import { useResearchRead } from './use-research-read'

export type DetailTab = 'overview' | 'runs' | 'artifacts' | 'provenance'

export type SignedArtifact = {
  url: string
  expiresIn: number
  filename: string
  mimeType: string
  previewKind: ResearchArtifact['preview_kind']
}

export type PreviewState = {
  artifact: ResearchArtifact
  signed: SignedArtifact
  text: string | null
  loadingText: boolean
  error: string | null
}

export function useResearchDetail(experimentId: string, enabled: boolean) {
  const { user, loading: authLoading } = useAuth()
  const read = useResearchRead(user?.id ?? null, enabled && !authLoading, `/api/admin/experiments/${encodeURIComponent(experimentId)}`, validResearchDetail)
  const { data } = read
  const [error, setError] = useState('')
  const [tab, setTab] = useState<DetailTab>('overview')
  const [artifactQuery, setArtifactQuery] = useState('')
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const previewScope = useRef({ key: read.activation, data })
  if (previewScope.current.key !== read.activation || previewScope.current.data !== data) previewScope.current = { key: read.activation, data }
  const activation = previewScope.current
  const previewOwner = useRef<typeof activation | null>(null)
  const errorOwner = useRef<typeof activation | null>(null)
  const previewGeneration = useRef(0), mounted = useRef(false)
  useEffect(() => {
    const live = mounted, requests = previewGeneration
    live.current = true
    setPreview(null)
    setError('')
    return () => { live.current = false; requests.current++ }
  }, [activation])

  const filteredArtifacts = useMemo(() => {
    const normalized = artifactQuery.trim().toLowerCase()
    if (!normalized) return data?.artifacts ?? []
    return (data?.artifacts ?? []).filter((link) => [
      link.artifact.filename,
      link.artifact.repo_path,
      link.artifact.classification,
      link.role,
    ].join(' ').toLowerCase().includes(normalized))
  }, [artifactQuery, data?.artifacts])

  const signArtifact = async (artifact: ResearchArtifact, download = false) => {
    const suffix = download ? '?download=1' : ''
    const response = await authFetch(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/artifacts/${encodeURIComponent(artifact.artifact_id)}${suffix}`,
      { cache: 'no-store' },
    )
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(payload?.error || 'Could not open artifact')
    return payload as SignedArtifact
  }

  const openPreview = async (artifact: ResearchArtifact) => {
    if (!read.activation || !mounted.current || previewScope.current !== activation) return
    const id = ++previewGeneration.current
    const current = () => mounted.current && previewScope.current === activation && previewGeneration.current === id
    setPreview(null)
    try {
      const signed = await signArtifact(artifact)
      if (!current()) return
      const textPreview = ['json', 'table', 'markdown', 'text'].includes(signed.previewKind)
      previewOwner.current = activation
      setPreview({ artifact, signed, text: null, loadingText: textPreview, error: null })
      if (!textPreview) return
      try {
        const response = await fetch(signed.url)
        if (!response.ok) throw new Error(`Artifact request failed with ${response.status}`)
        let text = await response.text()
        if (signed.previewKind === 'json') {
          try { text = JSON.stringify(JSON.parse(text), null, 2) } catch { /* JSONL and malformed legacy JSON stay as text. */ }
        }
        if (current()) setPreview((value) => value ? { ...value, text, loadingText: false } : null)
      } catch (previewError) {
        if (current()) setPreview((value) => value ? {
          ...value,
          loadingText: false,
          error: previewError instanceof Error ? previewError.message : 'Could not load text preview',
        } : null)
      }
    } catch (requestError) {
      if (current()) { errorOwner.current = activation; setError(requestError instanceof Error ? requestError.message : 'Could not open artifact') }
    }
  }

  const downloadArtifact = async (artifact: ResearchArtifact) => {
    if (!read.activation || !mounted.current || previewScope.current !== activation) return
    try {
      const signed = await signArtifact(artifact, true)
      if (!mounted.current || previewScope.current !== activation) return
      const anchor = document.createElement('a')
      anchor.href = signed.url
      anchor.download = signed.filename
      anchor.rel = 'noopener noreferrer'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    } catch (requestError) {
      if (mounted.current && previewScope.current === activation) { errorOwner.current = activation; setError(requestError instanceof Error ? requestError.message : 'Could not download artifact') }
    }
  }

  return { ...read, error: read.error || (errorOwner.current === activation ? error : ''), setError, tab, setTab, artifactQuery, setArtifactQuery, preview: read.data && previewOwner.current === activation ? preview : null,
    setPreview: (value: null) => { previewGeneration.current++; setPreview(value) }, filteredArtifacts, openPreview, downloadArtifact }
}
