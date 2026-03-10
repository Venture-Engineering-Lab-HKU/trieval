'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { toast } from 'sonner'
import { UploadCloud, FileText, X, CheckCircle2, Loader2, AlertCircle } from 'lucide-react'
import { useRequireRole } from '@/hooks/use-require-role'

type UploadVersion = 'before' | 'after'

type UploadStatus = 'pending' | 'uploading' | 'success' | 'failed'

type UploadQueueItem = {
  id: string
  file: File
  teamNameGuess: string
  version: UploadVersion
  status: UploadStatus
  deckId?: string
  error?: string
}

function getFileFingerprint(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`
}

function sanitizeTeamName(raw: string): string {
  return raw
    .replace(/\.[^.]+$/, '')
    .replace(/[\-_]+(before|after)$/i, '')
    .replace(/[\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function inferVersionFromFilename(filename: string): UploadVersion {
  const base = filename.replace(/\.[^.]+$/, '')
  if (/(?:^|[\s_-])after$/i.test(base)) return 'after'
  return 'before'
}

function normalizeFiles(files: FileList | null): UploadQueueItem[] {
  if (!files) return []

  const picked = Array.from(files).filter(
    (file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  )

  return picked.map((file, index) => ({
    id: `${getFileFingerprint(file)}-${Date.now()}-${index}`,
    file,
    teamNameGuess: sanitizeTeamName(file.name),
    version: inferVersionFromFilename(file.name),
    status: 'pending',
  }))
}

export default function UploadPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [teamName, setTeamName] = useState('')
  const [queue, setQueue] = useState<UploadQueueItem[]>([])
  const [uploading, setUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [enableVisualAnalysis] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const isBulk = queue.length > 1

  const setQueueStatus = (id: string, patch: Partial<UploadQueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = normalizeFiles(files)
    if (normalized.length === 0) {
      toast('Please select at least one PDF file')
      return
    }

    const existing = new Set(queue.map((item) => getFileFingerprint(item.file)))
    const uniqueToAdd = normalized.filter((item) => !existing.has(getFileFingerprint(item.file)))

    if (uniqueToAdd.length === 0) {
      toast('These PDF file(s) are already in the queue')
      return
    }

    if (uniqueToAdd.length < normalized.length) {
      toast('Some duplicate PDF file(s) were skipped')
    }

    setQueue((prev) => [...prev, ...uniqueToAdd])
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  const removeItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id))
    if (inputRef.current) inputRef.current.value = ''
  }

  const clearQueue = () => {
    setQueue([])
    if (inputRef.current) inputRef.current.value = ''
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (queue.length === 0) {
      toast('Please select at least one PDF file')
      return
    }

    if (!isBulk && !teamName.trim()) {
      toast('Please enter team name for single upload')
      return
    }

    setUploading(true)

    try {
      const teamCache = new Map<string, string>()
      let firstSuccessfulDeckId: string | null = null
      let successCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]
        const resolvedTeamName = isBulk ? item.teamNameGuess : teamName.trim()

        if (!resolvedTeamName) {
          setQueueStatus(item.id, { status: 'failed', error: 'Missing team name from filename' })
          continue
        }

        setQueueStatus(item.id, { status: 'uploading', error: undefined })

        try {
          const cachedTeamId = teamCache.get(resolvedTeamName)
          const teamId = cachedTeamId || (await createOrGetTeamId(resolvedTeamName))
          teamCache.set(resolvedTeamName, teamId)

          const fileName = `${teamId}-${item.version}-${Date.now()}-${index}.pdf`
          const { error: uploadError } = await supabase.storage
            .from('pitch-decks')
            .upload(fileName, item.file)

          if (uploadError) {
            throw new Error('Storage upload failed')
          }

          const { data: urlData } = supabase.storage
            .from('pitch-decks')
            .getPublicUrl(fileName)

          const { data: deck, error: deckError } = await supabase
            .from('decks')
            .insert({
              team_id: teamId,
              version: item.version,
              file_url: urlData.publicUrl,
              status: 'uploaded',
              enable_visual_analysis: enableVisualAnalysis,
            })
            .select('deck_id')
            .single()

          if (deckError || !deck?.deck_id) {
            throw new Error('Deck record insert failed')
          }

          authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
            method: 'POST',
          }).catch((error) => {
            console.error(`Background extraction failed for ${deck.deck_id}:`, error)
          })

          if (!firstSuccessfulDeckId) {
            firstSuccessfulDeckId = deck.deck_id
          }

          successCount += 1
          setQueueStatus(item.id, { status: 'success', deckId: deck.deck_id })
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Unknown upload error'
          setQueueStatus(item.id, { status: 'failed', error: message })
        }
      }

      if (!isBulk && successCount === 1 && firstSuccessfulDeckId) {
        router.push(`/decks/${firstSuccessfulDeckId}/assign`)
        return
      }

      if (isBulk) {
        toast.success(`Bulk upload finished: ${successCount}/${queue.length} uploaded`)
      } else if (successCount === 0) {
        toast.error('Upload failed. Please try again.')
      }
    } catch (error) {
      console.error('Upload error:', error)
      toast.error('Upload failed. Please try again.')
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
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white py-10 px-6">
      <div className="mx-auto w-full max-w-3xl space-y-8">
        <div className="text-center">
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-[#003135]">
            Upload Pitch Deck
          </h2>
          <p className="mt-3 text-sm md:text-base text-gray-600">
            Single upload and bulk upload are both supported
          </p>
        </div>

        <Card className="rounded-2xl border border-gray-200 shadow-xl">
          <CardContent className="p-6 md:p-8">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="teamName" className="text-sm font-semibold text-[#003135]">
                  Team Name (single file only)
                </Label>
                <Input
                  id="teamName"
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Enter team name for single upload"
                  disabled={isBulk}
                  className="h-12 bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
                />
                {isBulk && (
                  <p className="text-xs text-gray-500">
                    Bulk mode: team names are inferred from file names.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="file" className="text-sm font-semibold text-[#003135]">
                  Pitch Deck PDF(s)
                </Label>

                <input
                  id="file"
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => inputRef.current?.click()}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click() }}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`rounded-xl border-2 border-dashed p-8 transition-colors text-center cursor-pointer ${isDragging ? 'border-[#024950] bg-[#F2FBFB]' : 'border-gray-300 hover:border-[#024950] hover:bg-[#F8FBFB]'}`}
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E7F1F2] text-[#024950]">
                    <UploadCloud className="h-6 w-6" />
                  </div>
                  <div className="mt-3">
                    <p className="text-sm font-medium text-[#003135]">
                      Drag & drop PDF(s) here
                    </p>
                    <p className="text-xs text-gray-500">
                      or click to browse • multiple PDF files supported
                    </p>
                  </div>
                </div>

                {queue.length > 0 && (
                  <div className="mt-3 rounded-lg border border-[#E0EFF0] bg-gray-50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-[#003135]">
                        Selected files: {queue.length}
                      </p>
                      <Button type="button" variant="outline" size="sm" onClick={clearQueue}>
                        Clear All
                      </Button>
                    </div>

                    <div className="max-h-72 overflow-auto space-y-2 pr-1">
                      {queue.map((item) => (
                        <div key={item.id} className="rounded-md bg-white border border-gray-200 px-3 py-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E7F1F2] text-[#024950] mt-0.5">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-[#003135]">{item.file.name}</p>
                                <p className="text-xs text-gray-500">
                                  Team: {isBulk ? item.teamNameGuess || 'Unknown' : teamName || 'Pending'} • Version: {item.version}
                                </p>
                                {item.error && (
                                  <p className="text-xs text-red-600 mt-1">{item.error}</p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {item.status === 'pending' && (
                                <span className="text-xs text-gray-500">Pending</span>
                              )}
                              {item.status === 'uploading' && (
                                <Loader2 className="h-4 w-4 animate-spin text-[#024950]" />
                              )}
                              {item.status === 'success' && (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              )}
                              {item.status === 'failed' && (
                                <AlertCircle className="h-4 w-4 text-red-600" />
                              )}
                              {!uploading && (
                                <button
                                  type="button"
                                  onClick={() => removeItem(item.id)}
                                  className="inline-flex items-center justify-center rounded-md p-1 text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                                  aria-label={`Remove ${item.file.name}`}
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <Button
                type="submit"
                className="w-full h-12 rounded-xl bg-[#024950] hover:bg-[#003135] text-white font-semibold text-base"
                disabled={uploading || queue.length === 0 || (!isBulk && !teamName.trim())}
              >
                {uploading ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading {queue.length} file{queue.length > 1 ? 's' : ''}...
                  </span>
                ) : (
                  isBulk ? `Bulk Upload ${queue.length} Files` : 'Upload Deck'
                )}
              </Button>

              <p className="text-xs text-gray-500 text-center">
                For bulk uploads, file names are used as team names (e.g., MyTeam-before.pdf).
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
