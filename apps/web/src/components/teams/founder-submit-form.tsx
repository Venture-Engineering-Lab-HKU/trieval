'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, Copy, FileUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { COMPETITION_SUBMIT_CONFIG as CONFIG } from '@/lib/workspace/competition/config'
import type { PublicCompetition, PublicEntry, SubmitPageData, SubmitResult } from '@/lib/workspace/competition/contracts'

// The founder's page behind a team's submit link: one form, one PDF, no
// account. After sending, the founder gets a private link to replace the deck
// until the deadline; the latest deck is the one scored and ranked.

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: SubmitPageData }

const MAX_MB = Math.round(CONFIG.maxFileBytes / 1024 / 1024)

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const payload = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !payload) throw new Error(payload?.error || fallback)
  return payload
}

function when(value: string | null) {
  return value ? new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : null
}

export function fileProblem(file: File | null): string | null {
  if (!file) return 'Choose your deck (PDF).'
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return 'Upload a PDF.'
  if (file.size > CONFIG.maxFileBytes) return `The PDF is over ${MAX_MB} MB.`
  return null
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid min-h-[100dvh] w-full max-w-xl content-start gap-5 px-4 py-10">
      <p className="text-sm font-black tracking-tight">TriEval</p>
      {children}
    </div>
  )
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('rounded-[var(--radius-panel)] border border-border bg-card p-5 text-card-foreground', className)}>{children}</section>
}

function Header({ competition, entry }: { competition: PublicCompetition; entry: PublicEntry | null }) {
  const closes = when(competition.closesAt)
  return (
    <header>
      <h1 className="break-words text-[1.875rem] font-black leading-9 tracking-[-0.04em]">{competition.name}</h1>
      {competition.description ? <p className="mt-2 break-words text-sm text-muted-foreground">{competition.description}</p> : null}
      <p className="mt-3 inline-flex rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
        {competition.state === 'closed' ? 'Closed' : competition.state === 'not-open' ? `Opens ${when(competition.opensAt)}` : closes ? `Deadline ${closes}` : 'Open'}
      </p>
      {entry ? <p className="mt-3 text-sm font-semibold">{entry.startupName}: {entry.versions} {entry.versions === 1 ? 'deck' : 'decks'} sent, latest {when(entry.submittedAt)}. The latest counts.</p> : null}
    </header>
  )
}

function Done({ result, replaceUrl }: { result: SubmitResult; replaceUrl: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Card className="grid gap-4">
      <p className="flex items-center gap-2 text-lg font-bold"><CheckCircle2 className="size-5 text-success" />{result.replaced ? 'Deck replaced.' : 'Deck received.'} Scoring has started.</p>
      <div className="grid gap-2">
        <p className="text-sm font-semibold">Save this private link to replace your deck before the deadline:</p>
        <div className="flex flex-wrap gap-2">
          <Input readOnly value={replaceUrl} aria-label="Your private replace link" className="min-w-0 flex-1" onFocus={(event) => event.currentTarget.select()} />
          <Button type="button" variant="outline" onClick={() => { void navigator.clipboard.writeText(replaceUrl).then(() => setCopied(true), () => setCopied(false)) }}>
            <Copy className="size-4" />{copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Anyone with this link can replace your deck. Don&apos;t share it.</p>
      </div>
    </Card>
  )
}

export function FounderSubmitForm({ token, editToken, initialData }: {
  token: string
  editToken: string | null
  /** Already-read page data (tests and previews); the page reads it itself otherwise. */
  initialData?: SubmitPageData
}) {
  const [load, setLoad] = useState<Load>(initialData ? { state: 'ready', data: initialData } : { state: 'loading' })
  const [startupName, setStartupName] = useState(initialData?.entry?.startupName ?? '')
  const [founderName, setFounderName] = useState(initialData?.entry?.founderName ?? '')
  const [email, setEmail] = useState('')
  const [track, setTrack] = useState(initialData?.entry?.track ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [step, setStep] = useState<'idle' | 'uploading' | 'saving'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SubmitResult | null>(null)

  const read = useCallback(async () => {
    try {
      const query = editToken ? `?entry=${encodeURIComponent(editToken)}` : ''
      const data = await readJson<SubmitPageData>(await fetch(`/api/submit/${encodeURIComponent(token)}${query}`, { cache: 'no-store' }), 'This submit link could not be opened.')
      setLoad({ state: 'ready', data })
      if (data.entry) {
        setStartupName(data.entry.startupName)
        setFounderName(data.entry.founderName)
        setTrack(data.entry.track ?? '')
      }
    } catch (failure) {
      setLoad({ state: 'error', message: failure instanceof Error ? failure.message : 'This submit link could not be opened.' })
    }
  }, [editToken, token])

  useEffect(() => { if (!initialData) void read() }, [initialData, read])

  if (load.state === 'loading') return <Shell><Card><p className="text-sm text-muted-foreground">Loading…</p></Card></Shell>
  if (load.state === 'error') return <Shell><Card><h1 className="text-xl font-bold">Link not available</h1><p className="mt-2 text-sm text-muted-foreground">{load.message}</p></Card></Shell>

  const { competition, entry } = load.data
  const replacing = Boolean(entry && editToken)
  const busy = step !== 'idle'
  const replaceToken = result?.editToken ?? null
  const replaceUrl = replaceToken && typeof window !== 'undefined'
    ? `${window.location.origin}/submit/${token}?entry=${replaceToken}`
    : ''

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const problem = fileProblem(file)
    if (problem || !file) { setError(problem); return }
    setError(null)
    try {
      setStep('uploading')
      const upload = await readJson<{ path: string; token: string }>(await fetch(`/api/submit/${encodeURIComponent(token)}/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ size: file.size, type: 'application/pdf' }),
      }), 'Upload is unavailable. Try again.')
      const sent = await supabase.storage.from('pitch-decks').uploadToSignedUrl(upload.path, upload.token, file, { contentType: 'application/pdf' })
      if (sent.error) throw new Error('Upload failed. Try again.')
      setStep('saving')
      const saved = await readJson<SubmitResult>(await fetch(`/api/submit/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startupName, founderName, email, track, path: upload.path, editToken: replacing ? editToken : undefined }),
      }), 'Your deck could not be saved. Try again.')
      setResult(saved)
      if (!replacing) window.history.replaceState(null, '', `/submit/${token}?entry=${saved.editToken}`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.')
    } finally {
      setStep('idle')
    }
  }

  return (
    <Shell>
      <Header competition={competition} entry={result ? null : entry} />
      {result ? <Done result={result} replaceUrl={replaceUrl} /> : competition.state !== 'open' ? (
        <Card><p className="text-sm font-semibold">{competition.state === 'closed' ? 'Submissions are closed.' : 'Submissions are not open yet.'}</p></Card>
      ) : (
        <Card>
          <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
            <h2 className="text-lg font-bold">{replacing ? 'Replace your deck' : 'Submit your deck'}</h2>
            <label className="grid gap-1 text-sm font-semibold">Startup name
              <Input required value={startupName} maxLength={CONFIG.maxStartupName} onChange={(event) => setStartupName(event.target.value)} autoComplete="organization" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">Your name
              <Input required value={founderName} maxLength={CONFIG.maxFounderName} onChange={(event) => setFounderName(event.target.value)} autoComplete="name" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">Email{replacing ? ' (blank keeps the one you gave)' : ''}
              <Input required={!replacing} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </label>
            {competition.tracks.length ? (
              <label className="grid gap-1 text-sm font-semibold">Track
                <select required value={track} onChange={(event) => setTrack(event.target.value)} className="h-10 rounded-[var(--radius-control)] border border-border bg-card px-3 text-sm">
                  <option value="">Pick a track</option>
                  {competition.tracks.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            ) : null}
            <label className="grid cursor-pointer gap-1 text-sm font-semibold">Pitch deck (PDF, up to {MAX_MB} MB)
              <span className="flex items-center gap-3 rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 px-3 py-4">
                <FileUp className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate font-normal">{file ? file.name : 'Choose a PDF'}</span>
              </span>
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(null) }} />
            </label>
            {error ? <p role="alert" className="rounded-[var(--radius-control)] bg-warning px-3 py-2 text-sm font-semibold text-warning-foreground">{error}</p> : null}
            <Button type="submit" size="lg" disabled={busy}>
              {step === 'uploading' ? 'Uploading…' : step === 'saving' ? 'Saving…' : replacing ? 'Replace deck' : 'Submit deck'}
            </Button>
            {replacing ? null : <p className="text-xs text-muted-foreground">You can replace your deck until the deadline. The latest one counts.</p>}
          </form>
        </Card>
      )}
    </Shell>
  )
}
