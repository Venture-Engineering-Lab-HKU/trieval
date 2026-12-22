import { createHash, randomBytes } from 'node:crypto'
import { COMPETITION_SUBMIT_CONFIG as CONFIG } from './config'
import type { CompetitionState } from './contracts'

// Pure checks for the submit link, shared by the API routes and tests.

export const newToken = () => randomBytes(24).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export const isToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(value)

export function competitionState(input: { status?: string | null; opensAt?: string | null; closesAt?: string | null }, now = Date.now()): CompetitionState {
  if (input.status && input.status !== 'active') return 'closed'
  if (input.opensAt && Date.parse(input.opensAt) > now) return 'not-open'
  if (input.closesAt && Date.parse(input.closesAt) <= now) return 'closed'
  return 'open'
}

const clean = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

export function cleanTracks(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []
  const out: string[] = []
  for (const item of list) {
    const track = clean(item, CONFIG.maxTrackName)
    if (track && !out.some((kept) => kept.toLowerCase() === track.toLowerCase())) out.push(track)
  }
  return out.slice(0, CONFIG.maxTracks)
}

export type EntryInput = { startupName: string; founderName: string; email: string; track: string | null; path: string }

/** Validates a founder's form. Returns the cleaned entry or the first problem. */
export function readEntryInput(body: Record<string, unknown>, tracks: string[], cohortId: string, replacing = false): { entry: EntryInput } | { error: string } {
  const startupName = clean(body.startupName, CONFIG.maxStartupName)
  const founderName = clean(body.founderName, CONFIG.maxFounderName)
  const email = clean(body.email, 254).toLowerCase()
  const track = clean(body.track, CONFIG.maxTrackName) || null
  const path = typeof body.path === 'string' ? body.path : ''
  if (!startupName) return { error: 'Add your startup name.' }
  if (!founderName) return { error: 'Add your name.' }
  // A replacement may leave the email blank to keep the one saved.
  if (!(replacing && !email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Add a valid email.' }
  if (tracks.length && (!track || !tracks.includes(track))) return { error: 'Pick a track.' }
  if (!isUploadPath(path, cohortId)) return { error: 'Upload your deck again.' }
  return { entry: { startupName, founderName, email, track: tracks.length ? track : null, path } }
}

/** Where one deck is stored. The ending says what the file is: .pdf, or .pptx / .ppt for a PowerPoint deck. */
export const uploadPath = (cohortId: string, extension: 'pdf' | 'pptx' | 'ppt' = 'pdf') => `${CONFIG.storageFolder}/${cohortId}/${Date.now()}-${randomBytes(8).toString('hex')}.${extension}`

export function isUploadPath(path: string, cohortId: string) {
  const prefix = `${CONFIG.storageFolder}/${cohortId}/`
  return path.startsWith(prefix) && /^\d{10,}-[0-9a-f]{16}\.(?:pdf|pptx|ppt)$/.test(path.slice(prefix.length))
}
