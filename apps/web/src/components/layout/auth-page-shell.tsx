'use client'

import { useState, type ComponentProps, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EvidencePreview } from '@/components/marketing/evidence-preview'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export function AuthPageShell({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="trieval-auth grid min-h-[100svh] min-w-0 bg-card text-foreground lg:h-[100svh] lg:grid-cols-[minmax(0,46fr)_minmax(0,54fr)] lg:overflow-hidden">
      <aside className="relative hidden min-w-0 flex-col overflow-hidden bg-foreground px-14 pb-12 pt-9 text-background lg:flex">
        <Link href="/" className="z-10 w-fit rounded-sm text-[1.75rem] font-black leading-none tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
          TriEval
        </Link>

        {/* In the flow, not absolute: on short screens the picture is clipped instead of covering the headline. */}
        <div className="-ml-2 mt-[1.375rem] min-h-0 flex-1 overflow-hidden"><EvidencePreview variant="auth" /></div>

        <div className="mt-6">
          <h2 className="max-w-[32.5rem] text-[3.375rem] font-black leading-[3.5rem] tracking-[-0.045em]">{title}</h2>
          <p className="mt-[1.125rem] max-w-[26.25rem] text-[1.0625rem] font-semibold leading-[1.625rem] text-background/65">{description}</p>
        </div>

        <ol className="mt-7 flex flex-wrap items-center gap-[1.125rem] border-t border-background/15 pt-[1.375rem] text-[0.9375rem] font-bold">
          {['Upload', 'Review', 'Decide'].map((stage, index) => (
            <li key={stage} className="flex items-center gap-[1.125rem]">
              {index > 0 ? <ArrowRight aria-hidden="true" className="size-4 text-primary" /> : null}
              {stage}
            </li>
          ))}
        </ol>
      </aside>

      <div className="relative flex min-w-0 items-center justify-center px-6 pb-12 pt-28 sm:px-10 sm:py-24 lg:px-14 lg:py-8">
        <div className="absolute inset-x-6 top-6 flex items-center justify-between gap-4 sm:inset-x-10 lg:inset-x-14 lg:top-8 lg:justify-end">
          <Link href="/" className="rounded-sm text-xl font-black leading-none tracking-[-0.04em] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring lg:hidden">
            TriEval
          </Link>
          <Button asChild variant="ghost" className="h-10 rounded-[0.75rem] px-3.5 text-[0.9375rem] font-bold text-muted-foreground hover:bg-muted">
            <Link href="/">
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to home
            </Link>
          </Button>
        </div>
        {children}
      </div>
    </section>
  )
}

export function AuthFormSurface({
  title,
  description,
  children,
  footer,
}: {
  title: string
  description: string
  children: ReactNode
  footer: ReactNode
}) {
  return (
    <div className="w-full max-w-[27.5rem]">
      <h1 className="text-5xl font-black leading-[3.25rem] tracking-[-0.035em]">{title}</h1>
      <p className="mt-2.5 text-base font-semibold leading-6 text-muted-foreground">{description}</p>
      <div className="mt-9">{children}</div>
      <div className="mt-8 border-t border-foreground/10 pt-6 text-[0.9375rem] font-semibold leading-6 text-muted-foreground">
        {footer}
      </div>
    </div>
  )
}

// Auth routes share field geometry and password visibility; native input props
// retain each route's autocomplete, validation and controlled form state.
export function AuthInput({
  id,
  label,
  hint,
  type,
  className,
  ...props
}: ComponentProps<typeof Input> & { id: string; label: string; hint?: string }) {
  const [showPassword, setShowPassword] = useState(false)
  const isPassword = type === 'password'

  return (
    <Field id={id} label={label} hint={hint} labelClassName="text-[0.9375rem] font-extrabold" hintClassName="font-semibold">
      {(control) => (
        <div className="relative">
          <Input
            {...control}
            {...props}
            type={isPassword && showPassword ? 'text' : type}
            className={cn('h-14 rounded-[0.875rem] px-4 text-base font-medium', isPassword && 'pr-14', className)}
          />
          {isPassword ? (
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-1 top-1/2 size-9 -translate-y-1/2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              aria-controls={id}
            >
              {showPassword ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
            </Button>
          ) : null}
        </div>
      )}
    </Field>
  )
}
