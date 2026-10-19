'use client'

import type { EvaluationProfile, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Plus, Search } from 'lucide-react'

export function ProfileLibraryPanel({
  profiles,
  payload,
  totalProfiles,
  query,
  onQueryChange,
  selectedProfileId,
  onSelect,
  onCreate,
}: {
  profiles: EvaluationProfile[]
  payload: ProfilesPayload
  totalProfiles: number
  query: string
  onQueryChange: (value: string) => void
  selectedProfileId: string
  onSelect: (profile: EvaluationProfile) => void
  onCreate: () => void
}) {
  return (
    <aside className="h-full min-h-0">
      <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
        <div className="shrink-0 p-[1.375rem]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-black">Templates</h2>
            </div>
            <Button variant="outline" size="icon" data-open-create="true" onClick={onCreate} aria-label="Create profile" className="size-10 rounded-[var(--radius-control)]">
              <Plus className="size-4" />
            </Button>
          </div>
          <label className="mt-3 flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input aria-label="Search profiles"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search"
              className="h-full min-w-0 flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {profiles.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 p-4 text-sm font-semibold leading-6 text-muted-foreground">
              No profiles match this search.
            </div>
          ) : null}
          {(['custom', 'system'] as const).map((sourceType) => {
            const group = profiles.filter(profile => profile.source_type === sourceType)
            if (!group.length) return null
            return <div key={sourceType} className="mb-3">
              <p className="px-2 pb-1.5 text-xs font-bold text-muted-foreground">{sourceType === 'system' ? 'Ready-made' : 'Mine'}</p>
              <div className="space-y-1">{group.map((profile) => {
            const active = selectedProfileId === profile.profile_id
            const rubric = payload.rubrics.find(item => item.rubric_version_id === profile.rubric_version_id)
            const judgeCount = profile.source_type === 'system'
              ? (profile.default_system_judge_ids.length || payload.systemJudges.length)
              : payload.customJudges.filter(judge => judge.evaluation_profile_id === profile.profile_id || profile.default_custom_judge_ids.includes(judge.custom_judge_id)).length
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
                <span className="block min-w-0 text-sm font-semibold leading-5">{profile.name}</span>
                <p className={cn(
                  'mt-0.5 line-clamp-2 text-[0.625rem] font-medium leading-4 text-muted-foreground'
                )}
                >
                  {rubric?.metrics.length || 0} criteria · {judgeCount} judges
                </p>
              </Button>
            )
          })}</div></div>})}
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
