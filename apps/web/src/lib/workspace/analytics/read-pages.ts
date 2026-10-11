type Page = { data: unknown; error: unknown; count: number | null }
const PAGE_SIZE = 500
const MAX_ROWS = 10_000

/** Exact counts detect row caps and changing totals; stable ID ordering and
 * duplicate checks guard page overlap. This is not a database snapshot. */
export async function readAnalyticsPages<T>(read: (from: number, to: number) => PromiseLike<Page>, valid: (row: unknown) => boolean, idField: string): Promise<T[]> {
  const rows: T[] = [], ids = new Set<string>()
  let expected: number | null = null
  for (let from = 0; ; from += PAGE_SIZE) {
    const result = await read(from, from + PAGE_SIZE - 1)
    if (result.error || result.count === null || !Number.isSafeInteger(result.count) || result.count < 0 || result.count > MAX_ROWS) {
      throw new Error('Analytics rows unavailable or range too large; select a shorter range')
    }
    if (expected !== null && result.count !== expected) throw new Error('Analytics changed while reading; retry')
    expected = result.count
    const page = result.data === null ? [] : result.data
    if (!Array.isArray(page) || !page.every(valid) || page.length > PAGE_SIZE) throw new Error('Analytics rows unavailable')
    for (const row of page) {
      const id = (row as Record<string, unknown>)[idField]
      if (typeof id !== 'string' || ids.has(id)) throw new Error('Analytics pages overlap; retry')
      ids.add(id); rows.push(row as T)
    }
    if (rows.length > expected) throw new Error('Analytics count does not match rows; retry')
    if (rows.length === expected) return rows
    if (page.length !== PAGE_SIZE) throw new Error('Analytics page was truncated; retry')
  }
}
