'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
  const [submitting, setSubmitting] = useState(false)
  const [inviteLabel, setInviteLabel] = useState<string | null>(null)

  useEffect(() => {
    if (!inviteToken) return

    const loadInvite = async () => {
      const response = await fetch(`/api/invitations/${inviteToken}`)
      if (!response.ok) return
      const payload = await response.json()
      if (payload.email) setEmail(payload.email)
      if (payload.team_name) setInviteLabel(`Invitation to ${payload.team_name}`)
    }

    void loadInvite()
  }, [inviteToken])

  const handleSignup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)

    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            role: 'user',
            invitation_token: inviteToken || undefined,
          },
        },
      })

      if (error) throw error

      toast.success('Account created. Please login.')
      router.replace('/auth/login')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create account'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <p className="trieval-pill w-fit">TriEval</p>
        <CardTitle className="mt-4 text-3xl font-black">Create account</CardTitle>
        <CardDescription>
          {inviteLabel || 'Create one account for submissions, teams, and human reviews.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSignup}>
          <div className="space-y-2">
            <Label htmlFor="fullName">Full Name</Label>
            <Input
              id="fullName"
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={submitting}
          >
            {submitting ? 'Creating...' : 'Create Account'}
          </Button>
        </form>

        <p className="text-sm text-gray-600 mt-4">
          Already have an account?{' '}
          <Link href="/auth/login" className="font-semibold text-[#163300] hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  )
}

export default function SignupPage() {
  return (
    <div className="trieval-page flex items-center justify-center">
      <Suspense fallback={<div className="w-full max-w-md" />}>
        <SignupForm />
      </Suspense>
    </div>
  )
}
