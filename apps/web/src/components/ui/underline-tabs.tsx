import { cn } from '@/lib/utils'

/** In-page tabs with an underline under the open one (the caller shows the matching content). */
export function UnderlineTabs<T extends string>({ label, tabs, value, onChange, className }: {
  label: string
  tabs: ReadonlyArray<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <nav aria-label={label} className={cn('flex max-w-full min-w-0 flex-wrap gap-x-7 border-b border-border', className)}>
      {tabs.map(tab => (
        <button key={tab.value} type="button" data-tab={tab.value} aria-current={value === tab.value ? 'page' : undefined} onClick={() => onChange(tab.value)}
          className={cn('-mb-px inline-flex h-11 shrink-0 items-center border-b-[3px] border-transparent px-0.5 text-[0.9375rem] font-semibold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', value === tab.value && 'border-foreground font-extrabold text-foreground')}>
          {tab.label}
        </button>
      ))}
    </nav>
  )
}
