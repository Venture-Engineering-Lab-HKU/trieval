'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageLoader } from '@/components/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
import {
  SettingsHero,
  SettingsPageShell,
  SettingsStatsGrid,
  SettingsSurface,
} from '@/components/settings-shell'

type TeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy: 'entrepreneur_choice' | 'locked'
  locked_evaluation_mode: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

function roleLabel(role: string) {
  if (role === 'team_admin' || role === 'admin') return 'Team Admin'
  return role.replace('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export default function EntrepreneurSettingsPage() {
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

    authFetch('/api/entrepreneur/team-contexts')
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

  if (checking || loading) return <PageLoader label="Loading account settings" />
  if (!authorized) return null

  return (
    <SettingsPageShell>
      <SettingsHero
        eyebrow="Account"
        title="Settings"
        description="Manage your account details, password, roles, and team memberships. Rubrics and judges are configured by Team Admins."
      >
        <SettingsStatsGrid
          items={[
            { label: 'Roles', value: String(profile?.roles.length || 0) },
            { label: 'Teams', value: String(teams.length), tone: teams.length > 0 ? 'success' : 'default' },
            { label: 'Active view', value: profile ? roleLabel(profile.active_role) : '—' },
          ]}
        />
      </SettingsHero>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <SettingsSurface>
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-black">Profile</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">
                These details are used across submissions and team membership records.
              </p>
            </div>
            <div className="grid gap-4">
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
            <Button onClick={saveProfile} disabled={saving} className="rounded-full font-black">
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
            <Button onClick={updatePassword} disabled={saving || !password} className="rounded-full font-black">
              {saving ? 'Saving...' : 'Update password'}
            </Button>
          </div>
        </SettingsSurface>

        <SettingsSurface>
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-black">Roles</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">
                Switch views from the top navigation when your account has multiple roles.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(profile?.roles || []).map((role) => (
                <span key={role} className="rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] px-4 py-2 text-sm font-black">
                  {roleLabel(role)}
                </span>
              ))}
            </div>
          </div>
        </SettingsSurface>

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
    </SettingsPageShell>
  )
}
