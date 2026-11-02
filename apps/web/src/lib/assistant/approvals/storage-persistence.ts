import type { SupabaseClient } from '@supabase/supabase-js'
import type { ApprovalDecision, ApprovalRequest, SurfaceContext } from '@/lib/assistant/runtime/state'
import { requiresApproval } from './policy'
import { ApprovalError, assistantSessionId, contextFingerprint, parseApprovalDecision, requestKey, validateStoredApproval } from './persistence'

export const SCOUT_STORAGE_BUCKET = 'scout-private'
const PROPOSAL_LIFETIME_MS = 30 * 60 * 1000
type Session = { ownerUserId: string; sessionId: string; status: 'active' }
type Proposal = { request: ApprovalRequest; fingerprint: string; expiresAt: number }
type StorageFailure = { status?: number; statusCode?: string | number; message?: string; originalError?: unknown } | null

async function downloadFailure(error: StorageFailure): Promise<StorageFailure> {
  // Blob downloads wrap the HTTP Response instead of decoding its JSON error.
  // The hosted API can use HTTP 400 with a body statusCode of 404 (NoSuchKey).
  if (error?.originalError instanceof Response) {
    const body = await error.originalError.clone().json().catch(() => null)
    if (body && typeof body === 'object') {
      return { status: error.originalError.status, statusCode: body.statusCode || body.code, message: body.message }
    }
  }
  return error
}

function missing(error: StorageFailure) {
  return error?.status === 404 || error?.statusCode === '404' || error?.statusCode === 404 ||
    error?.statusCode === 'NoSuchKey' || error?.message === 'Object not found'
}

function conflict(error: StorageFailure) {
  return error?.status === 409 || error?.statusCode === '409' || error?.statusCode === 409 ||
    error?.statusCode === 'ResourceAlreadyExists' || error?.statusCode === 'KeyAlreadyExists' ||
    error?.message === 'The resource already exists' || error?.message?.toLowerCase() === 'asset already exists'
}

/** Private, server-only objects. Exclusive object creation is the approval claim. */
export async function createStorageApprovalStore(db: SupabaseClient, ownerUserId: string) {
  const { data: bucket, error: bucketError } = await db.storage.getBucket(SCOUT_STORAGE_BUCKET)
  if (bucketError || !bucket || bucket.public !== false) throw new ApprovalError('Scout private storage is unavailable', 503)
  const files = db.storage.from(SCOUT_STORAGE_BUCKET)
  const sessionPath = (id: string) => {
    if (!assistantSessionId(id)) throw new ApprovalError('Invalid assistant session', 400)
    return `v1/sessions/${id}.json`
  }
  const proposalPath = (id: string, key: string) => `v1/proposals/${id}/${key}.json`
  const claimPath = (id: string, key: string) => `v1/claims/${id}/${key}.json`

  async function read<T>(path: string): Promise<T | null> {
    const { data, error } = await files.download(path, {}, { cache: 'no-store' })
    if (missing(await downloadFailure(error))) return null
    if (error || !data) throw new ApprovalError('Scout storage could not be read. Please retry.', 503)
    try { return JSON.parse(await data.text()) as T } catch { throw new ApprovalError('Scout storage record is invalid', 503) }
  }

  async function create(path: string, value: unknown) {
    const { error } = await files.upload(path, JSON.stringify(value), { contentType: 'application/json', cacheControl: '0', upsert: false })
    if (conflict(error)) return false
    if (error) throw new ApprovalError('Scout could not save its progress. Please retry.', 503)
    return true
  }

  async function ensureSession(sessionId: string, allowCreate = true) {
    const path = sessionPath(sessionId)
    let session = await read<Session>(path)
    if (!session && allowCreate) {
      const fresh: Session = { ownerUserId, sessionId, status: 'active' }
      session = await create(path, fresh) ? fresh : await read<Session>(path)
    }
    if (!session) throw new ApprovalError('Assistant session not found', 404)
    if (session.ownerUserId !== ownerUserId || session.sessionId !== sessionId) throw new ApprovalError('Forbidden: session belongs to another account', 403)
    if (session.status !== 'active') throw new ApprovalError('Assistant session is no longer active')
  }

  return {
    ensureSession,
    async persistPending(sessionId: string, context: SurfaceContext, requests: ApprovalRequest[]) {
      await ensureSession(sessionId, false)
      for (const request of requests) {
        const key = requestKey(request.id)
        if (!key || request.status !== 'pending' || !requiresApproval(request.toolCall)) throw new ApprovalError('Invalid approval proposal', 500)
        const proposal: Proposal = { request, fingerprint: contextFingerprint(context, request), expiresAt: Date.now() + PROPOSAL_LIFETIME_MS }
        if (!await create(proposalPath(sessionId, key), proposal)) throw new ApprovalError('Approval proposal already exists; request a revision')
      }
    },
    async claim(sessionId: string, context: SurfaceContext, value: unknown) {
      const { decision, key } = parseApprovalDecision(value)
      await ensureSession(sessionId, false)
      const stored = await read<Proposal>(proposalPath(sessionId, key))
      if (!stored) throw new ApprovalError('Approval is missing; request a revision')
      if (!Number.isFinite(stored.expiresAt) || stored.expiresAt <= Date.now()) throw new ApprovalError('Approval expired; request a revision')
      const accepted = validateStoredApproval(context, decision, stored, stored.request?.toolCall?.name)
      // Storage rejects concurrent uploads to the same key when upsert is false.
      // Keep the claim after success/rejection, including across process restarts.
      if (!await create(claimPath(sessionId, key), { ownerUserId, decision: decision.decision, claimedAt: Date.now() })) {
        throw new ApprovalError('Approval has already been claimed')
      }
      return accepted
    },
    async finish(sessionId: string, decision: ApprovalDecision, applied: boolean) {
      await ensureSession(sessionId, false)
      const key = requestKey(decision.requestId)
      if (!key || !await read(claimPath(sessionId, key))) throw new ApprovalError('Approval claim is unavailable', 503)
      if (decision.decision === 'reject' || applied) {
        if (!await create(`v1/results/${sessionId}/${key}.json`, { decision: decision.decision, applied, completedAt: Date.now() })) {
          throw new ApprovalError('Approval has already been completed')
        }
      } else {
        // Validation failed without exposing a patch; permit the same proposal again.
        const { error } = await files.remove([claimPath(sessionId, key)])
        if (error) throw new ApprovalError('Unable to release approval; request a revision', 503)
      }
    },
    async recordApproval(sessionId: string, approvalText: string, resultRef: string | null) {
      await ensureSession(sessionId, false)
      const id = crypto.randomUUID()
      await create(`v1/approvals/${sessionId}/${id}.json`, { approvalId: id, ownerUserId, actionType: 'create_profile', approvalText, resultRef, approvedAt: Date.now() })
      return id
    },
    async recordRun(sessionId: string, run: unknown) {
      await ensureSession(sessionId, false)
      await create(`v1/runs/${sessionId}/${crypto.randomUUID()}.json`, run)
    },
  }
}
