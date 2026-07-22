'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import {
  SettingsHero,
  SettingsPageShell,
  SettingsStatsGrid,
  SettingsSurface,
} from '@/components/settings/settings-shell'

type TeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy: 'entrepreneur_choice' | 'locked'
  locked_evaluation_mode: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

export default function UserSettingsPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin'])
  const { user, profile, refreshProfile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [fullName, setFullName] = useState('')
  const [organization, setOrganization] = useState('')
  const [password, setPassword] = useState('')
  const [teams, setTeams] = useState<TeamContext[]>([])

  useEffect(() => {
    if (!authorized) return
    setFullName(profile?.full_name || '')
    setOrganization(profile?.organization || '')

    authFetch('/api/user/team-contexts')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => setTeams(payload.teams || []))
      .catch(() => setTeams([]))
      .finally(() => setLoading(false))
  }, [authorized, profile?.full_name, profile?.organization])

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

  return (
    <SettingsPageShell>
      <SettingsHero
        eyebrow="Account"
        title="Settings"
        description="Manage your account identity, password, and team membership context. Team rubrics and evaluator settings live inside each team."
      >
        <SettingsStatsGrid
          columnsClassName="grid-cols-2 sm:grid-cols-3"
          items={[
            { label: 'Account', value: profile?.full_name ? 'Named' : 'Unnamed' },
            { label: 'Teams', value: String(teams.length), tone: teams.length > 0 ? 'success' : 'default' },
            { label: 'Email', value: user?.email ? 'Connected' : 'Missing' },
          ]}
        />
      </SettingsHero>

      <div className="grid gap-4 md:grid-cols-2">
        <SettingsSurface>
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-black">Account details</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">
                These details appear in team membership, evaluator, and submission records.
              </p>
            </div>
            <div className="grid gap-4">
              <div>
                <label htmlFor="email" className="text-sm font-black text-[#454745]">Email</label>
                <Input
                  id="email"
                  value={user?.email || ''}
                  disabled
                  className="mt-2 h-12 rounded-[18px] font-semibold"
                />
              </div>
              <div>
                <label htmlFor="fullName" className="text-sm font-black text-[#454745]">Display name</label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="mt-2 h-12 rounded-[18px] font-semibold"
                />
              </div>
              <div>
                <label htmlFor="organization" className="text-sm font-black text-[#454745]">Organization</label>
                <Input
                  id="organization"
                  value={organization}
                  onChange={(event) => setOrganization(event.target.value)}
                  className="mt-2 h-12 rounded-[18px] font-semibold"
                />
              </div>
            </div>
            <Button onClick={saveProfile} disabled={saving} className="w-full rounded-full font-black sm:w-auto">
              {saving ? 'Saving...' : 'Save profile'}
            </Button>
          </div>
        </SettingsSurface>

        <SettingsSurface>
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-black">Security</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">
                Change your password for this account.
              </p>
            </div>
            <div>
              <label htmlFor="password" className="text-sm font-black text-[#454745]">New password</label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                className="mt-2 h-12 rounded-[18px] font-semibold"
              />
            </div>
            <Button onClick={updatePassword} disabled={saving || !password} className="w-full rounded-full font-black sm:w-auto">
              {saving ? 'Saving...' : 'Update password'}
            </Button>
          </div>
        </SettingsSurface>

        <div className="md:col-span-2">
          <SettingsSurface>
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-black">Team memberships</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">
                Independent submissions use the system default rubric. Team submissions use the team&apos;s active rubric.
              </p>
            </div>
            {teams.length === 0 ? (
              <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-6 text-sm font-semibold text-[#454745]">
                You are not a member of any team yet.
              </div>
            ) : (
              <div className="space-y-3">
                {teams.map((team) => (
                  <div key={team.team_id} className="rounded-[22px] bg-[#fbfcf8] p-4">
                    <div className="font-black">{team.name}</div>
                    <div className="mt-1 text-sm font-semibold text-[#454745]">
                      {team.evaluation_mode_policy === 'locked' && team.locked_evaluation_mode
                        ? `Evaluation mode locked to ${team.locked_evaluation_mode.toUpperCase()}`
                        : 'Evaluation mode chosen during submission'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </SettingsSurface>
        </div>
      </div>
    </SettingsPageShell>
  )
}
