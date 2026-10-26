'use client'

import { Button } from '@/components/ui/button'

export function GrowthState({ loading, error, saving, updatedAt, reload }: {
  loading: boolean; error: string | null; saving: boolean; updatedAt: string | null; reload: () => void
}) {
  return <>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved work…</p> : null}
    {error ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p><Button type="button" variant="outline" size="sm" disabled={saving} onClick={reload}>Reload saved work</Button></div> : null}
    {saving ? <p role="status" className="text-xs text-muted-foreground">Saving…</p> : updatedAt && !error ? <p role="status" className="text-xs text-muted-foreground">Saved to your submission · {new Date(updatedAt).toLocaleString()}</p> : null}
  </>
}
