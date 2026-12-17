import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { materialAccessConfig, materialStorageObject } from './material-storage'

let serviceClient: SupabaseClient | null | undefined

/** The server-only Storage signer. Kept free of Next.js imports so the
 * evaluation pipeline, its tests and operator scripts can load it directly. */
function storageServiceClient(): SupabaseClient | null {
  if (serviceClient !== undefined) return serviceClient
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  serviceClient = url && key
    ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
    : null
  return serviceClient
}

type SignOptions = {
  /** Seconds the link stays valid. Defaults to the server read window. */
  seconds?: number
  /** Used only when the service-role key is unavailable (caller-scoped RLS). */
  db?: SupabaseClient | null
}

export class MaterialAccessError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MaterialAccessError'
  }
}

/**
 * A URL the server can download right now. Private Storage material gets a
 * short-lived signed link; anything else (examples, hosted video) is returned
 * as saved. Callers have already authorised the deck read.
 */
export async function materialReadUrl(fileUrl: string, options: SignOptions = {}): Promise<string> {
  const object = materialStorageObject(fileUrl)
  if (!object) return fileUrl
  const client = storageServiceClient() ?? options.db ?? null
  if (!client) throw new MaterialAccessError('Private deck storage needs SUPABASE_SERVICE_ROLE_KEY on the server')
  const seconds = options.seconds ?? materialAccessConfig.serverReadSeconds
  const { data, error } = await client.storage.from(object.bucket).createSignedUrl(object.path, seconds)
  if (error || !data?.signedUrl) {
    throw new MaterialAccessError(`Could not sign the deck file (${error?.message || 'no link returned'})`)
  }
  return data.signedUrl
}

/** Download saved material through a fresh signed link. */
export async function fetchMaterial(fileUrl: string, init?: RequestInit, options: SignOptions = {}): Promise<Response> {
  return fetch(await materialReadUrl(fileUrl, options), init)
}
