/** Spreadsheet-safe CSV. Quoting alone does not prevent formula execution.
 * Preserve numeric cells (including negative numbers); prefix dangerous text.
 * The original value remains intact after the protective apostrophe. */
export function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value)
  if (typeof value !== 'number' && (/^[\s\u0000-\u001f]*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text))) {
    text = `'${text}`
  }
  return `"${text.replace(/"/g, '""')}"`
}

// Keep ordinary fixed headers unchanged; dynamic headers need cell protection.
export function csvHeader(value: string): string {
  return /[,"\r\n]/u.test(value) || /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) || /^[\t\r\n]/u.test(value)
    ? csvCell(value) : value
}

export function csvTable(headers: string[], rows: unknown[][]): string {
  return [headers.map(csvHeader).join(','), ...rows.map(row => row.map(csvCell).join(','))].join('\n')
}
