'use client'

import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** The founder submit link of a team, copied to the clipboard. */
export function CopySubmitLinkButton({ token, label = 'Copy submit link', size = 'lg', variant = 'outline' }: {
  token: string
  label?: string
  size?: 'sm' | 'md' | 'lg'
  variant?: 'outline' | 'default'
}) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/submit/${token}`)
      toast.success('Submit link copied')
    } catch {
      toast.error('Could not copy the link')
    }
  }
  return (
    <Button type="button" variant={variant} onClick={() => { void copy() }} className={cn(variant === 'outline' && 'font-bold', size === 'lg' ? 'h-11' : size === 'md' ? 'h-10' : 'h-9 px-4')}>
      {size === 'sm' ? null : <Copy className="size-4" />}{label}
    </Button>
  )
}
