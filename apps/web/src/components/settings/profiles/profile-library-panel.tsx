'use client'

import type { EvaluationProfile } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Plus, Search } from 'lucide-react'

export function ProfileLibraryPanel({
  profiles,
  totalProfiles,
  query,
  onQueryChange,
  selectedProfileId,
  onSelect,
  onCreate,
}: {
  profiles: EvaluationProfile[]
  totalProfiles: number
  query: string
  onQueryChange: (value: string) => void
  selectedProfileId: string
  onSelect: (profile: EvaluationProfile) => void
  onCreate: () => void
}) {
  return (
    <aside className="h-full min-h-0">
      <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--radius-control)] border border-border bg-card">
        <div className="shrink-0 p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-black">Templates</h2>
            </div>
            <Button size="icon-sm" onClick={onCreate} aria-label="Create profile" className="size-9 rounded-[var(--radius-control)]">
              <Plus className="size-4" />
            </Button>
          </div>
          <label className="mt-3 flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input aria-label="Search profiles"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search"
              className="min-w-0 flex-1 bg-transparent"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          {profiles.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 p-4 text-sm font-semibold leading-6 text-muted-foreground">
              No profiles match this search.
            </div>
          ) : null}
          {profiles.map((profile) => {
            const active = selectedProfileId === profile.profile_id
            return (
              <Button variant="ghost" size="sm"
                key={profile.profile_id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(profile)}
                className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                  'group relative w-full rounded-[0.5rem] px-3 py-2.5 text-left transition',
                  active
                    ? 'bg-muted text-foreground shadow-[inset_0_0_0_1px_var(--foreground)]'
                    : 'text-foreground hover:bg-muted'
                )].join(" ")}
              >
                <span className="block min-w-0 text-xs font-semibold leading-5">{profile.name}</span>
                <p className={cn(
                  'mt-0.5 line-clamp-2 text-[0.625rem] font-medium leading-4 text-muted-foreground'
                )}
                >
                  {profile.source_type === 'system' ? 'Ready-made' : 'Mine'} · {profile.judge_selection === 'manual' ? 'Choose judges' : 'Judge pool'}
                </p>
              </Button>
            )
          })}
          {profiles.length < totalProfiles ? (
            <div className="px-2 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Showing {profiles.length} of {totalProfiles}
            </div>
          ) : null}
        </div>
      </section>
    </aside>
  )
}
