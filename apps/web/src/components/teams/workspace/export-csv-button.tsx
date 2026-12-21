'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { authFetch } from '@/lib/api-client'

export function ExportCsvButton({ cohortId }: { cohortId: string }) {
  const [exporting, setExporting] = useState(false)

  const exportCsv = async () => {
    setExporting(true)
    try {
      const res = await authFetch(`/api/exports/evaluations?cohort_id=${cohortId}`)
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to export CSV')
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `team-evaluations-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to export CSV')
    } finally {
      setExporting(false)
    }
  }

  return (
    <Button type="button" variant="outline" className="h-10 font-bold" onClick={exportCsv} disabled={exporting}>
      <Download className="size-4" />
      {exporting ? 'Exporting' : 'Export'}
    </Button>
  )
}
