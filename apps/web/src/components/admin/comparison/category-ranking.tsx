'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import type { GroupCategoryRanking } from '@/lib/workspace/comparison/ranking-contracts'

export function CategoryRanking({ rankings, totalPdfs, onResults }: {
  rankings: GroupCategoryRanking[]
  totalPdfs: number
  onResults: (deckId: string) => void
}) {
  const headingId = useId()
  const [selectedId, setSelectedId] = useState('')
  const selected = rankings.find(ranking => ranking.id === selectedId) || rankings[0]
  return (
    <Card aria-labelledby={headingId}>
      <CardContent className="space-y-4 p-6 md:p-8">
        <div>
          <h2 id={headingId} className="text-lg font-semibold">Category ranking</h2>
          <p className="mt-2 text-sm text-muted-foreground">Compare submissions in this group using one judge’s saved category score. Highest score comes first; equal scores share a rank.</p>
        </div>
        {!selected ? <p role="status" className="text-sm text-muted-foreground">Ranking needs at least two completed PDFs scored by the same judge with matching evaluation settings. Older or incomplete reports may not qualify.</p> : <>
          <Field label="Rank by">{control => <NativeSelect {...control} value={selected.id} onChange={event => setSelectedId(event.currentTarget.value)}>
            {rankings.map((ranking, index) => <option key={ranking.id} value={ranking.id}>{ranking.category} · {ranking.judge} · Set {index + 1} ({ranking.rows.length} PDFs)</option>)}
          </NativeSelect>}</Field>
          <p role="status" className="text-sm text-muted-foreground">{selected.rows.length} of {totalPdfs} PDFs qualify for this ranking. Latest saved reports only. Model: {selected.model} · {selected.depth} review.</p>
          <div role="region" aria-label="Category ranking table" tabIndex={0} className="max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-border focus-visible:outline-2 focus-visible:outline-ring">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="px-4 py-3 text-left font-semibold">{selected.category} · {selected.judge}</caption>
              <thead className="bg-muted/40"><tr><th scope="col" className="px-4 py-3">Rank</th><th scope="col" className="px-4 py-3">Submission</th><th scope="col" className="px-4 py-3">Score / 10</th><th scope="col" className="px-4 py-3">Report</th></tr></thead>
              <tbody>{selected.rows.map(row => <tr key={row.deck_id} className="border-t border-border">
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{row.rank}{row.tied ? ' (tied)' : ''}</td>
                <th scope="row" className="break-words px-4 py-3 font-medium">{row.team_name}</th>
                <td className="px-4 py-3 tabular-nums">{row.score.toFixed(1)}</td>
                <td className="px-4 py-3"><Button variant="outline" size="sm" aria-label={`View results for ${row.team_name}`} onClick={() => onResults(row.deck_id)}>View results</Button></td>
              </tr>)}</tbody>
            </table>
          </div>
        </>}
        <p className="text-xs text-muted-foreground">Same category, judge, rubric, model and instructions. Missing scores are excluded. This rank describes this group’s pitch reviews; it does not measure global startup standing or chances of success.</p>
      </CardContent>
    </Card>
  )
}
