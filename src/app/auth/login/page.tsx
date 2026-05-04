'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
import { ROLE_HOME_ROUTE } from '@/lib/auth'
import { toast } from 'sonner'

export default function LoginPage() {
  const router = useRouter()
  const { user, profile, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!loading && user && profile?.role) {
      router.replace(ROLE_HOME_ROUTE[profile.role])
    }
  }, [loading, profile?.role, router, user])

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error
      toast.success('Logged in successfully')
      router.replace('/')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to login'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="trieval-page flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="trieval-pill w-fit">TriEval</p>
          <CardTitle className="mt-4 text-3xl font-black">Sign in</CardTitle>
          <CardDescription>Sign in to access your role workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleLogin}>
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
                required
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={submitting}
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <p className="text-sm text-gray-600 mt-4">
            Don&apos;t have an account?{' '}
            <Link href="/auth/signup" className="font-semibold text-[#163300] hover:underline">
              Create one
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
