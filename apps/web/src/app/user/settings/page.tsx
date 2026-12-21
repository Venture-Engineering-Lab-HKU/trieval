'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import { AccountSettingsScreen, type AccountTemplate } from '@/components/settings/account-settings-screen'
import type { ProfilesPayload } from '@/lib/profiles/editor-contracts'

export default function UserSettingsPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  const { user, profile, refreshProfile } = useAuth()
  const [saving, setSaving] = useState(false)
  const [fullName, setFullName] = useState('')
  const [organization, setOrganization] = useState('')
  const [password, setPassword] = useState('')
  const [templates, setTemplates] = useState<AccountTemplate[]>([])
  const [templatesState, setTemplatesState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const templateReadGeneration = useRef(0)
  const loadTemplates = useCallback(async () => {
    const generation = ++templateReadGeneration.current
    setTemplatesState('loading')
    try {
      const response = await authFetch('/api/user/evaluation-profiles')
      if (!response.ok) throw new Error('Failed to load templates')
      const payload = await response.json() as ProfilesPayload
      if (!Array.isArray(payload.profiles)) throw new Error('Invalid templates response')
      if (generation !== templateReadGeneration.current) return
      setTemplates(payload.profiles.map(profile => {
        const parts = payload.rubrics?.find(rubric => rubric.rubric_version_id === profile.rubric_version_id)?.metrics.length ?? 0
        const judges = profile.source_type === 'system' ? payload.systemJudges?.length ?? 0 : profile.default_system_judge_ids.length + profile.default_custom_judge_ids.length
        return { id: profile.profile_id, name: profile.name, system: profile.source_type === 'system', parts, judges }
      }))
      setTemplatesState('ready')
    } catch {
      if (generation !== templateReadGeneration.current) return
      setTemplates([])
      setTemplatesState('unavailable')
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    setFullName(profile?.full_name || '')
    setOrganization(profile?.organization || '')
  }, [authorized, profile?.full_name, profile?.organization])

  useEffect(() => {
    if (!authorized) return
    void loadTemplates()
    const generation = templateReadGeneration
    return () => { generation.current++ }
  }, [authorized, loadTemplates])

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

  if (!checking && !authorized) return null

  return <AccountSettingsScreen email={user?.email || ''} loading={checking}
    fullName={fullName} organization={organization} password={password} saving={saving}
    templates={templates} templatesState={templatesState} onFullNameChange={setFullName} onOrganizationChange={setOrganization}
    onPasswordChange={setPassword} onSaveProfile={saveProfile} onUpdatePassword={updatePassword} onRetryTemplates={() => void loadTemplates()} />
}
