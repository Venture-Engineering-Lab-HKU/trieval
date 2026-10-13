'use client'

import { useState, type ComponentProps, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
    <section className="trieval-auth grid min-h-[100svh] min-w-0 bg-background text-foreground lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <aside className="hidden min-w-0 flex-col bg-foreground px-12 py-9 text-background lg:flex xl:px-16">
        <Link href="/" className="w-fit rounded-sm text-3xl font-bold leading-none tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
          TriEval
        </Link>

        <div className="flex flex-1 items-center py-16">
          <div className="max-w-[var(--width-form)]">
            <h2 className="text-5xl font-black leading-[1.04] tracking-tight xl:text-6xl 2xl:text-7xl">
              {title}
            </h2>
            <p className="mt-6 max-w-sm text-lg leading-relaxed text-background/70">
              {description}
            </p>
          </div>
        </div>

        <ol className="flex flex-wrap items-center gap-5 border-t border-background/20 pt-6 text-sm font-medium">
          {['Upload', 'Review', 'Decide'].map((stage, index) => (
            <li key={stage} className="flex items-center gap-5">
              {index > 0 ? <ArrowRight aria-hidden="true" className="size-4 text-primary" /> : null}
              {stage}
            </li>
          ))}
        </ol>
      </aside>

      <div className="relative flex min-w-0 items-center justify-center px-6 pb-12 pt-28 sm:px-10 sm:py-28 lg:px-12 xl:px-16">
        <div className="absolute inset-x-6 top-6 flex items-center justify-between gap-4 sm:inset-x-10 lg:inset-x-12 lg:top-8 lg:justify-end xl:inset-x-16">
          <Link href="/" className="rounded-sm text-2xl font-bold leading-none tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring lg:hidden">
            TriEval
          </Link>
          <Button asChild variant="ghost" className="rounded-full text-muted-foreground hover:bg-muted">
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
    <div className="w-full max-w-[var(--width-form)]">
      <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{title}</h1>
      <p className="mt-3 text-base leading-6 text-muted-foreground">{description}</p>
      <div className="mt-8 sm:mt-10">{children}</div>
      <div className="mt-8 border-t border-border pt-6 text-sm leading-6 text-muted-foreground">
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
    <Field id={id} label={label} hint={hint}>
      {(control) => (
        <div className="relative">
          <Input
            {...control}
            {...props}
            type={isPassword && showPassword ? 'text' : type}
            className={cn('h-14 px-4 text-base font-normal md:text-base', isPassword && 'pr-14', className)}
          />
          {isPassword ? (
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:bg-muted hover:text-foreground"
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
