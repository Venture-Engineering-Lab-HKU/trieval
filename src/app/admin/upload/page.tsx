'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ListChecks, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { CohortSelector } from '@/components/teams/cohort-selector'
import { useAuth } from '@/components/layout/auth-provider'
import { getNextVersionName } from '@/lib/versions/version-format'
import { DOCUMENT_UPLOAD_ACCEPT, materialTitle, resolveFileContentType } from '@/lib/workspace/materials'
import type { DeckContentType } from '@/lib/types'
import {
  SubmissionFormSection,
  SubmissionUploadDropzone,
  SubmissionWizardPage,
  SubmissionWizardSidebar,
  SubmissionWizardStats,
  SubmissionWizardSurface,
} from '@/components/submissions/submission-wizard'

type UploadStatus = 'pending' | 'uploading' | 'success' | 'failed'

type PdfQueueItem = {
  id: string
  file: File
  contentType: Extract<DeckContentType, 'pdf' | 'image'>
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

function formatFileSize(file: File) {
  return `${(file.size / 1024 / 1024).toFixed(2)} MB`
}

function buildStoragePath(teamId: string, item: PdfQueueItem, index: number, versionOrder: number) {
  const extension = item.file.name.split('.').pop()?.toLowerCase() || (item.contentType === 'image' ? 'png' : 'pdf')
  const baseName = item.file.name.replace(/\.[^.]+$/, '')
  return `admin-uploads/${item.contentType}s/${teamId}-v${versionOrder}-${Date.now()}-${index}-${safeFilePart(baseName)}.${extension}`
}

export default function UploadPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const { profile } = useAuth()
  const isSuperAdmin = profile?.role === 'super_admin'
  const uploadScopeLabel = isSuperAdmin ? 'Admin intake' : 'Team intake'
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)

  const [queue, setQueue] = useState<PdfQueueItem[]>([])
  const [defaultNotes, setDefaultNotes] = useState('')
  const [uploading, setUploading] = useState(false)
  const [cohortId, setCohortId] = useState<string | null>(null)

  useEffect(() => {
    if (isSuperAdmin || cohortId) return

    const loadDefaultTeam = async () => {
      const res = await authFetch('/api/cohorts')
      if (!res.ok) return
      const payload = await res.json()
      const firstCohort = payload.cohorts?.[0]
      if (firstCohort?.cohort_id) {
        setCohortId(firstCohort.cohort_id)
      }
    }

    void loadDefaultTeam()
  }, [cohortId, isSuperAdmin])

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

    const supportedFiles = Array.from(files)
      .map((file) => ({ file, contentType: resolveFileContentType(file) }))
      .filter((item): item is { file: File; contentType: Extract<DeckContentType, 'pdf' | 'image'> } =>
        item.contentType === 'pdf' || item.contentType === 'image'
      )

    if (supportedFiles.length === 0) {
      toast.error('Choose PDF or image files')
      return
    }

    if (supportedFiles.length < files.length) {
      toast('Unsupported files were skipped')
    }

    const existing = new Set(queue.map((item) => fileFingerprint(item.file)))
    const newItems = supportedFiles
      .filter((item) => !existing.has(fileFingerprint(item.file)))
      .map((item, index): PdfQueueItem => ({
        id: `${fileFingerprint(item.file)}-${Date.now()}-${index}`,
        file: item.file,
        contentType: item.contentType,
        submissionName: inferSubmissionName(item.file.name),
        sourceLabel: item.file.name,
        status: 'pending',
      }))

    if (newItems.length === 0) {
      toast.error('These files are already in the queue')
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
    const storagePath = buildStoragePath(teamId, item, index, versionMetadata.branchOrder)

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
        content_type: item.contentType,
        source_type: 'upload',
        cohort_id: cohortId ?? null,
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      throw new Error(deckError?.message || 'Could not create submission')
    }

    if (item.contentType === 'pdf') {
      authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
        method: 'POST',
      }).catch((error) => {
        console.error(`Background extraction failed for ${deck.deck_id}:`, error)
      })
    }

    return deck.deck_id
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (queue.length === 0) {
      toast.error('Add at least one PDF or image')
      return
    }

    if (queueSummary.ready === 0) {
      toast.error('Add a submission name before creating')
      return
    }

    if (!isSuperAdmin && !cohortId) {
      toast.error('Create or select a team before uploading files')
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
        router.push(`/admin/decks/${firstSuccessfulDeckId}/assign`)
        return
      }

      if (successCount > 0) {
        toast.success(`Created ${successCount} submission${successCount === 1 ? '' : 's'}`)
        router.push(isSuperAdmin ? '/admin/submissions' : '/user/team-submissions')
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
    <SubmissionWizardPage
      sidebar={
        <SubmissionWizardSidebar
          eyebrow={uploadScopeLabel}
          title={isSuperAdmin ? 'Add PDFs or images for testing or operations.' : 'Upload PDFs or images for your team.'}
          description={
            isSuperAdmin
              ? 'Admin upload is for controlled intake. Add one file to test the evaluation path, or add multiple files when preparing a batch.'
              : 'Create one or more submissions inside a managed team. Team rubric and settings apply to every uploaded file.'
          }
          steps={[
            { label: 'Choose files', detail: 'Select one or many PDF/image source files for intake.' },
            { label: 'Confirm submission names', detail: 'Each file becomes a named submission or next version.' },
            { label: 'Create records and extract text', detail: 'The system stores the file and prepares it for evaluation.' },
          ]}
        />
      }
    >
      <SubmissionWizardSurface
        eyebrow="File upload"
        title={isSuperAdmin ? 'Create admin submissions' : 'Create team submissions'}
        description={
          isSuperAdmin
            ? 'This page creates PDF or image submissions for admin intake, demo preparation, and evaluation testing.'
            : 'Upload PDFs or images on behalf of users in your selected team.'
        }
        actions={
          <SubmissionWizardStats
            items={[
              { label: 'Queued', value: queueSummary.total },
              { label: 'Ready', value: queueSummary.ready, tone: 'success' },
              { label: 'Created', value: queueSummary.created },
            ]}
          />
        }
      >
        <form className="space-y-8" onSubmit={handleSubmit}>
              <input
                ref={inputRef}
                type="file"
                accept={DOCUMENT_UPLOAD_ACCEPT}
                multiple
                className="hidden"
                onChange={(event) => appendFiles(event.target.files)}
              />

              <SubmissionUploadDropzone
                title="Choose files"
                description="Select one PDF/image for a test upload or multiple files for an admin intake batch."
                onClick={() => inputRef.current?.click()}
              />

              {(isSuperAdmin || profile?.role === 'admin' || profile?.role === 'team_admin') && (
                <SubmissionFormSection
                  title="Assign to Team"
                  description={
                    isSuperAdmin
                      ? 'Select a team to scope these submissions to a specific program cohort.'
                      : 'Team admin uploads must be assigned to one of your managed teams.'
                  }
                >
                  <CohortSelector
                    value={cohortId}
                    onChange={setCohortId}
                    placeholder={isSuperAdmin ? 'No team assignment' : 'Select team'}
                    includeAll={isSuperAdmin}
                    className="w-full"
                  />
                </SubmissionFormSection>
              )}

              <SubmissionFormSection
                title="Admin notes"
                description="Optional internal context for these uploaded files."
              >
                <Textarea
                  id="admin-notes"
                  value={defaultNotes}
                  onChange={(event) => setDefaultNotes(event.target.value)}
                  placeholder="Optional internal context for these uploaded files."
                  aria-label="Admin notes"
                  rows={3}
                  className="rounded-[24px] px-5 py-4 text-base font-semibold"
                />
              </SubmissionFormSection>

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
                              {materialTitle(item.contentType)}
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
                  onClick={() => router.push('/admin/submissions')}
                  className="h-14 px-8 text-base"
                >
                  View submissions
                </Button>
              </div>
            </form>
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}
