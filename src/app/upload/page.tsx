'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { FileText, ListChecks, UploadCloud, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import { CohortSelector } from '@/components/cohort-selector'
import { useAuth } from '@/components/auth-provider'
import { getNextVersionName } from '@/lib/versions/version-format'

type UploadStatus = 'pending' | 'uploading' | 'success' | 'failed'

type PdfQueueItem = {
  id: string
  file: File
  submissionName: string
  sourceLabel: string
  status: UploadStatus
  deckId?: string
  error?: string
}

function fileFingerprint(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`
}

function safeFilePart(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function inferSubmissionName(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function isPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function formatFileSize(file: File) {
  return `${(file.size / 1024 / 1024).toFixed(2)} MB`
}

function buildStoragePath(teamId: string, file: File, index: number, versionOrder: number) {
  const extension = file.name.split('.').pop()?.toLowerCase() || 'pdf'
  const baseName = file.name.replace(/\.[^.]+$/, '')
  return `admin-uploads/pdfs/${teamId}-v${versionOrder}-${Date.now()}-${index}-${safeFilePart(baseName)}.${extension}`
}

export default function UploadPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const { profile } = useAuth()
  const isSuperAdmin = profile?.role === 'super_admin'
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)

  const [queue, setQueue] = useState<PdfQueueItem[]>([])
  const [defaultNotes, setDefaultNotes] = useState('')
  const [uploading, setUploading] = useState(false)
  const [cohortId, setCohortId] = useState<string | null>(null)

  const queueSummary = useMemo(() => {
    const ready = queue.filter((item) => item.status !== 'failed' && item.submissionName.trim()).length
    const failed = queue.filter((item) => item.status === 'failed').length
    const created = queue.filter((item) => item.status === 'success').length

    return {
      total: queue.length,
      ready,
      failed,
      created,
    }
  }, [queue])

  const appendFiles = (files: FileList | null) => {
    if (!files) return

    const pdfFiles = Array.from(files).filter(isPdf)
    if (pdfFiles.length === 0) {
      toast.error('Choose PDF files')
      return
    }

    if (pdfFiles.length < files.length) {
      toast('Non-PDF files were skipped')
    }

    const existing = new Set(queue.map((item) => fileFingerprint(item.file)))
    const newItems = pdfFiles
      .filter((file) => !existing.has(fileFingerprint(file)))
      .map((file, index): PdfQueueItem => ({
        id: `${fileFingerprint(file)}-${Date.now()}-${index}`,
        file,
        submissionName: inferSubmissionName(file.name),
        sourceLabel: file.name,
        status: 'pending',
      }))

    if (newItems.length === 0) {
      toast.error('These PDFs are already in the queue')
      return
    }

    setQueue((current) => [...current, ...newItems])
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const updateQueueItem = (id: string, patch: Partial<PdfQueueItem>) => {
    setQueue((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
            }
          : item
      )
    )
  }

  const removeQueueItem = (id: string) => {
    setQueue((current) => current.filter((item) => item.id !== id))
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setQueue([])
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const createOrGetTeamId = async (submissionName: string): Promise<string> => {
    const { data: existingTeam, error: existingError } = await supabase
      .from('teams')
      .select('team_id')
      .eq('team_name', submissionName)
      .single()

    if (existingTeam?.team_id) {
      return existingTeam.team_id
    }

    if (existingError && existingError.code !== 'PGRST116') {
      throw new Error(`Could not look up ${submissionName}`)
    }

    const { data: newTeam, error: teamError } = await supabase
      .from('teams')
      .insert({ team_name: submissionName })
      .select('team_id')
      .single()

    if (teamError || !newTeam?.team_id) {
      throw new Error(`Could not create ${submissionName}`)
    }

    return newTeam.team_id
  }

  const getNextVersionMetadata = async (teamId: string) => {
    const { count, error } = await supabase
      .from('decks')
      .select('deck_id', { count: 'exact', head: true })
      .eq('team_id', teamId)

    if (error) {
      throw new Error(error.message || 'Could not prepare version')
    }

    const existingCount = count || 0
    const branchOrder = existingCount + 1

    return {
      branchName: getNextVersionName(existingCount),
      branchOrder,
      legacyVersion: branchOrder === 1 ? 'before' : 'after',
    }
  }

  const createSubmission = async (
    item: PdfQueueItem,
    index: number,
    teamCache: Map<string, string>
  ) => {
    const submissionName = item.submissionName.trim()
    if (!submissionName) {
      throw new Error('Submission name is required')
    }

    const cachedTeamId = teamCache.get(submissionName)
    const teamId = cachedTeamId || (await createOrGetTeamId(submissionName))
    teamCache.set(submissionName, teamId)

    const versionMetadata = await getNextVersionMetadata(teamId)
    const storagePath = buildStoragePath(teamId, item.file, index, versionMetadata.branchOrder)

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
        version: versionMetadata.legacyVersion,
        branch_name: versionMetadata.branchName,
        branch_order: versionMetadata.branchOrder,
        branch_notes: defaultNotes.trim() || null,
        file_url: urlData.publicUrl,
        status: 'uploaded',
        requested_evaluation_mode: 'ai',
        enable_visual_analysis: false,
        content_type: 'pdf',
        source_type: 'upload',
        cohort_id: cohortId ?? null,
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      throw new Error(deckError?.message || 'Could not create submission')
    }

    authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
      method: 'POST',
    }).catch((error) => {
      console.error(`Background extraction failed for ${deck.deck_id}:`, error)
    })

    return deck.deck_id
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (queue.length === 0) {
      toast.error('Add at least one PDF')
      return
    }

    if (queueSummary.ready === 0) {
      toast.error('Add a submission name before creating')
      return
    }

    setUploading(true)

    try {
      const teamCache = new Map<string, string>()
      let firstSuccessfulDeckId: string | null = null
      let successCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]

        if (item.status === 'failed') continue

        if (!item.submissionName.trim()) {
          updateQueueItem(item.id, { status: 'failed', error: 'Submission name is required' })
          continue
        }

        updateQueueItem(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await createSubmission(item, index, teamCache)
          firstSuccessfulDeckId ||= deckId
          successCount += 1
          updateQueueItem(item.id, { status: 'success', deckId })
        } catch (error) {
          updateQueueItem(item.id, {
            status: 'failed',
            error: error instanceof Error ? error.message : 'Could not create submission',
          })
        }
      }

      if (successCount === 1 && queue.length === 1 && firstSuccessfulDeckId) {
        router.push(`/decks/${firstSuccessfulDeckId}/assign`)
        return
      }

      if (successCount > 0) {
        toast.success(`Created ${successCount} submission${successCount === 1 ? '' : 's'}`)
        router.push('/submissions')
      } else {
        toast.error('No submissions were created')
      }
    } finally {
      setUploading(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening upload" />
  }

  if (!authorized) {
    return null
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
      <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.88fr)_minmax(760px,1.12fr)]">
        <section className="flex min-h-[700px] flex-col justify-between rounded-[36px] bg-[#0e0f0c] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)]">
          <div>
            <p className="text-sm font-black text-[#9fe870]">Admin intake</p>
            <h1 className="mt-8 max-w-[760px] text-6xl font-black leading-[0.9] tracking-normal md:text-7xl">
              Add pitch PDFs for testing or operations.
            </h1>
            <p className="mt-8 max-w-[620px] text-lg font-bold leading-8 text-white/70">
              Admin upload is for controlled intake. Add one PDF to test the evaluation path, or add multiple PDFs when preparing a batch.
            </p>
          </div>

          <div className="space-y-3">
            {[
              ['1', 'Choose PDF files'],
              ['2', 'Confirm submission names'],
              ['3', 'Create records and extract text'],
            ].map(([number, text]) => (
              <div
                key={number}
                className="flex items-center gap-4 rounded-[20px] border border-white/10 bg-white/[0.02] px-5 py-5 text-base font-black text-white/75"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#9fe870] text-sm text-[#163300]">
                  {number}
                </span>
                <span>{text}</span>
              </div>
            ))}
          </div>
        </section>

        <Card className="rounded-[36px] bg-white">
          <CardContent className="p-7 md:p-10 xl:p-12">
            <div className="mb-9 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-sm font-black uppercase text-[#454745]">PDF upload</p>
                <h2 className="mt-3 text-4xl font-black leading-none tracking-normal md:text-5xl">
                  Create admin submissions
                </h2>
                <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
                  This page creates PDF submissions for admin intake, demo preparation, and evaluation testing.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-[18px] bg-[#f6f8f3] px-4 py-3">
                  <div className="text-xs font-black uppercase text-[#545752]">Queued</div>
                  <div className="mt-1 text-2xl font-black">{queueSummary.total}</div>
                </div>
                <div className="rounded-[18px] bg-[#e2f6d5] px-4 py-3">
                  <div className="text-xs font-black uppercase text-[#163300]">Ready</div>
                  <div className="mt-1 text-2xl font-black">{queueSummary.ready}</div>
                </div>
                <div className="rounded-[18px] bg-[#f6f8f3] px-4 py-3">
                  <div className="text-xs font-black uppercase text-[#545752]">Created</div>
                  <div className="mt-1 text-2xl font-black">{queueSummary.created}</div>
                </div>
              </div>
            </div>

            <form className="space-y-8" onSubmit={handleSubmit}>
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="hidden"
                onChange={(event) => appendFiles(event.target.files)}
              />

              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex min-h-[150px] w-full items-center justify-between gap-6 rounded-[30px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] p-6 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
              >
                <div>
                  <div className="flex items-center gap-3 text-2xl font-black">
                    <FileText className="size-7" />
                    Choose PDF files
                  </div>
                  <p className="mt-3 max-w-xl text-sm font-bold leading-6 text-[#454745]">
                    Select one PDF for a test upload or multiple PDFs for an admin intake batch.
                  </p>
                </div>
                <div className="grid size-16 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                  <UploadCloud className="size-7" />
                </div>
              </button>

              {/* Optional cohort assignment (super_admin only) */}
              {isSuperAdmin && (
                <div className="space-y-3">
                  <Label className="text-base font-black">Assign to Team <span className="ml-1 text-xs font-semibold text-[#454745]">(optional)</span></Label>
                  <CohortSelector
                    value={cohortId}
                    onChange={setCohortId}
                    placeholder="No team assignment"
                    includeAll
                    className="w-full"
                  />
                  <p className="text-xs font-semibold leading-5 text-[#454745]">
                    Select a team to scope these submissions to a specific program cohort.
                  </p>
                </div>
              )}

              <div className="space-y-3">
                <Label htmlFor="admin-notes" className="text-base font-black">
                  Admin notes
                </Label>
                <Textarea
                  id="admin-notes"
                  value={defaultNotes}
                  onChange={(event) => setDefaultNotes(event.target.value)}
                  placeholder="Optional internal context for these uploaded PDFs."
                  rows={3}
                  className="rounded-[24px] px-5 py-4 text-base font-semibold"
                />
              </div>

              {queue.length > 0 && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="grid size-10 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                        <ListChecks className="size-5" />
                      </div>
                      <div>
                        <h3 className="text-xl font-black">Upload queue</h3>
                        <p className="text-sm font-semibold text-[#454745]">
                          Confirm names before creating submissions.
                        </p>
                      </div>
                    </div>
                    <Button type="button" variant="outline" onClick={clearQueue} disabled={uploading}>
                      Clear queue
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        className="grid gap-4 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 lg:grid-cols-[minmax(0,1fr)_220px_110px]"
                      >
                        <div className="space-y-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                              PDF
                            </Badge>
                            <span className="truncate text-sm font-bold text-[#454745]">
                              {item.sourceLabel} · {formatFileSize(item.file)}
                            </span>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-sm font-black">Submission name</Label>
                            <Input
                              value={item.submissionName}
                              disabled={uploading}
                              onChange={(event) =>
                                updateQueueItem(item.id, {
                                  submissionName: event.target.value,
                                  status: 'pending',
                                  error: undefined,
                                })
                              }
                              placeholder="Company or project name"
                              className="h-12 rounded-2xl px-4 font-semibold"
                            />
                          </div>
                          {item.error && (
                            <p className="text-sm font-bold text-red-600">{item.error}</p>
                          )}
                        </div>

                        <div className="rounded-[18px] bg-white p-4">
                          <div className="text-xs font-black uppercase text-[#545752]">Version</div>
                          <div className="mt-2 text-lg font-black">Automatic</div>
                          <p className="mt-1 text-xs font-semibold leading-5 text-[#454745]">
                            Existing submission names receive the next version.
                          </p>
                        </div>

                        <div className="flex items-start justify-between gap-3 lg:flex-col lg:items-end">
                          <Badge
                            variant={item.status === 'failed' ? 'destructive' : item.status === 'success' ? 'default' : 'outline'}
                            className="rounded-full px-3 py-1 font-black"
                          >
                            {item.status === 'uploading' ? 'creating' : item.status}
                          </Badge>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => removeQueueItem(item.id)}
                            disabled={uploading}
                            aria-label={`Remove ${item.sourceLabel}`}
                          >
                            <X className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="flex flex-wrap gap-4 border-t border-[rgba(14,15,12,0.12)] pt-8">
                <Button
                  type="submit"
                  disabled={uploading || queue.length === 0 || queueSummary.ready === 0}
                  className="h-14 px-8 text-base"
                >
                  {uploading
                    ? 'Creating submissions...'
                    : queue.length === 1
                      ? 'Create and assign'
                      : 'Create submissions'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push('/submissions')}
                  className="h-14 px-8 text-base"
                >
                  View submissions
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
