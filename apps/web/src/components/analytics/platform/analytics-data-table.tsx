import type { ReactNode } from 'react'

// A native disclosure/table is the readable counterpart to each visual chart.
// Rows must be the chart's actual projected data, not a separate calculation.
export function AnalyticsDataTable({ caption, columns, rows, summary }: {
  caption: string; columns: string[]; rows: ReactNode[][]; summary?: string
}) {
  return (
    <details className="min-w-0 rounded-[var(--radius-control)] border border-border p-4">
      <summary className="cursor-pointer rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{summary || `View ${caption.toLowerCase()} data`}</summary>
      <div className="mt-4 min-w-0 overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" role="region" aria-label={caption} tabIndex={0}>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead><tr className="border-b border-border">{columns.map(column => <th key={column} scope="col" className="p-2">{column}</th>)}</tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index} className="border-b border-border">
            {row.map((cell, column) => column === 0 ? <th key={column} scope="row" className="break-words p-2 font-normal">{cell}</th> : <td key={column} className="break-words p-2">{cell}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}
