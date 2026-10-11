type ExportPage = { data: unknown; error: unknown; count: number | null }

/** Bounded, fail-closed export reads. Exact counts and unique IDs detect row
 * caps, overlap and count drift. Independent requests are not a DB snapshot. */
export async function readExportPages<T>(read: (from: number, to: number) => PromiseLike<ExportPage>, idField: string): Promise<T[]> {
  const rows: T[] = [], ids = new Set<string>()
  let expected: number | null = null
  for (let from = 0; ; from += 500) {
    const result = await read(from, from + 499)
    if (result.error) throw new Error('Export source unavailable')
    if (!Number.isSafeInteger(result.count) || result.count === null || result.count < 0 || result.count > 10_000) {
      throw new Error('Export exceeds the safe limit or its coverage is unavailable; narrow the selection')
    }
    if (expected !== null && expected !== result.count) throw new Error('Export changed while reading; retry')
    expected = result.count
    const page = result.data === null ? [] : result.data
    if (!Array.isArray(page) || page.length > 500) throw new Error('Export rows unavailable')
    for (const row of page) {
      const id = row && typeof row === 'object' && !Array.isArray(row) ? row[idField] : null
      if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('Export IDs are invalid or pages overlap; retry')
      ids.add(id); rows.push(row as T)
    }
    if (rows.length > expected) throw new Error('Export count does not match rows; retry')
    if (rows.length === expected) return rows
    if (page.length !== 500) throw new Error('Export was truncated; no partial file was produced')
  }
}
