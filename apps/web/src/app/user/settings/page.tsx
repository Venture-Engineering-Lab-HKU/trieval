'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import { AccountSettingsScreen } from '@/components/settings/account-settings-screen'
import type { AccountTeamContext } from '@/lib/profiles/account-contracts'

export default function UserSettingsPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin'])
  const { user, profile, refreshProfile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [fullName, setFullName] = useState('')
  const [organization, setOrganization] = useState('')
  const [password, setPassword] = useState('')
  const [teams, setTeams] = useState<AccountTeamContext[]>([])

  const [teamsState, setTeamsState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const teamReadGeneration = useRef(0)
  const loadTeams = useCallback(async () => {
    const generation = ++teamReadGeneration.current
    setTeamsState('loading')
    try {
      const response = await authFetch('/api/user/team-contexts')
      if (!response.ok) throw new Error('Failed to load memberships')
      const payload = await response.json()
      if (!Array.isArray(payload.teams)) throw new Error('Invalid membership response')
      if (generation !== teamReadGeneration.current) return
      setTeams(payload.teams)
      setTeamsState('ready')
    } catch {
      if (generation !== teamReadGeneration.current) return
      setTeams([])
      setTeamsState('unavailable')
    } finally {
      if (generation === teamReadGeneration.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    setFullName(profile?.full_name || '')
    setOrganization(profile?.organization || '')

    void loadTeams()
    const generation = teamReadGeneration
    return () => { generation.current++ }
  }, [authorized, profile?.full_name, profile?.organization, loadTeams])

  const saveProfile = async () => {
    if (!user) return
    setSaving(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim() || null,
          organization: organization.trim() || null,
        })
        .eq('user_id', user.id)

      if (error) throw error
      await refreshProfile()
      toast.success('Profile updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  const updatePassword = async () => {
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setPassword('')
      toast.success('Password updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update password')
    } finally {
      setSaving(false)
    }
  }

  if (checking) return <PageLoader label="Opening account settings" />
  if (!authorized) return null
  if (loading) {
    return (
      <PageLoadingSkeleton
        label="Loading account settings"
        maxWidthClassName="max-w-[1760px]"
        statCount={3}
        actionCount={0}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonPanel rows={3} />
          <SkeletonPanel rows={2} />
          <SkeletonPanel rows={2} className="md:col-span-2" />
        </div>
      </PageLoadingSkeleton>
    )
  }

  return <AccountSettingsScreen email={user?.email || ''} named={Boolean(profile?.full_name)}
    fullName={fullName} organization={organization} password={password} saving={saving}
    teams={teams} teamsState={teamsState} onFullNameChange={setFullName} onOrganizationChange={setOrganization}
    onPasswordChange={setPassword} onSaveProfile={saveProfile} onUpdatePassword={updatePassword} onRetryTeams={() => void loadTeams()} />
}
