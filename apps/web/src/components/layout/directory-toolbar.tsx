'use client'

import { useId } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { SegmentedFilter, type SegmentedFilterOption } from '@/components/ui/segmented-filter'
import { cn } from '@/lib/utils'

export type DirectoryFilterOption = SegmentedFilterOption

export function DirectoryToolbar({
  query,
  onQueryChange,
  searchLabel,
  filters,
  activeFilter,
  onFilterChange,
  className,
}: {
  query: string
  onQueryChange: (value: string) => void
  searchLabel: string
  filters: DirectoryFilterOption[]
  activeFilter: string
  onFilterChange: (value: string) => void
  className?: string
}) {
  const searchId = useId()
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-between gap-4', className)}>
      <div className="flex h-10 w-full max-w-80 items-center gap-2.5 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
        <label htmlFor={searchId} className="sr-only">{searchLabel}</label>
        <Search aria-hidden="true" className="size-4" />
        <Input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search"
          aria-label={searchLabel}
          className="border-0 bg-transparent pl-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
        />
      </div>
      <SegmentedFilter options={filters} value={activeFilter} onChange={onFilterChange} label="Filter results" />
    </div>
  )
}
