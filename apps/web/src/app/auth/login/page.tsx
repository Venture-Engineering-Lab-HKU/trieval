'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight } from 'lucide-react'
import { AuthFormSurface, AuthInput, AuthPageShell } from '@/components/layout/auth-page-shell'
import { BranchLoaderIcon, PageLoader } from '@/components/layout/page-loader'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import { ROLE_HOME_ROUTE } from '@/lib/auth'
import { toast } from 'sonner'

export default function LoginPage() {
  const router = useRouter()
  const { user, profile, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (loading || !user || !profile?.role) return

    const destination = profile.role === 'super_admin'
      ? ROLE_HOME_ROUTE.super_admin
      : profile.active_role
        ? ROLE_HOME_ROUTE[profile.active_role]
        : ROLE_HOME_ROUTE[profile.role]

    router.replace(destination)
  }, [loading, profile?.active_role, profile?.role, router, user])

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setErrorMessage(null)

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (error) throw error
      toast.success('Signed in successfully')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to sign in'
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading || (user && profile?.role)) {
    return <PageLoader variant="screen" label={user ? 'Opening workspace' : 'Opening sign in'} />
  }

  return (
    <AuthPageShell
      title="Pick up where you left off."
      description="Your submissions, reviews and decisions. Together in one workspace."
    >
      <AuthFormSurface
        title="Sign in"
        description="Welcome back to your workspace."
        footer={(
          <p>
            New to TriEval?{' '}
            <Link href="/auth/signup" className="font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              Create an account
            </Link>
          </p>
        )}
      >
        <form className="space-y-[1.375rem]" onSubmit={handleLogin} aria-describedby={errorMessage ? 'login-error' : undefined}>
          {errorMessage ? (
            <div id="login-error" role="alert" className="flex gap-3 rounded-[var(--radius-control)] border border-destructive/30 bg-card px-4 py-3.5 text-[0.9375rem] font-bold leading-[1.375rem] text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <AuthInput
            id="email"
            name="email"
            label="Email address"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            inputMode="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errorMessage)}
            required
          />

          <AuthInput
            id="password"
            name="password"
            label="Password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            placeholder="Enter your password"
            aria-invalid={Boolean(errorMessage)}
            required
          />

          <Button type="submit" size="lg" className="mt-1.5 h-14 w-full rounded-[var(--radius-control)] text-[1.0625rem] font-extrabold transition-transform hover:scale-[1.02]" disabled={submitting}>
            {submitting ? 'Signing in' : 'Open workspace'}
            {submitting ? <BranchLoaderIcon sizeClassName="size-5" /> : <ArrowRight aria-hidden="true" className="size-5" />}
          </Button>
        </form>
      </AuthFormSurface>
    </AuthPageShell>
  )
}
