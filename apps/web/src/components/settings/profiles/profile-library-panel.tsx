'use client'

import type { EvaluationProfile } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { LibraryBig, Plus, Search } from 'lucide-react'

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
      <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--radius-control)] bg-card shadow-sm">
        <div className="shrink-0 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                <LibraryBig className="size-4" />
                Library
              </div>
              <h2 className="mt-1 text-2xl font-semibold leading-none">Profiles</h2>
            </div>
            <Button size="icon-sm" onClick={onCreate} aria-label="Create profile" className="size-9 rounded-[var(--radius-control)]">
              <Plus className="size-4" />
            </Button>
          </div>
          <label className="mt-4 flex h-10 items-center gap-2 rounded-[var(--radius-control)] bg-muted px-3 shadow-sm">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input aria-label="Search profiles"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search profiles"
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
                  'group relative w-full rounded-[var(--radius-control)] px-3 py-3 text-left transition',
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-foreground hover:bg-secondary'
                )].join(" ")}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-sm font-semibold leading-5">{profile.name}</span>
                  <span className={cn(
                    'shrink-0 rounded-[var(--radius-control)] px-2 py-1 text-[10px] font-semibold uppercase',
                    active ? 'bg-card/10 text-primary-foreground' : 'bg-secondary text-muted-foreground'
                  )}
                  >
                    {profile.source_type === 'system' ? 'Default' : 'Custom'}
                  </span>
                </div>
                <p className={cn(
                  'mt-2 line-clamp-3 text-xs font-semibold leading-5',
                  active ? 'text-primary-foreground/65' : 'text-muted-foreground'
                )}
                >
                  {profile.purpose || profile.description || 'Reusable evaluation setup.'}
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
