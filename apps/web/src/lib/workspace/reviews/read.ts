import { authFetch } from '@/lib/api-client'

// Only the deck listing has a legacy bare-array response. A failed or malformed
// read is not a successful empty collection; callers own its visible state.
export async function readReviewRows<T>(url: string, allowLegacyArray = false): Promise<T[]> {
  const response = await authFetch(url)
  if (!response.ok) throw new Error('Could not load review data')
  const payload = await response.json()
  const rows = allowLegacyArray && Array.isArray(payload) ? payload : payload?.data
  if (!Array.isArray(rows)) throw new Error('Invalid review data response')
  return rows
}
