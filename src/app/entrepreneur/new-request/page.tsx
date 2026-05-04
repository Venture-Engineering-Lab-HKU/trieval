'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'

type DeckVersion = 'before' | 'after'
type RequestMode = 'ai' | 'human' | 'hybrid'

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export default function EntrepreneurNewRequestPage() {
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const inputRef = useRef<HTMLInputElement>(null)

  const [teamName, setTeamName] = useState('')
  const [version, setVersion] = useState<DeckVersion>('before')
  const [mode, setMode] = useState<RequestMode>('ai')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!file) {
      toast.error('Please select a PDF file')
      return
    }

    if (!teamName.trim()) {
      toast.error('Please enter a team name')
      return
    }

    setSubmitting(true)
    try {
      const extension = file.name.split('.').pop() || 'pdf'
      const fileName = `entrepreneur-${Date.now()}-${safeFilePart(file.name.replace(`.${extension}`, ''))}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, file)

      if (uploadError) {
        throw new Error(uploadError.message || 'Storage upload failed')
      }

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const response = await authFetch('/api/entrepreneur/decks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          team_name: teamName.trim(),
          version,
          file_url: urlData.publicUrl,
          requested_evaluation_mode: mode,
          request_notes: notes.trim() || null,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to submit request')
      }

      const payload = await response.json()
      toast.success('Evaluation request submitted')
      router.push(`/entrepreneur/submissions/${payload.deck_id}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to submit request'
      toast.error(message)
    } finally {
      setSubmitting(false)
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
      <div className="mx-auto w-full max-w-3xl">
        <Card>
          <CardHeader>
            <p className="trieval-pill w-fit">Founder Portal</p>
            <CardTitle className="mt-4 text-3xl font-black">New evaluation request</CardTitle>
            <CardDescription>Upload your pitch deck and choose evaluation mode.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={handleSubmit}>
              <div className="space-y-2">
                <Label htmlFor="teamName">Team Name</Label>
                <Input
                  id="teamName"
                  value={teamName}
                  onChange={(event) => setTeamName(event.target.value)}
                  placeholder="Enter startup/team name"
                  required
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Deck Version</Label>
                  <Select value={version} onValueChange={(value) => setVersion(value as DeckVersion)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="before">Before</SelectItem>
                      <SelectItem value="after">After</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Evaluation Mode</Label>
                  <Select value={mode} onValueChange={(value) => setMode(value as RequestMode)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ai">AI</SelectItem>
                      <SelectItem value="human">Human</SelectItem>
                      <SelectItem value="hybrid">Hybrid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Pitch Deck PDF</Label>
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(event) => {
                    setFile(event.target.files?.[0] || null)
                  }}
                />
                <div className="flex items-center justify-between rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-white p-4">
                  <span className="text-sm text-gray-600 truncate max-w-[70%]">
                    {file ? file.name : 'No file selected'}
                  </span>
                  <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
                    Choose File
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes">Request Notes (optional)</Label>
                <Textarea
                  id="notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Any context or priority notes for evaluators/admin..."
                  rows={4}
                />
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </Button>
                <Button type="button" variant="outline" onClick={() => router.push('/entrepreneur/submissions')}>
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
