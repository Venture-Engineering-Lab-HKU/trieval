'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ContentState } from '@/components/layout/content-state'
import type { AccountTeamContext } from '@/lib/profiles/account-contracts'
import { PageHeader } from '@/components/layout/page-header'
import { SettingsActionRow, SettingsPageShell, SettingsSectionHeader, SettingsSurface } from './settings-shell'

export function AccountSettingsScreen({
  email, fullName, organization, password, saving, teams, teamsState,
  onFullNameChange, onOrganizationChange, onPasswordChange, onSaveProfile, onUpdatePassword, onRetryTeams,
}: {
  email: string
  fullName: string
  organization: string
  password: string
  saving: boolean
  teams: AccountTeamContext[]
  teamsState: 'loading' | 'ready' | 'unavailable'
  onFullNameChange: (value: string) => void
  onOrganizationChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSaveProfile: () => void
  onUpdatePassword: () => void
  onRetryTeams: () => void
}) {
  return <SettingsPageShell>
    <PageHeader title="Settings" variant="plain" />
    <div className="mt-5 grid min-w-0 items-start gap-5 @3xl:grid-cols-2">
      <div className="grid min-w-0 gap-5">
        <SettingsSurface>
          <div className="min-w-0 space-y-5" aria-busy={saving}>
            <SettingsSectionHeader title="Account details" subtitle="Manage the identity shown across teams, reviews, and reports." />
            <Field id="email" label="Email">{(control) => <Input {...control} value={email} disabled />}</Field>
            <Field id="fullName" label="Display name">
              {(control) => <Input {...control} value={fullName} onChange={event => onFullNameChange(event.target.value)} />}
            </Field>
            <Field id="organization" label="Organization">
              {(control) => <Input {...control} value={organization} onChange={event => onOrganizationChange(event.target.value)} />}
            </Field>
            <SettingsActionRow><Button type="button" onClick={onSaveProfile} disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</Button></SettingsActionRow>
          </div>
        </SettingsSurface>
        <SettingsSurface>
          <div className="min-w-0 space-y-5" aria-busy={saving}>
            <SettingsSectionHeader title="Password" subtitle="Use at least eight characters for your new password." />
            <Field id="password" label="New password">
              {(control) => <Input {...control} type="password" value={password} onChange={event => onPasswordChange(event.target.value)} minLength={8} autoComplete="new-password" />}
            </Field>
            <SettingsActionRow><Button type="button" onClick={onUpdatePassword} disabled={saving || !password}>{saving ? 'Saving...' : 'Update password'}</Button></SettingsActionRow>
          </div>
        </SettingsSurface>
      </div>
      <div className="grid min-w-0 gap-5">
      <SettingsSurface>
        <div className="min-w-0 space-y-5">
          <SettingsSectionHeader title="Templates" subtitle="Your own judges, rubrics and instructions for submissions." />
          <div><Button asChild variant="outline"><Link href="/user/evaluation-profiles">Open templates</Link></Button></div>
        </div>
      </SettingsSurface>
      <SettingsSurface>
          <div className="min-w-0 space-y-5">
            <SettingsSectionHeader title="Team memberships" subtitle="Your teams control shared evaluation settings and access." />
            {teamsState === 'loading' ? <ContentState kind="loading" description="Loading team memberships…" />
              : teamsState === 'unavailable' ? <ContentState kind="unavailable" title="Memberships unavailable"
                description="Team memberships could not be loaded. Your account and security settings are still available."
                action={<Button type="button" variant="outline" onClick={onRetryTeams}>Retry memberships</Button>} />
                : teams.length === 0 ? <ContentState kind="empty" description="You are not a member of any team yet." />
                  : <ul className="min-w-0 divide-y divide-border">{teams.map(team => <li key={team.team_id} className="min-w-0 py-4 first:pt-0 last:pb-0">
                    <p className="break-words text-sm font-bold">{team.name}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{team.evaluation_mode_policy === 'locked' && team.locked_evaluation_mode
                      ? `${team.locked_evaluation_mode === 'hybrid' ? 'AI + human' : team.locked_evaluation_mode === 'ai' ? 'AI' : 'Human'} review for every submission` : 'Submitter picks review type'}</p>
                  </li>)}</ul>}
          </div>
      </SettingsSurface>
      </div>
    </div>
  </SettingsPageShell>
}
