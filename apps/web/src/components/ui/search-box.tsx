'use client'

import { useId } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from './input'

/** A search field with its icon. The label is read out; the placeholder is the hint. */
export function SearchBox({ label, placeholder, value, onChange, className }: { label: string; placeholder?: string; value: string; onChange: (value: string) => void; className?: string }) {
  const id = useId()
  return (
    <div className={cn('flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2', className)}>
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <label htmlFor={id} className="sr-only">{label}</label>
      <Input id={id} type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder ?? label} className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
    </div>
  )
}
