'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Copy, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { COMPETITION_SUBMIT_CONFIG as CONFIG } from '@/lib/workspace/competition/config'
import type { PublicCompetition, PublicEntry, SubmitPageData, SubmitResult } from '@/lib/workspace/competition/contracts'
import { DECK_FILE_ACCEPT, MAX_UPLOAD_LABEL, PPTX_FILE_MIME, isLegacyPptFile, isPptxFile, isPresentationFile, storageRefusalMessage } from '@/lib/workspace/materials'
import { convertStoredPresentation, isConvertedDeck, presentationExtension } from '@/lib/workspace/presentation-convert'

// The founder's page behind a team's submit link: one form, one deck, no
// account. After sending, the founder gets a private link to replace the deck
// until the deadline; the latest deck is the one scored and ranked.

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: SubmitPageData }


async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const payload = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !payload) throw new Error(payload?.error || fallback)
  return payload
}

function when(value: string | null) {
  return value ? new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : null
}

export function fileProblem(file: File | null): string | null {
  if (!file) return 'Choose your deck (PDF or PowerPoint).'
  const name = file.name.toLowerCase()
  if (/\.(pps|pot)$/.test(name)) return 'This is a PowerPoint show or template. Save it as .pptx or PDF and choose that.'
  if (name.endsWith('.key')) return 'This is a Keynote file. Export it as PowerPoint or PDF and choose that.'
  if (file.type !== 'application/pdf' && !name.endsWith('.pdf') && !isPresentationFile(file)) return 'Upload a PDF or a PowerPoint file.'
  if (file.size > CONFIG.maxFileBytes) return `The file is over ${MAX_UPLOAD_LABEL}.`
  return null
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[35rem] flex-col gap-6 px-6 pb-14 pt-9">
      <p className="text-[1.375rem] font-black leading-none tracking-[-0.02em]">TriEval</p>
      {children}
    </div>
  )
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('rounded-[var(--radius-panel)] border border-border bg-card px-7 py-6.5 text-card-foreground', className)}>{children}</section>
}

const pill = 'inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold leading-[1.2]'

function Header({ competition, entry }: { competition: PublicCompetition; entry: PublicEntry | null }) {
  const closes = when(competition.closesAt)
  const open = competition.state === 'open'
  return (
    <header className="flex flex-col items-start gap-3">
      <p className={cn(pill, open ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground')}>
        {competition.state === 'closed' ? 'Closed' : competition.state === 'not-open' ? `Opens ${when(competition.opensAt)}` : closes ? `Open · closes ${closes}` : 'Open'}
      </p>
      <h1 className="break-words text-[2rem] font-black leading-[1.08] tracking-[-0.04em] sm:text-[2.375rem]">{competition.name}</h1>
      <p className="break-words text-base font-semibold leading-6 text-muted-foreground">{competition.description || 'Send your pitch deck. You don\'t need an account.'}</p>
      {entry ? <p className="text-sm font-semibold leading-5">{entry.startupName}: {entry.versions} {entry.versions === 1 ? 'deck' : 'decks'} sent, latest {when(entry.submittedAt)}. The latest counts.</p> : null}
    </header>
  )
}

function Done({ result, replaceUrl, startupName, teamName }: { result: SubmitResult; replaceUrl: string; startupName: string; teamName: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <>
      <header className="flex flex-col items-start gap-3">
        <p className={cn(pill, 'bg-primary text-primary-foreground')}>{result.replaced ? 'Deck replaced' : 'Deck received'}</p>
        <h1 className="break-words text-[2rem] font-black leading-[1.08] tracking-[-0.04em] sm:text-[2.375rem]">Thanks{startupName.trim() ? `, ${startupName.trim()}` : ''}</h1>
        <p className="break-words text-base font-semibold leading-6 text-muted-foreground">{teamName} has your deck. Scoring has started.</p>
      </header>
      <Card className="grid gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-[min(16rem,100%)] flex-1 gap-1.5 text-[0.8125rem] font-bold">Your private link
            <Input readOnly value={replaceUrl} className="h-11 min-w-0 font-medium" onFocus={(event) => event.currentTarget.select()} />
          </label>
          <Button type="button" variant="outline" className="h-11 font-bold" onClick={() => { void navigator.clipboard.writeText(replaceUrl).then(() => setCopied(true), () => setCopied(false)) }}>
            <Copy className="size-4" />{copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        {replaceUrl ? <div><Button asChild variant="outline" className="h-11 font-bold"><a href={replaceUrl}><Upload className="size-4" />Replace deck</a></Button></div> : null}
      </Card>
      <p className="text-[0.8125rem] font-semibold leading-5 text-muted-foreground">You can replace your deck until the deadline. The latest one counts.<br />Keep this link private. It is the only way back to this page, and anyone with it can replace your deck.</p>
    </>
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
  const [step, setStep] = useState<'idle' | 'uploading' | 'converting' | 'saving'>('idle')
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

  if (load.state === 'loading') {
    return <Shell><div role="status" aria-label="Opening the submit page" className="flex flex-col gap-6"><div className="space-y-3"><Skeleton className="h-6 w-36 rounded-full" /><Skeleton className="h-10 w-4/5" /><Skeleton className="h-4 w-3/5" /></div><Skeleton className="h-96 w-full rounded-[var(--radius-panel)]" /></div></Shell>
  }
  if (load.state === 'error') return <Shell><Card><h1 className="text-xl font-black tracking-[-0.02em]">This link is not available</h1><p className="mt-2 text-sm font-semibold text-muted-foreground">{load.message}</p></Card></Shell>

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
      const fileType = isLegacyPptFile(file) ? 'application/vnd.ms-powerpoint' : isPptxFile(file) ? PPTX_FILE_MIME : 'application/pdf'
      const upload = await readJson<{ path: string; token: string }>(await fetch(`/api/submit/${encodeURIComponent(token)}/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ size: file.size, type: fileType }),
      }), 'Upload is unavailable. Try again.')
      const sent = await supabase.storage.from('pitch-decks').uploadToSignedUrl(upload.path, upload.token, file, { contentType: fileType })
      if (sent.error) throw new Error(storageRefusalMessage(sent.error) ? 'This file is too large for this site right now. Send a smaller file, or tell the organiser.' : 'Upload failed. Try again.')
      // A PowerPoint deck is converted to PDF on the site; the PDF is what gets saved and scored.
      let path = upload.path
      if (presentationExtension(path)) {
        setStep('converting')
        const converted = await convertStoredPresentation((input, init) => fetch(input, init), { path, token })
        if (isConvertedDeck(converted)) path = converted.path
        else if (isLegacyPptFile(file)) throw new Error(converted.reason === 'too-large' ? 'This file is too large to convert. Save it as PDF and send that.' : 'This old PowerPoint file could not be converted. Save it as .pptx or PDF and send that.')
      }
      setStep('saving')
      const saved = await readJson<SubmitResult>(await fetch(`/api/submit/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startupName, founderName, email, track, path, editToken: replacing ? editToken : undefined }),
      }), 'Your deck could not be saved. Try again.')
      setResult(saved)
      if (!replacing) window.history.replaceState(null, '', `/submit/${token}?entry=${saved.editToken}`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.')
    } finally {
      setStep('idle')
    }
  }

  const label = 'grid gap-1.5 text-[0.8125rem] font-bold'
  if (result) return <Shell><Done result={result} replaceUrl={replaceUrl} startupName={startupName} teamName={competition.name} /></Shell>

  return (
    <Shell>
      <Header competition={competition} entry={entry} />
      {competition.state !== 'open' ? (
        <Card><p className="text-sm font-bold">{competition.state === 'closed' ? 'This team has stopped taking decks.' : 'This team is not taking decks yet.'}</p></Card>
      ) : (
        <>
          <Card>
            <form className="grid gap-4.5" onSubmit={(event) => void submit(event)} noValidate>
              {replacing ? <h2 className="text-lg font-black tracking-[-0.02em]">Replace your deck</h2> : null}
              <label className={label}>Startup name
                <Input required value={startupName} maxLength={CONFIG.maxStartupName} onChange={(event) => setStartupName(event.target.value)} autoComplete="organization" placeholder="Your startup" className="h-11 font-medium" />
              </label>
              <div className="flex min-w-0 flex-wrap gap-3">
                <label className={cn(label, 'min-w-[min(12rem,100%)] flex-1')}>Your name
                  <Input required value={founderName} maxLength={CONFIG.maxFounderName} onChange={(event) => setFounderName(event.target.value)} autoComplete="name" className="h-11 font-medium" />
                </label>
                <label className={cn(label, 'min-w-[min(12rem,100%)] flex-1')}>Email{replacing ? ' (blank keeps yours)' : ''}
                  <Input required={!replacing} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" className="h-11 font-medium" />
                </label>
              </div>
              {competition.tracks.length ? (
                <label className={label}>Track
                  <select required value={track} onChange={(event) => setTrack(event.target.value)} className="h-11 rounded-[var(--radius-control)] border border-input bg-card px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                    <option value="">Pick a track</option>
                    {competition.tracks.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
              ) : null}
              <label className={cn(label, 'cursor-pointer')}>Pitch deck
                <span className="flex min-w-0 flex-wrap items-center justify-between gap-3.5 rounded-2xl border-2 border-dashed border-foreground/40 bg-muted/60 px-5 py-4.5 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
                  <span className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Upload className="size-[1.125rem]" /></span>
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-bold leading-5">{file ? file.name : 'Choose your deck'}</span>
                      <span className="mt-0.5 block text-xs font-semibold leading-4 text-muted-foreground">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `One PDF or PowerPoint file, up to ${MAX_UPLOAD_LABEL}`}</span>
                    </span>
                  </span>
                  <span aria-hidden="true" className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-input bg-card px-4 text-sm font-bold">{file ? 'Change file' : 'Choose file'}</span>
                </span>
                <input type="file" accept={DECK_FILE_ACCEPT} className="sr-only" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(null) }} />
              </label>
              {error ? <p role="alert" className="rounded-[var(--radius-control)] bg-danger-surface px-3 py-2.5 text-sm font-bold text-destructive">{error}</p> : null}
              <Button type="submit" disabled={busy} className="h-13 rounded-[0.875rem] text-base">
                {step === 'uploading' ? 'Uploading' : step === 'converting' ? 'Converting to PDF' : step === 'saving' ? 'Saving' : replacing ? 'Replace deck' : 'Send deck'}
              </Button>
            </form>
          </Card>
          {replacing ? null : <p className="text-[0.8125rem] font-semibold leading-5 text-muted-foreground">After you send it, you get a private link. You can replace your deck with it until the deadline.</p>}
        </>
      )}
    </Shell>
  )
}
