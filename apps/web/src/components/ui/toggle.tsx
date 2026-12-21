import { cn } from '@/lib/utils'

/** An on/off switch. The label names what it switches; the caller owns the change. */
export function Toggle({ checked, label, disabled = false, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cn('relative h-[1.625rem] w-11 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50', checked ? 'bg-foreground' : 'bg-neutral-surface')}>
      <span aria-hidden="true" className={cn('absolute top-[0.1875rem] size-5 rounded-full bg-card transition-[left]', checked ? 'left-[1.3125rem]' : 'left-[0.1875rem]')} />
    </button>
  )
}
