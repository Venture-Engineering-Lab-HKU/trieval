import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type PageWidth = 'form' | 'reading' | 'standard' | 'editor' | 'wide' | 'full'
const WIDTH_CLASSES: Record<PageWidth, string> = {
  form: 'trieval-width-form', reading: 'trieval-width-reading', standard: 'trieval-width-standard',
  editor: 'trieval-width-editor', wide: 'trieval-width-wide', full: 'max-w-none',
}
// Existing public shell props remain supported while their callers migrate.
const LEGACY_WIDTHS: Record<string, PageWidth> = {
  'max-w-[480px]': 'form', 'max-w-[880px]': 'reading', 'max-w-[1200px]': 'standard',
  'max-w-7xl': 'standard', 'max-w-[1280px]': 'standard', 'max-w-[1440px]': 'editor',
  'max-w-[1600px]': 'wide', 'max-w-[1680px]': 'wide', 'max-w-[1720px]': 'wide',
  'max-w-[1760px]': 'wide', 'max-w-none': 'full',
}

export function PageContainer({ children, width = 'standard', className, maxWidthClassName }: {
  children: ReactNode; width?: PageWidth; className?: string; maxWidthClassName?: string
}) {
  const legacyWidth = maxWidthClassName && LEGACY_WIDTHS[maxWidthClassName]
  return <div className={cn('@container mx-auto w-full min-w-0', WIDTH_CLASSES[legacyWidth || width], maxWidthClassName && !legacyWidth && maxWidthClassName, className)}>{children}</div>
}

export function PageFrame({ children, width = 'standard', className, contentClassName = 'space-y-6', maxWidthClassName }: {
  children: ReactNode; width?: PageWidth; className?: string; contentClassName?: string; maxWidthClassName?: string
}) {
  return (
    <div className={cn('trieval-page-frame text-foreground', className)}>
      <PageContainer width={width} maxWidthClassName={maxWidthClassName} className={contentClassName}>{children}</PageContainer>
    </div>
  )
}
