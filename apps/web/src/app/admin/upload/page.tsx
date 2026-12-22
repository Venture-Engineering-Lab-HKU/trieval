'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ListChecks, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { CohortSelector } from '@/components/teams/cohort-selector'
import { useAuth } from '@/components/layout/auth-provider'
import { createUploadAttempt, persistUploadedMaterial } from '@/lib/workspace/uploads'
import { DOCUMENT_UPLOAD_ACCEPT, isPptxFile, materialTitle, resolveFileContentType } from '@/lib/workspace/materials'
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

function buildStoragePath(item: PdfQueueItem, index: number) {
  const extension = item.file.name.split('.').pop()?.toLowerCase() || (item.contentType === 'image' ? 'png' : 'pdf')
  const baseName = item.file.name.replace(/\.[^.]+$/, '')
  return `admin-uploads/${item.contentType}s/${Date.now()}-${index}-${safeFilePart(baseName)}.${extension}`
}

export default function UploadPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const { profile } = useAuth()
  const isSuperAdmin = profile?.role === 'super_admin'
  const uploadScopeLabel = isSuperAdmin ? 'Admin intake' : 'Team intake'
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const submissionInFlight = useRef(false)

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
    const ready = queue.filter((item) => item.status === 'pending' && item.submissionName.trim()).length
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
      .filter((file) => !isPptxFile(file))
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

  const createSubmission = async (item: PdfQueueItem, index: number, teamCache: Map<string, string>) => {
    const submissionName = item.submissionName.trim()
    if (!submissionName) throw new Error('Submission name is required')
    const uploads = createUploadAttempt(supabase.storage.from('pitch-decks'))
    const storagePath = await uploads.upload(buildStoragePath(item, index), item.file)
    const { data: urlData } = supabase.storage.from('pitch-decks').getPublicUrl(storagePath)
    const deck = await persistUploadedMaterial(supabase, uploads, {
      kind: 'managed', title: submissionName, cohort_id: cohortId,
      notes: defaultNotes.trim() || null, file_url: urlData.publicUrl,
      content_type: item.contentType, source_type: 'upload', requested_evaluation_mode: 'ai',
    })
    teamCache.set(submissionName, deck.team_id)
    if (item.contentType === 'pdf') {
      authFetch(`/api/decks/${deck.deck_id}/extract-text`, { method: 'POST' }).catch((error) => {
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
    if (submissionInFlight.current) return
    submissionInFlight.current = true
    setUploading(true)

    try {
      const teamCache = new Map<string, string>()
      let firstSuccessfulDeckId: string | null = null
      let successCount = 0
      let failureCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]

        if (item.status !== 'pending') continue

        if (!item.submissionName.trim()) {
          failureCount += 1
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
          failureCount += 1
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
        if (failureCount > 0) {
          toast.error(`${failureCount} submission${failureCount === 1 ? '' : 's'} failed. Review the errors before retrying; saved items will not be resubmitted.`)
          return
        }
        router.push(isSuperAdmin ? '/admin/submissions' : '/user/team-submissions')
      } else {
        toast.error('No submissions were created')
      }
    } finally {
      submissionInFlight.current = false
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
        <form className="space-y-8" onSubmit={handleSubmit} aria-busy={uploading}>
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
            actionLabel="Choose files"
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
              <Field label="Assign to team">
                {(control) => <CohortSelector {...control}
                  value={cohortId}
                  onChange={setCohortId}
                  placeholder={isSuperAdmin ? 'No team assignment' : 'Select team'}
                  includeAll={isSuperAdmin}
                  className="w-full"
                />}
              </Field>
            </SubmissionFormSection>
          )}

          <SubmissionFormSection
            title="Admin notes"
            description="Optional internal context for these uploaded files."
          >
            <Field id="admin-notes" label="Admin notes (optional)">
              {(control) => <Textarea
                {...control}
                value={defaultNotes}
                onChange={(event) => setDefaultNotes(event.target.value)}
                placeholder="Optional internal context for these uploaded files."
                rows={3}
              />}
            </Field>
          </SubmissionFormSection>

          {queue.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-full bg-success-surface text-success">
                    <ListChecks className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold">Upload queue</h3>
                    <p className="text-sm font-semibold text-muted-foreground">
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
                    className="grid gap-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4 min-w-0 @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
                  >
                    <div className="space-y-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Badge variant="outline" className="rounded-full px-3 py-1 font-semibold">
                          {materialTitle(item.contentType)}
                        </Badge>
                        <span className="break-words text-sm font-semibold text-muted-foreground">
                          {item.sourceLabel} · {formatFileSize(item.file)}
                        </span>
                      </div>
                      <Field label={`Submission name for ${item.sourceLabel}`} error={item.error}>
                        {(control) => <Input {...control}
                          value={item.submissionName}
                          disabled={uploading || item.status === 'success'}
                          onChange={(event) =>
                            updateQueueItem(item.id, {
                              submissionName: event.target.value,
                              status: 'pending',
                              error: undefined,
                            })
                          }
                          placeholder="Company or project name"
                        />}
                      </Field>
                    </div>

                    <div className="rounded-[var(--radius-control)] bg-card p-4">
                      <div className="text-xs font-semibold uppercase text-muted-foreground">Version</div>
                      <div className="mt-2 text-lg font-semibold">Automatic</div>
                      <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">
                        Existing submission names receive the next version.
                      </p>
                    </div>

                    <div className="flex items-start justify-between gap-3 @2xl:col-span-2">
                      <Badge
                        variant={item.status === 'failed' ? 'destructive' : item.status === 'success' ? 'default' : 'outline'}
                        className="rounded-full px-3 py-1 font-semibold"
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

          <div className="flex flex-wrap gap-4 border-t border-border pt-8">
            <Button
              type="submit"
              disabled={uploading || queue.length === 0 || queueSummary.ready === 0}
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
            >
              View submissions
            </Button>
          </div>
        </form>
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}
