'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { detectVideoProvider } from '@/lib/video-utils'
import { useRequireRole } from '@/hooks/use-require-role'
import type { DeckContentType } from '@/lib/types'
import {
  getQueueDuplicateKey,
  normalizeSubmissionFiles,
  parseVideoLinkQueue,
  type SubmissionQueueItem,
  type UploadVersion,
} from '@/lib/comparison-group-submissions'

type UploadMode = 'pdf' | 'video'

function formatContentTypeLabel(contentType: DeckContentType) {
  return contentType === 'video' ? 'Video' : 'PDF'
}

function hasResolvedTeamName(item: SubmissionQueueItem, defaultTeamName: string) {
  return Boolean(item.teamName.trim() || defaultTeamName.trim())
}

function buildStoragePath(teamId: string, item: SubmissionQueueItem, index: number) {
  const folder = item.contentType === 'video' ? 'videos' : 'pdfs'
  const extension =
    item.originalFilename?.split('.').pop()?.toLowerCase() ||
    (item.contentType === 'video' ? 'mp4' : 'pdf')

  return `direct-uploads/${folder}/${teamId}-${item.version}-${Date.now()}-${index}.${extension}`
}

export default function UploadPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const router = useRouter()

  const [uploadMode, setUploadMode] = useState<UploadMode>('pdf')
  const [defaultTeamName, setDefaultTeamName] = useState('')
  const [defaultVersion, setDefaultVersion] = useState<UploadVersion>('before')
  const [linkInput, setLinkInput] = useState('')
  const [queue, setQueue] = useState<SubmissionQueueItem[]>([])
  const [uploading, setUploading] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)

  const activeQueue = useMemo(
    () => queue.filter((item) => item.contentType === uploadMode),
    [queue, uploadMode]
  )

  const queueSummary = useMemo(() => {
    return {
      total: activeQueue.length,
      pdfCount: activeQueue.filter((item) => item.contentType === 'pdf').length,
      videoCount: activeQueue.filter((item) => item.contentType === 'video').length,
      readyCount: activeQueue.filter(
        (item) => item.status !== 'failed' && hasResolvedTeamName(item, defaultTeamName)
      ).length,
      needsTeamCount: activeQueue.filter(
        (item) => item.status !== 'failed' && !hasResolvedTeamName(item, defaultTeamName)
      ).length,
    }
  }, [activeQueue, defaultTeamName])

  const appendQueueItems = (items: SubmissionQueueItem[]) => {
    if (items.length === 0) return

    const existing = new Set(activeQueue.map(getQueueDuplicateKey))
    const uniqueItems = items.filter((item) => !existing.has(getQueueDuplicateKey(item)))

    if (uniqueItems.length === 0) {
      toast.error('These submissions are already in the queue')
      return
    }

    if (uniqueItems.length < items.length) {
      toast('Some duplicate submissions were skipped')
    }

    setQueue((prev) => [...prev, ...uniqueItems])
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = normalizeSubmissionFiles(files).filter(
      (item) => item.contentType === uploadMode
    )

    if (normalized.length === 0) {
      toast.error(uploadMode === 'pdf' ? 'Select PDF files' : 'Select video files')
      return
    }

    appendQueueItems(
      normalized.map((item) => ({
        ...item,
        teamName: item.teamName || defaultTeamName.trim(),
        version: item.version || defaultVersion,
      }))
    )

    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const handleAddLinks = () => {
    if (uploadMode !== 'video') {
      return
    }

    const normalized = parseVideoLinkQueue(linkInput, {
      teamName: defaultTeamName.trim(),
      version: defaultVersion,
    })

    if (normalized.length === 0) {
      toast.error('Paste at least one video link')
      return
    }

    appendQueueItems(normalized)
    setLinkInput('')
  }

  const updateQueueItem = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
            }
          : item
      )
    )
  }

  const removeItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id))
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setQueue((prev) => prev.filter((item) => item.contentType !== uploadMode))
    setLinkInput('')
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const createOrGetTeamId = async (resolvedTeamName: string): Promise<string> => {
    const { data: existingTeam, error: existingError } = await supabase
      .from('teams')
      .select('team_id')
      .eq('team_name', resolvedTeamName)
      .single()

    if (existingTeam?.team_id) {
      return existingTeam.team_id
    }

    if (existingError && existingError.code !== 'PGRST116') {
      throw new Error(`Failed to lookup team: ${resolvedTeamName}`)
    }

    const { data: newTeam, error: teamError } = await supabase
      .from('teams')
      .insert({ team_name: resolvedTeamName })
      .select('team_id')
      .single()

    if (teamError || !newTeam?.team_id) {
      throw new Error(`Failed to create team: ${resolvedTeamName}`)
    }

    return newTeam.team_id
  }

  const createSubmissionForQueueItem = async (
    item: SubmissionQueueItem,
    index: number,
    teamCache: Map<string, string>
  ) => {
    const resolvedTeamName = item.teamName.trim() || defaultTeamName.trim()

    if (!resolvedTeamName) {
      throw new Error('Team name is required')
    }

    const cachedTeamId = teamCache.get(resolvedTeamName)
    const teamId = cachedTeamId || (await createOrGetTeamId(resolvedTeamName))
    teamCache.set(resolvedTeamName, teamId)

    if (item.sourceKind === 'file' && item.file) {
      const storagePath = buildStoragePath(teamId, item, index)
      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(storagePath, item.file)

      if (uploadError) {
        throw new Error(uploadError.message || 'Storage upload failed')
      }

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(storagePath)

      const { data: deck, error: deckError } = await supabase
        .from('decks')
        .insert({
          team_id: teamId,
          version: item.version,
          file_url: urlData.publicUrl,
          status: 'uploaded',
          requested_evaluation_mode: 'ai',
          enable_visual_analysis: false,
          content_type: item.contentType,
          source_type: 'upload',
        })
        .select('deck_id')
        .single()

      if (deckError || !deck?.deck_id) {
        throw new Error(deckError?.message || 'Failed to create submission row')
      }

      if (item.contentType === 'video') {
        const { error: videoAssetError } = await supabase
          .from('video_assets')
          .insert({
            deck_id: deck.deck_id,
            source_type: 'upload',
            source_url: urlData.publicUrl,
            normalized_source_url: urlData.publicUrl,
            storage_bucket: 'pitch-decks',
            storage_path: storagePath,
            original_filename: item.originalFilename || item.file.name,
            mime_type: item.mimeType || item.file.type || 'video/mp4',
            size_bytes: item.file.size,
            provider: 'direct',
          })

        if (videoAssetError) {
          throw new Error(videoAssetError.message || 'Failed to save video metadata')
        }

        authFetch(`/api/decks/${deck.deck_id}/analyze-video`, {
          method: 'POST',
        }).catch((error) => {
          console.error(`Background video analysis failed for ${deck.deck_id}:`, error)
        })
      } else {
        authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
          method: 'POST',
        }).catch((error) => {
          console.error(`Background extraction failed for ${deck.deck_id}:`, error)
        })
      }

      return deck.deck_id
    }

    if (!item.normalizedUrl || !item.url) {
      throw new Error('Video link is invalid')
    }

    const { data: deck, error: deckError } = await supabase
      .from('decks')
      .insert({
        team_id: teamId,
        version: item.version,
        file_url: item.normalizedUrl,
        status: 'uploaded',
        requested_evaluation_mode: 'ai',
        enable_visual_analysis: false,
        content_type: 'video',
        source_type: 'external_url',
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      throw new Error(deckError?.message || 'Failed to create submission row')
    }

    const { error: videoAssetError } = await supabase
      .from('video_assets')
      .insert({
        deck_id: deck.deck_id,
        source_type: 'external_url',
        source_url: item.url,
        normalized_source_url: item.normalizedUrl,
        original_filename: item.sourceLabel,
        provider: detectVideoProvider(item.normalizedUrl),
      })

    if (videoAssetError) {
      throw new Error(videoAssetError.message || 'Failed to save video metadata')
    }

    authFetch(`/api/decks/${deck.deck_id}/analyze-video`, {
      method: 'POST',
    }).catch((error) => {
      console.error(`Background video analysis failed for ${deck.deck_id}:`, error)
    })

    return deck.deck_id
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()

    if (activeQueue.length === 0) {
      toast.error('Add at least one submission')
      return
    }

    if (queueSummary.readyCount === 0) {
      toast.error('Add at least one ready submission before creating')
      return
    }

    setUploading(true)

    try {
      const teamCache = new Map<string, string>()
      let firstSuccessfulDeckId: string | null = null
      let successCount = 0

      for (let index = 0; index < activeQueue.length; index += 1) {
        const item = activeQueue[index]

        if (item.status === 'failed') {
          continue
        }

        if (!hasResolvedTeamName(item, defaultTeamName)) {
          updateQueueItem(item.id, { status: 'failed', error: 'Team name is required' })
          continue
        }

        updateQueueItem(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await createSubmissionForQueueItem(item, index, teamCache)
          if (!firstSuccessfulDeckId) {
            firstSuccessfulDeckId = deckId
          }
          successCount += 1
          updateQueueItem(item.id, {
            status: item.contentType === 'video' ? 'processing' : 'success',
            deckId,
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to create submission'
          updateQueueItem(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount === 1 && activeQueue.length === 1 && firstSuccessfulDeckId) {
        router.push(`/decks/${firstSuccessfulDeckId}/assign`)
        return
      }

      if (successCount > 0) {
        toast.success(`Created ${successCount} submission${successCount === 1 ? '' : 's'}`)
      } else {
        toast.error('No submissions were created')
      }
    } catch (error) {
      console.error('Upload error:', error)
      toast.error('Failed to create submissions')
    } finally {
      setUploading(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  return (
    <div className="trieval-page">
      <div className="trieval-container max-w-5xl space-y-8">
        <div>
          <p className="trieval-pill">Intake</p>
          <h1 className="trieval-display mt-4 text-5xl sm:text-6xl">Upload materials</h1>
          <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
            Default mode is PDF. Switch to video only when you need to upload a video pitch or paste video links.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create Submissions</CardTitle>
            <CardDescription>
              Start with the material type, then add files. Video links appear only in video mode.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label>Material Type</Label>
                <div className="inline-flex rounded-full border border-[rgba(14,15,12,0.12)] bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setUploadMode('pdf')}
                    className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                      uploadMode === 'pdf'
                        ? 'bg-[#0e0f0c] text-white'
                        : 'text-[#0e0f0c] hover:bg-[#e2f6d5]'
                    }`}
                  >
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('video')}
                    className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                      uploadMode === 'video'
                        ? 'bg-[#0e0f0c] text-white'
                        : 'text-[#0e0f0c] hover:bg-[#e2f6d5]'
                    }`}
                  >
                    Video
                  </button>
                </div>
              </div>

              <input
                ref={inputRef}
                type="file"
                accept={
                  uploadMode === 'pdf'
                    ? 'application/pdf,.pdf'
                    : 'video/*,.mp4,.mov,.webm,.m4v'
                }
                multiple
                className="hidden"
                onChange={(event) => handleFiles(event.target.files)}
              />

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
                  {uploadMode === 'pdf' ? 'Choose PDF Files' : 'Choose Video Files'}
                </Button>
                <span className="text-sm text-gray-600">
                  {uploadMode === 'pdf'
                    ? 'Upload one or more pitch decks.'
                    : 'Upload one or more video pitches.'}
                </span>
                {activeQueue.length > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={clearQueue}>
                    Clear Queue
                  </Button>
                )}
              </div>

              {uploadMode === 'video' && (
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_240px]">
                  <div className="space-y-2">
                    <Label htmlFor="upload-links">Paste Video Links</Label>
                    <Textarea
                      id="upload-links"
                      value={linkInput}
                      onChange={(event) => setLinkInput(event.target.value)}
                      rows={4}
                      placeholder={'https://www.youtube.com/watch?v=...\nhttps://example.com/demo.mp4'}
                    />
                    <p className="text-xs text-gray-500">
                      Paste one link per line. Edit team names in the queue below.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="upload-default-team">Default Team Name (Optional)</Label>
                      <Input
                        id="upload-default-team"
                        value={defaultTeamName}
                        onChange={(event) => setDefaultTeamName(event.target.value)}
                        placeholder="Used when a row has no team name"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Default Version</Label>
                      <Select
                        value={defaultVersion}
                        onValueChange={(value) => setDefaultVersion(value as UploadVersion)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select version" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="before">Before</SelectItem>
                          <SelectItem value="after">After</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button type="button" variant="outline" onClick={handleAddLinks} className="w-full">
                      Add Links
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                <span>{queueSummary.total} queued</span>
                <span>{queueSummary.pdfCount} PDF</span>
                <span>{queueSummary.videoCount} video</span>
                <span>{queueSummary.readyCount} ready</span>
                {queueSummary.needsTeamCount > 0 && <span>{queueSummary.needsTeamCount} need team names</span>}
              </div>

              {activeQueue.length > 0 && (
                <div className="overflow-hidden rounded-[24px] border border-[rgba(14,15,12,0.12)] bg-white">
                  <div className="grid grid-cols-[100px_minmax(0,1fr)_minmax(180px,220px)_120px_110px_90px] gap-3 border-b border-[rgba(14,15,12,0.08)] bg-[#e2f6d5] px-4 py-3 text-xs font-bold uppercase text-[#163300]">
                    <div>Type</div>
                    <div>Source</div>
                    <div>Team</div>
                    <div>Version</div>
                    <div>Status</div>
                    <div />
                  </div>
                  <div className="max-h-[420px] overflow-y-auto divide-y">
                    {activeQueue.map((item) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-[100px_minmax(0,1fr)_minmax(180px,220px)_120px_110px_90px] items-center gap-3 px-4 py-3"
                      >
                        <div>
                          <Badge variant="outline">{formatContentTypeLabel(item.contentType)}</Badge>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#0e0f0c]">
                            {item.sourceLabel}
                          </div>
                          {item.error && (
                            <div className="mt-1 text-xs text-red-600">{item.error}</div>
                          )}
                        </div>
                        <Input
                          value={item.teamName}
                          className={!hasResolvedTeamName(item, defaultTeamName) ? 'border-red-300 focus-visible:ring-red-200' : undefined}
                          onChange={(event) =>
                            updateQueueItem(item.id, {
                              teamName: event.target.value,
                              status: 'pending',
                              error: undefined,
                            })
                          }
                          placeholder="Team name"
                        />
                        <Select
                          value={item.version}
                          onValueChange={(value) =>
                            updateQueueItem(item.id, {
                              version: value as UploadVersion,
                              status: 'pending',
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Version" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="before">Before</SelectItem>
                            <SelectItem value="after">After</SelectItem>
                          </SelectContent>
                        </Select>
                        <div>
                          <Badge
                            variant={
                              !hasResolvedTeamName(item, defaultTeamName)
                                ? 'secondary'
                                : item.status === 'failed'
                                  ? 'destructive'
                                  : item.status === 'success'
                                    ? 'default'
                                    : 'outline'
                            }
                          >
                            {!hasResolvedTeamName(item, defaultTeamName) ? 'needs team' : item.status}
                          </Badge>
                        </div>
                        <div className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => removeItem(item.id)}
                            disabled={uploading}
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-[rgba(14,15,12,0.12)] pt-5">
                <Button
                  type="submit"
                  disabled={uploading || activeQueue.length === 0 || queueSummary.readyCount === 0}
                >
                  {uploading
                    ? 'Creating Submissions...'
                    : activeQueue.length === 1
                      ? `Create ${uploadMode === 'pdf' ? 'PDF' : 'Video'} Submission`
                      : `Create ${uploadMode === 'pdf' ? 'PDF' : 'Video'} Submissions`}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
