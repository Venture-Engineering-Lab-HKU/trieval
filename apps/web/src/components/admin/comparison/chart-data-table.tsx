// Uses exactly the plotted rows (including chart caps and rounding), not a new
// summary calculation. Native disclosure/table semantics work without SVGs.
export function ChartDataTable({ caption, columns, rows }: {
  caption: string
  columns: string[]
  rows: Array<Array<string | number>>
}) {
  if (rows.length === 0) return null
  return <details className="mt-4 min-w-0 border-t border-border pt-3">
    <summary className="min-h-11 cursor-pointer rounded-[var(--radius-control)] py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">View {caption.toLowerCase()}</summary>
    <div className="max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-border focus-visible:outline-2 focus-visible:outline-ring" role="region" aria-label={`${caption} table`} tabIndex={0}>
      <table className="w-full border-collapse text-left text-sm"><caption className="px-3 py-2 text-left text-muted-foreground">{caption}</caption><thead><tr>{columns.map(column => <th key={column} scope="col" className="border-b border-border bg-muted/40 px-3 py-2 font-semibold">{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, cell) => cell === 0 ? <th key={cell} scope="row" className="break-words border-b border-border px-3 py-2 font-medium">{value}</th> : <td key={cell} className="border-b border-border px-3 py-2 tabular-nums">{value}</td>)}</tr>)}</tbody></table>
    </div>
  </details>
}
