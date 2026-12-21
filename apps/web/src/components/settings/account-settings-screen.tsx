'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { PageFrame } from '@/components/layout/page-frame'
import { cn } from '@/lib/utils'

// Settings on one panel (owner-approved redesign, 21 December 2026): your
// details, your password, and your templates. Teams have their own page.

export type AccountTemplate = { id: string; name: string; system: boolean; parts: number; judges: number }

function SettingsRow({ title, description, children, last = false }: { title: string; description: string; children: ReactNode; last?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-wrap gap-x-6 gap-y-3 py-5.5', !last && 'border-b border-border')}>
      <div className="min-w-[13.75rem] max-w-[18.75rem] flex-1">
        <h2 className="text-[0.9375rem] font-extrabold leading-5">{title}</h2>
        <p className="mt-1 text-[0.8125rem] font-semibold leading-[1.45] text-muted-foreground">{description}</p>
      </div>
      <div className="flex min-w-[min(22.5rem,100%)] flex-[3] flex-col gap-3">{children}</div>
    </div>
  )
}

export function AccountSettingsScreen({
  email, fullName, organization, password, saving, loading = false, templates, templatesState,
  onFullNameChange, onOrganizationChange, onPasswordChange, onSaveProfile, onUpdatePassword, onRetryTemplates,
}: {
  email: string
  fullName: string
  organization: string
  password: string
  saving: boolean
  /** True while the account itself is still loading: the page shows its shape. */
  loading?: boolean
  templates: AccountTemplate[]
  templatesState: 'loading' | 'ready' | 'unavailable'
  onFullNameChange: (value: string) => void
  onOrganizationChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSaveProfile: () => void
  onUpdatePassword: () => void
  onRetryTemplates: () => void
}) {
  const label = 'text-[0.8125rem] font-bold'
  const describe = (template: AccountTemplate) => [template.system ? 'Made by Trieval' : 'Yours',
    template.parts ? `${template.parts} scoring ${template.parts === 1 ? 'part' : 'parts'}` : null,
    template.judges ? `${template.judges} ${template.judges === 1 ? 'judge' : 'judges'}` : null].filter(Boolean).join(' · ')
  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header><h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Settings</h1></header>
      <section aria-label="Settings" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-7 py-1">
        <SettingsRow title="Your details" description="Shown on teams, reviews and reports.">
          {loading ? <div role="status" aria-label="Loading your details" className="space-y-3"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div> : (
            <div className="flex min-w-0 flex-col gap-3" aria-busy={saving}>
              <div className="flex min-w-0 flex-wrap gap-3">
                <Field id="fullName" label="Name" labelClassName={label} className="min-w-[min(13rem,100%)] flex-1 space-y-1.5">
                  {control => <Input {...control} value={fullName} onChange={event => onFullNameChange(event.target.value)} className="h-11" />}
                </Field>
                <Field id="organization" label="Organisation" labelClassName={label} className="min-w-[min(13rem,100%)] flex-1 space-y-1.5">
                  {control => <Input {...control} value={organization} onChange={event => onOrganizationChange(event.target.value)} className="h-11" />}
                </Field>
              </div>
              <Field id="email" label="Email" hint="Ask an admin to change your email." labelClassName={label} hintClassName="text-xs font-semibold" className="space-y-1.5">
                {control => <Input {...control} value={email} disabled className="h-11" />}
              </Field>
              <div><Button type="button" className="h-10" onClick={onSaveProfile} disabled={saving}>{saving ? 'Saving' : 'Save details'}</Button></div>
            </div>
          )}
        </SettingsRow>

        <SettingsRow title="Password" description="At least 8 characters.">
          <div className="flex min-w-0 flex-col gap-3" aria-busy={saving}>
            <Field id="password" label="New password" labelClassName={label} className="max-w-[calc(50%-0.375rem)] min-w-[min(13rem,100%)] space-y-1.5">
              {control => <Input {...control} type="password" value={password} onChange={event => onPasswordChange(event.target.value)} minLength={8} autoComplete="new-password" className="h-11" />}
            </Field>
            <div><Button type="button" variant="outline" className="h-10 font-bold" onClick={onUpdatePassword} disabled={saving || !password}>{saving ? 'Saving' : 'Update password'}</Button></div>
          </div>
        </SettingsRow>

        <SettingsRow title="Templates" description="A template says how decks are judged: its scoring parts and its judges." last>
          {templatesState === 'loading' ? (
            <div role="status" aria-label="Loading templates" className="space-y-4 py-1"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
          ) : templatesState === 'unavailable' ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-muted-foreground">Could not load your templates.</p>
              <Button type="button" variant="outline" size="sm" className="h-9 font-bold" onClick={onRetryTemplates}>Try again</Button>
            </div>
          ) : templates.length ? (
            <ul aria-label="Templates">
              {templates.map(template => (
                <li key={template.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold leading-5">{template.name}</p>
                      <p className="mt-0.5 break-words text-xs font-semibold leading-4 text-muted-foreground">{describe(template)}</p>
                    </div>
                    {template.system ? <Badge variant="secondary" className="font-extrabold">Default</Badge> : null}
                  </div>
                  <Button asChild variant="outline" className="h-9 px-4 font-bold"><Link href="/user/evaluation-profiles">{template.system ? 'View' : 'Open'}</Link></Button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm font-semibold text-muted-foreground">You use the default Pitch deck template. Make your own to change the scoring parts or the judges.</p>}
          <div><Button asChild variant="outline" className="h-10 font-bold"><Link href="/user/evaluation-profiles"><Plus className="size-4" />New template</Link></Button></div>
        </SettingsRow>
      </section>
    </PageFrame>
  )
}
