'use client'

import { Suspense, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { AuthFormSurface, AuthPageShell } from '@/components/layout/auth-page-shell'
import { BranchLoaderIcon, PageLoader } from '@/components/layout/page-loader'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'

function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const inviteToken = searchParams.get('invite') || searchParams.get('invitation_token')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [inviteLabel, setInviteLabel] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!inviteToken) return

    const loadInvite = async () => {
      const response = await fetch(`/api/invitations/${inviteToken}`)
      if (!response.ok) return
      const payload = await response.json()
      if (payload.email) setEmail(payload.email)
      if (payload.team_name) setInviteLabel(`You are joining ${payload.team_name}`)
    }

    void loadInvite()
  }, [inviteToken])

  const handleSignup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setErrorMessage(null)

    try {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            role: 'user',
            invitation_token: inviteToken || undefined,
          },
        },
      })

      if (error) throw error

      toast.success('Account created. Sign in to continue.')
      router.replace('/auth/login')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create your account'
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPageShell
      eyebrow={inviteLabel ? 'Team invitation' : 'Create your workspace'}
      title={inviteLabel ? 'Your team is ready for you.' : 'Start with evidence. End with clarity.'}
      description={inviteLabel || 'Create one account for submissions, team evaluation, human review, and decision-ready reports.'}
    >
      <AuthFormSurface
        eyebrow={inviteLabel ? 'Accept invitation' : 'Get started'}
        title="Create account"
        description={inviteLabel || 'Set up your TriEval identity. You can join or create teams after signing in.'}
        footer={(
          <p>
            Already have an account?{' '}
            <Link href="/auth/login" className="font-semibold text-success underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        )}
      >
        <form className="space-y-4 sm:space-y-5" onSubmit={handleSignup} aria-describedby={errorMessage ? 'signup-error' : undefined}>
          {errorMessage ? (
            <div id="signup-error" role="alert" className="flex gap-3 rounded-[var(--radius-control)] border border-border bg-danger-surface p-4 text-sm font-semibold text-destructive">
              <AlertCircle className="mt-0.5 size-5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <AuthInput
            id="fullName"
            label="Full name"
            type="text"
            value={fullName}
            onChange={setFullName}
            autoComplete="name"
            placeholder="Your name"
            icon={<UserRound className="size-5" />}
            invalid={Boolean(errorMessage)}
          />

          <AuthInput
            id="email"
            label="Email address"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            placeholder="you@example.com"
            icon={<Mail className="size-5" />}
            invalid={Boolean(errorMessage)}
          />

          <div className="space-y-2">
            <Label htmlFor="password" className="font-semibold text-muted-foreground">Password</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                minLength={8}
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
            <p className="text-xs font-semibold text-muted-foreground">Use eight or more characters.</p>
          </div>

          <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting}>
            {submitting ? <BranchLoaderIcon sizeClassName="size-5" /> : <ArrowRight className="size-5" />}
            {submitting ? 'Creating account' : inviteLabel ? 'Join team' : 'Create account'}
          </Button>
        </form>
      </AuthFormSurface>
    </AuthPageShell>
  )
}

function AuthInput({
  id,
  label,
  type,
  value,
  onChange,
  autoComplete,
  placeholder,
  icon,
  invalid,
}: {
  id: string
  label: string
  type: 'text' | 'email'
  value: string
  onChange: (value: string) => void
  autoComplete: string
  placeholder: string
  icon: ReactNode
  invalid: boolean
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="font-semibold text-muted-foreground">{label}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
        <Input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          autoCapitalize={type === 'email' ? 'none' : undefined}
          inputMode={type === 'email' ? 'email' : undefined}
          placeholder={placeholder}
          className="h-12 rounded-[var(--radius-control)] pl-12 pr-4 text-base font-semibold sm:h-14 sm:rounded-[var(--radius-control)]"
          aria-invalid={invalid}
          required
        />
      </div>
    </div>
  )
}

export default function SignupPage() {
  return (
    <Suspense fallback={<PageLoader label="Opening account creation" />}>
      <SignupForm />
    </Suspense>
  )
}
