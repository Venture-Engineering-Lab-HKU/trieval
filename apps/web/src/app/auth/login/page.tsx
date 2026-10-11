'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { AuthFormSurface, AuthPageShell } from '@/components/layout/auth-page-shell'
import { BranchLoaderIcon, PageLoader } from '@/components/layout/page-loader'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
  const [showPassword, setShowPassword] = useState(false)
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
    return <PageLoader label={user ? 'Opening workspace' : 'Opening sign in'} />
  }

  return (
    <AuthPageShell
      eyebrow="Evaluation workspace"
      title="Return to the decisions that matter."
      description="Continue evaluating materials, coordinating reviewers, and turning evidence into clear next steps."
    >
      <AuthFormSurface
        eyebrow="Welcome back"
        title="Sign in"
        description="Use the email and password connected to your TriEval workspace."
        footer={(
          <p>
            New to TriEval?{' '}
            <Link href="/auth/signup" className="font-semibold text-success underline-offset-4 hover:underline">
              Create an account
            </Link>
          </p>
        )}
      >
        <form className="space-y-4 sm:space-y-5" onSubmit={handleLogin} aria-describedby={errorMessage ? 'login-error' : undefined}>
          {errorMessage ? (
            <div id="login-error" role="alert" className="flex gap-3 rounded-[var(--radius-control)] border border-border bg-danger-surface p-4 text-sm font-semibold text-destructive">
              <AlertCircle className="mt-0.5 size-5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="email" className="font-semibold text-muted-foreground">Email address</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                autoCapitalize="none"
                inputMode="email"
                placeholder="you@example.com"
                className="h-12 rounded-[var(--radius-control)] pl-12 pr-4 text-base font-semibold sm:h-14 sm:rounded-[var(--radius-control)]"
                aria-invalid={Boolean(errorMessage)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="font-semibold text-muted-foreground">Password</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="h-12 rounded-[var(--radius-control)] pl-12 pr-14 text-base font-semibold sm:h-14 sm:rounded-[var(--radius-control)]"
                aria-invalid={Boolean(errorMessage)}
                required
              />
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="inline-block h-auto min-w-0 whitespace-normal absolute right-2 top-1/2 grid min-w-0 size-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition hover:bg-success-surface hover:text-success focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </Button>
            </div>
          </div>

          <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting}>
            {submitting ? <BranchLoaderIcon sizeClassName="size-5" /> : <ArrowRight className="size-5" />}
            {submitting ? 'Signing in' : 'Open workspace'}
          </Button>
        </form>
      </AuthFormSurface>
    </AuthPageShell>
  )
}
