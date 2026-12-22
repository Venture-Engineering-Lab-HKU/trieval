'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import { AccountSettingsScreen } from '@/components/settings/account-settings-screen'

export default function UserSettingsPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  const { user, profile, refreshProfile } = useAuth()
  const [saving, setSaving] = useState(false)
  const [fullName, setFullName] = useState('')
  const [organization, setOrganization] = useState('')
  const [password, setPassword] = useState('')
  useEffect(() => {
    if (!authorized) return
    setFullName(profile?.full_name || '')
    setOrganization(profile?.organization || '')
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

  if (!checking && !authorized) return null

  return <AccountSettingsScreen email={user?.email || ''} loading={checking}
    fullName={fullName} organization={organization} password={password} saving={saving}
    onFullNameChange={setFullName} onOrganizationChange={setOrganization}
    onPasswordChange={setPassword} onSaveProfile={saveProfile} onUpdatePassword={updatePassword} />
}
