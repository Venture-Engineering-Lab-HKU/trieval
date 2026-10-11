'use client'

import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ContentState } from '@/components/layout/content-state'
import type { AccountTeamContext } from '@/lib/profiles/account-contracts'
import { SettingsActionRow, SettingsHero, SettingsPageShell, SettingsSectionHeader, SettingsStatsGrid, SettingsSurface } from './settings-shell'

export function AccountSettingsScreen({
  email, named, fullName, organization, password, saving, teams, teamsState,
  onFullNameChange, onOrganizationChange, onPasswordChange, onSaveProfile, onUpdatePassword, onRetryTeams,
}: {
  email: string
  named: boolean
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
    <SettingsHero eyebrow="Account" title="Settings"
      description="Manage your account identity, password, and team membership context. Team rubrics and evaluator settings live inside each team.">
      <SettingsStatsGrid columnsClassName="grid-cols-2 @sm:grid-cols-3" items={[
        { label: 'Account', value: named ? 'Named' : 'Unnamed' },
        { label: 'Teams', value: teamsState === 'ready' ? String(teams.length) : teamsState === 'loading' ? 'Loading' : 'Unavailable', tone: teamsState === 'ready' && teams.length > 0 ? 'success' : 'default' },
        { label: 'Email', value: email ? 'Connected' : 'Missing' },
      ]} />
    </SettingsHero>
    <div className="grid min-w-0 gap-5 @3xl:grid-cols-2">
      <SettingsSurface>
        <div className="min-w-0 space-y-5" aria-busy={saving}>
          <SettingsSectionHeader title="Account details" subtitle="These details appear in team membership, evaluator, and submission records." />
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
          <SettingsSectionHeader title="Security" subtitle="Change your password for this account." />
          <Field id="password" label="New password" hint="Use at least 8 characters.">
            {(control) => <Input {...control} type="password" value={password} onChange={event => onPasswordChange(event.target.value)} minLength={8} autoComplete="new-password" />}
          </Field>
          <SettingsActionRow><Button type="button" onClick={onUpdatePassword} disabled={saving || !password}>{saving ? 'Saving...' : 'Update password'}</Button></SettingsActionRow>
        </div>
      </SettingsSurface>
      <div className="min-w-0 @3xl:col-span-2">
        <SettingsSurface>
          <div className="min-w-0 space-y-5">
            <SettingsSectionHeader title="Team memberships" subtitle="Independent submissions use the system default rubric. Team submissions use the team's active rubric." />
            {teamsState === 'loading' ? <ContentState kind="loading" description="Loading team memberships…" />
              : teamsState === 'unavailable' ? <ContentState kind="unavailable" title="Memberships unavailable"
                description="Team memberships could not be loaded. Your account and security settings are still available."
                action={<Button type="button" variant="outline" onClick={onRetryTeams}>Retry memberships</Button>} />
                : teams.length === 0 ? <ContentState kind="empty" description="You are not a member of any team yet." />
                  : <ul className="min-w-0 space-y-3">{teams.map(team => <li key={team.team_id} className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4">
                    <p className="break-words font-semibold">{team.name}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{team.evaluation_mode_policy === 'locked' && team.locked_evaluation_mode
                      ? `Evaluation mode locked to ${team.locked_evaluation_mode.toUpperCase()}` : 'Evaluation mode chosen during submission'}</p>
                  </li>)}</ul>}
          </div>
        </SettingsSurface>
      </div>
    </div>
  </SettingsPageShell>
}
