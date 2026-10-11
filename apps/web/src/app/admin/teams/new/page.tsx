'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { ContentState } from '@/components/layout/content-state'
import { Textarea } from '@/components/ui/textarea'
import { PageLoader } from '@/components/layout/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import type { ProgramType } from '@/lib/types'

const PROGRAM_TYPES: { value: ProgramType; label: string; description: string }[] = [
  { value: 'incubator', label: 'Incubator', description: 'Early-stage company building support' },
  { value: 'course', label: 'Course', description: 'University class or structured program' },
  { value: 'accelerator', label: 'Accelerator', description: 'Time-boxed growth program' },
  { value: 'competition', label: 'Competition', description: 'Pitch competition or challenge' },
  { value: 'other', label: 'Other', description: 'Custom program type' },
]

export default function NewTeamPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [leadError, setLeadError] = useState<string | null>(null)
  const [leadRevision, setLeadRevision] = useState(0)
  const [adminUsers, setAdminUsers] = useState<Array<{ user_id: string; full_name: string | null }>>([])
  const [form, setForm] = useState({
    name: '',
    description: '',
    program_type: '' as ProgramType | '',
    admin_user_id: '',
  })

  const update = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  useEffect(() => {
    if (!authorized) return
    let mounted = true
    setLeadError(null)
    const loadAdminUsers = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData.session?.access_token
        const res = await fetch('/api/admin/users?role=admin', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) throw new Error('Program leads could not be loaded. You can assign a lead later.')
        const { users } = await res.json()
        if (!Array.isArray(users)) throw new Error('Invalid program lead response')
        if (mounted) setAdminUsers(users)
      } catch {
        if (mounted) setLeadError('Program leads could not be loaded. You can assign a lead later.')
      }
    }
    void loadAdminUsers()
    return () => { mounted = false }
  }, [authorized, leadRevision])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      setFormError('Team name is required')
      toast.error('Team name is required')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      const res = await fetch('/api/cohorts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim() || null,
          program_type: form.program_type || null,
          admin_user_id: form.admin_user_id || null,
        }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        const message = error ?? 'Failed to create team'
        setFormError(message)
        toast.error(message)
        return
      }
      const { cohort } = await res.json()
      toast.success(`"${cohort.name}" created`)
      router.push(`/admin/teams/${cohort.cohort_id}?tab=setup`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create team'
      setFormError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  if (checking) return <PageLoader label="Loading…" />
  if (!authorized) return null

  return (
    <PageFrame width="reading">
      <Button asChild variant="link" className="min-h-11 px-0"><Link href="/admin/teams"><ArrowLeft className="size-4" />Back to Teams</Link></Button>
      <PageHeader eyebrow="New team" title="Create a Team" description="Teams group entrepreneurs, evaluators, and a program lead into an isolated workspace. You can assign the program lead and add members after creation." />
      <form onSubmit={handleSubmit} aria-busy={saving} className="space-y-6">
        <fieldset disabled={saving} className="min-w-0 space-y-6 rounded-[var(--radius-panel)] border border-border bg-card p-6">
          <legend className="sr-only">Team workspace</legend>
          <Field id="team-name" label="Team name" required>
            {control => <Input {...control} value={form.name} onChange={event => update('name', event.target.value)} placeholder="e.g. Spring 2026 AI Track" className="min-h-11" />}
          </Field>
          <Field id="team-description" label="Description" hint="Optional: briefly describe this program.">
            {control => <Textarea {...control} value={form.description} onChange={event => update('description', event.target.value)} rows={3} />}
          </Field>
          <fieldset className="min-w-0 space-y-3">
            <legend className="text-sm font-semibold">Program type (optional)</legend>
            <p id="program-type-help" className="text-sm text-muted-foreground">Choose a type, or select it again to leave this unset.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PROGRAM_TYPES.map(({ value, label, description }) => {
                const selected = form.program_type === value
                return (
                  <Button key={value} type="button" variant={selected ? 'secondary' : 'outline'} aria-pressed={selected} aria-describedby="program-type-help" onClick={() => update('program_type', selected ? '' : value)} className="h-auto min-h-24 flex-col items-start whitespace-normal p-4 text-left">
                    <span className="text-sm font-semibold">{label}</span>
                    <span className="text-xs font-normal leading-5 text-muted-foreground">{description}</span>
                  </Button>
                )
              })}
            </div>
          </fieldset>
          <Field id="program-lead" label="Program lead" hint="This person can manage people, assign an evaluation profile, and configure submission rules.">
            {control => <NativeSelect {...control} value={form.admin_user_id} onChange={event => update('admin_user_id', event.target.value)}>
              <option value="">Assign later</option>
              {adminUsers.map(user => <option key={user.user_id} value={user.user_id}>{user.full_name ?? user.user_id}</option>)}
            </NativeSelect>}
          </Field>
          {leadError ? <ContentState kind="unavailable" description={leadError} action={<Button type="button" variant="outline" onClick={() => setLeadRevision(value => value + 1)}>Retry program leads</Button>} /> : null}
        </fieldset>
        {formError ? <ContentState kind="error" description={formError} /> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button asChild variant="outline" className="min-h-11"><Link href="/admin/teams">Cancel</Link></Button>
          <Button type="submit" disabled={saving} className="min-h-11">{saving ? 'Creating…' : 'Create team'}</Button>
        </div>
      </form>
    </PageFrame>
  )
}
