'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { UploadCloud } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import type { CustomerEvaluationMode } from '@/lib/branches'
import { formatEvaluationMode } from '@/lib/branches'
import { PageLoader } from '@/components/page-loader'

const EVALUATION_MODES: CustomerEvaluationMode[] = ['ai', 'human', 'hybrid']

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export default function EntrepreneurNewRequestPage() {
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const inputRef = useRef<HTMLInputElement>(null)

  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<CustomerEvaluationMode>('ai')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!title.trim()) {
      toast.error('Add a submission title')
      return
    }

    if (!file) {
      toast.error('Choose a pitch PDF')
      return
    }

    setSubmitting(true)
    try {
      const extension = file.name.split('.').pop() || 'pdf'
      const baseName = file.name.replace(`.${extension}`, '')
      const fileName = `customer-submissions/${Date.now()}-${safeFilePart(baseName)}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, file)

      if (uploadError) {
        throw new Error(uploadError.message || 'Upload failed')
      }

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const response = await authFetch('/api/entrepreneur/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          team_name: title.trim(),
          branch_name: 'Initial pitch',
          file_url: urlData.publicUrl,
          requested_evaluation_mode: mode,
          request_notes: notes.trim() || null,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Could not create submission')
      }

      const payload = await response.json()
      toast.success('Submission created')
      router.push(`/entrepreneur/submissions/${payload.submission_id}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not create submission'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening form" />
  }

  if (!authorized) {
    return null
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
      <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.88fr)_minmax(680px,1.12fr)]">
        <section className="flex min-h-[700px] flex-col justify-between rounded-[36px] bg-[#0e0f0c] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)]">
          <div>
            <p className="text-sm font-black text-[#9fe870]">New submission</p>
            <h1 className="mt-8 max-w-[760px] text-6xl font-black leading-[0.9] tracking-normal md:text-7xl">
              Start with one clear pitch file.
            </h1>
            <p className="mt-8 max-w-[620px] text-lg font-bold leading-8 text-white/70">
              Upload the material you want reviewed. This first file becomes the source for the initial evaluation.
            </p>
          </div>

          <div className="space-y-3">
            {[
              ['1', 'Create the submission'],
              ['2', 'Run the selected evaluation'],
              ['3', 'Add revised files when the pitch changes'],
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
            <div className="mb-9">
              <p className="text-sm font-black uppercase text-[#454745]">Pitch material</p>
              <h2 className="mt-3 text-4xl font-black leading-none tracking-normal md:text-5xl">
                Create the submission
              </h2>
            </div>

            <form className="space-y-8" onSubmit={handleSubmit}>
              <div className="space-y-3">
                <Label htmlFor="title" className="text-base font-black">
                  Submission title
                </Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Company or project name"
                  required
                  className="h-14 rounded-2xl px-5 text-base font-semibold"
                />
              </div>

              <div className="space-y-3">
                <Label className="text-base font-black">Evaluation type</Label>
                <div className="grid gap-3 lg:grid-cols-3">
                  {EVALUATION_MODES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setMode(item)}
                      className={`min-h-[72px] rounded-[22px] border px-5 py-4 text-left text-base font-black transition ${mode === item
                        ? 'border-[#163300] bg-[#9fe870] text-[#163300] shadow-[rgba(22,51,0,0.14)_0_14px_30px]'
                        : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
                        }`}
                    >
                      {formatEvaluationMode(item)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <Label className="text-base font-black">Pitch PDF</Label>
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(event) => setFile(event.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex min-h-[128px] w-full items-center justify-between gap-6 rounded-[28px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] p-6 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xl font-black text-[#0e0f0c]">
                      {file ? file.name : 'Choose a PDF'}
                    </div>
                    <div className="mt-2 text-sm font-bold text-[#454745]">
                      {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : 'The first file becomes the initial pitch material'}
                    </div>
                  </div>
                  <div className="grid size-14 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                    <UploadCloud className="size-6" />
                  </div>
                </button>
              </div>

              <div className="space-y-3">
                <Label htmlFor="notes" className="text-base font-black">
                  Context notes
                </Label>
                <Textarea
                  id="notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Add anything reviewers should know."
                  rows={1}
                  className="rounded-[24px] px-5 py-4 text-base font-semibold"
                />
              </div>

              <div className="flex flex-wrap gap-4 border-t border-[rgba(14,15,12,0.12)] pt-8">
                <Button type="submit" disabled={submitting} className="h-14 px-8 text-base">
                  {submitting ? 'Creating...' : 'Create submission'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push('/entrepreneur/submissions')}
                  className="h-14 px-8 text-base"
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
