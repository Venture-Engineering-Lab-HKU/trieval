'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, ArrowRight } from 'lucide-react'
import { AuthFormSurface, AuthInput, AuthPageShell } from '@/components/layout/auth-page-shell'
import { BranchLoaderIcon, PageLoader } from '@/components/layout/page-loader'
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
      title={inviteLabel ? 'Better decisions, together.' : 'Every score. Backed by evidence.'}
      description="Evaluate submissions with your rubric. Bring automated and human reviews together."
    >
      <AuthFormSurface
        title="Create account"
        description={inviteLabel || 'One account for your submissions and reviews.'}
        footer={(
          <p>
            Already have an account?{' '}
            <Link href="/auth/login" className="font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              Sign in
            </Link>
          </p>
        )}
      >
        <form className="space-y-[1.375rem]" onSubmit={handleSignup} aria-describedby={errorMessage ? 'signup-error' : undefined}>
          {errorMessage ? (
            <div id="signup-error" role="alert" className="flex gap-3 rounded-[var(--radius-control)] border border-destructive/30 bg-card px-4 py-3.5 text-[0.9375rem] font-bold leading-[1.375rem] text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <AuthInput
            id="fullName"
            name="name"
            label="Full name"
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            autoComplete="name"
            placeholder="Your name"
            aria-invalid={Boolean(errorMessage)}
            required
          />

          <AuthInput
            id="email"
            name="email"
            autoCapitalize="none"
            inputMode="email"
            label="Email address"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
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
            autoComplete="new-password"
            placeholder="Create a password"
            minLength={8}
            hint="Use at least 8 characters."
            aria-invalid={Boolean(errorMessage)}
            required
          />

          <Button type="submit" size="lg" className="mt-1.5 h-14 w-full rounded-[var(--radius-control)] text-[1.0625rem] font-extrabold transition-transform hover:scale-[1.02]" disabled={submitting}>
            {submitting ? 'Creating account' : inviteLabel ? 'Join team' : 'Create account'}
            {submitting ? <BranchLoaderIcon sizeClassName="size-5" /> : <ArrowRight aria-hidden="true" className="size-5" />}
          </Button>
        </form>
      </AuthFormSurface>
    </AuthPageShell>
  )
}


export default function SignupPage() {
  return (
    <Suspense fallback={<PageLoader variant="screen" label="Opening account creation" />}>
      <SignupForm />
    </Suspense>
  )
}
