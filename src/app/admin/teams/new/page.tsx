'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Users } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { PageLoader } from '@/components/page-loader'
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
  const [form, setForm] = useState({
    name: '',
    description: '',
    program_type: '' as ProgramType | '',
  })

  const update = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      toast.error('Team name is required')
      return
    }
    setSaving(true)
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
        }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        toast.error(error ?? 'Failed to create team')
        return
      }
      const { cohort } = await res.json()
      toast.success(`"${cohort.name}" created`)
      router.push(`/admin/teams/${cohort.cohort_id}`)
    } finally {
      setSaving(false)
    }
  }

  if (checking) return <PageLoader label="Loading…" />
  if (!authorized) return null

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-4 py-4 text-[#0e0f0c] sm:px-6 lg:px-8">
      <main className="mx-auto w-full max-w-[860px] space-y-4">

        {/* Back nav */}
        <Link
          href="/admin/teams"
          className="inline-flex items-center gap-2 text-sm font-black text-[#454745] transition hover:text-[#0e0f0c]"
        >
          <ArrowLeft className="size-4" />
          Back to Teams
        </Link>

        {/* Header */}
        <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex items-center gap-4">
            <div className="grid size-12 shrink-0 place-items-center rounded-full bg-[#e2f6d5]">
              <Users className="size-6 text-[#163300]" />
            </div>
            <div>
              <p className="text-xs font-black uppercase text-[#454745]">New Team</p>
              <h1 className="mt-1 text-3xl font-black leading-none">Create a Team</h1>
            </div>
          </div>
          <p className="mt-4 text-sm font-semibold leading-6 text-[#454745]">
            Teams group entrepreneurs, evaluators, and a program lead into an isolated workspace. You can assign the program lead and add members after creation.
          </p>
        </section>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-6 space-y-6">
            <h2 className="text-xl font-black">Team details</h2>

            <div className="space-y-2">
              <Label htmlFor="team-name" className="text-sm font-black">
                Team name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="team-name"
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                placeholder="e.g. Spring 2026 AI Track"
                className="h-12 font-semibold"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="team-description" className="text-sm font-black">
                Description
              </Label>
              <Textarea
                id="team-description"
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                placeholder="Brief description of this program…"
                rows={3}
                className="font-semibold"
              />
            </div>

            <div className="space-y-3">
              <Label className="text-sm font-black">Program type</Label>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {PROGRAM_TYPES.map(({ value, label, description }) => {
                  const selected = form.program_type === value
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => update('program_type', selected ? '' : value)}
                      className={`rounded-[18px] border p-4 text-left transition ${
                        selected
                          ? 'border-[#163300] bg-[#e2f6d5]'
                          : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                      }`}
                    >
                      <div className="text-sm font-black">{label}</div>
                      <div className="mt-1 text-xs font-semibold text-[#454745]">{description}</div>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          <div className="mt-4 flex justify-end gap-3">
            <Link href="/admin/teams">
              <Button type="button" variant="outline" className="h-12 rounded-full font-black px-6">
                Cancel
              </Button>
            </Link>
            <Button type="submit" disabled={saving} className="h-12 rounded-full font-black px-6">
              {saving ? 'Creating…' : 'Create team'}
            </Button>
          </div>
        </form>
      </main>
    </div>
  )
}
