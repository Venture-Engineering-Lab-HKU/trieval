'use client'

import { useEffect, useState } from 'react'
import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { Plus } from 'lucide-react'

type Props = Pick<ProfileEditorController, 'lockedSystem' | 'judgeGroupReady' | 'setJudgeModalOpen' | 'updateJudge' | 'removeJudge'> & { draft: ProfileDraft; payload: ProfilesPayload }

function ScalePicker({ label, value, onChange, low, high }: { label: string; value: string; onChange: (value: string) => void; low: string; high: string }) {
  return <fieldset><legend className="text-[0.6875rem] font-bold">{label}</legend><div className="mt-1 flex items-center gap-1">{[1, 2, 3, 4, 5].map(option => <Button key={option} type="button" variant={Number(value) === option ? 'default' : 'outline'} size="icon-sm" onClick={() => onChange(String(option))}>{option}</Button>)}</div><div className="mt-1 flex max-w-40 justify-between text-[0.5625rem] text-muted-foreground"><span>{low}</span><span>{high}</span></div></fieldset>
}

export function ProfileJudgesSection({ payload, draft, lockedSystem, judgeGroupReady, setJudgeModalOpen, updateJudge, removeJudge }: Props) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  useEffect(() => { if (selectedIndex >= draft.judges.length) setSelectedIndex(Math.max(0, draft.judges.length - 1)) }, [draft.judges.length, selectedIndex])

  if (lockedSystem) {
    return <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{payload.systemJudges.map(judge => <article key={judge.judge_id} className="rounded-[var(--radius-control)] border border-border p-3"><h2 className="text-xs font-bold">{judge.name}</h2><p className="mt-1 text-[0.6875rem] text-muted-foreground">{judge.role_label || judge.title || 'Ready-made judge'}</p></article>)}</div>
  }

  const judge = draft.judges[selectedIndex]
  return (
    <div className="grid min-w-0 overflow-hidden rounded-[var(--radius-control)] border border-border lg:grid-cols-[minmax(12rem,0.72fr)_minmax(0,1.28fr)]">
      <aside className="border-b border-border bg-muted/40 p-3 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2"><div><h2 className="text-xs font-black">Judge group</h2><p className="mt-0.5 text-[0.625rem] text-muted-foreground">{judgeGroupReady ? `Ready · ${draft.judges.length} judges` : `${draft.judges.length} judges · 3 minimum`}</p></div></div>
        <div className="mt-2 space-y-1">{draft.judges.map((item, index) => <Button key={`${item.custom_judge_id || item.source_judge_id || 'new'}-${index}`} type="button" variant="ghost" aria-pressed={selectedIndex === index} onClick={() => setSelectedIndex(index)} className={`h-auto w-full justify-start whitespace-normal rounded-[0.45rem] px-2.5 py-2 text-left ${selectedIndex === index ? 'bg-card shadow-[inset_0_0_0_1px_var(--foreground)] hover:bg-card' : 'hover:bg-card'}`}><span><strong className="block text-xs">{item.name || `Judge ${index + 1}`}</strong><span className="block text-[0.625rem] font-normal text-muted-foreground">{item.role_label || item.title || 'Custom judge'}</span></span></Button>)}</div>
        <Button type="button" variant="outline" size="sm" data-open-judges="true" className="mt-3 w-full" onClick={() => setJudgeModalOpen(true)}><Plus className="size-3.5" />Add judges</Button>
      </aside>

      <div className="min-w-0 p-3">
        {judge ? <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Name</span><Input value={judge.name} onChange={(event) => updateJudge(selectedIndex, { name: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Lens</span><Input value={judge.role_label} onChange={(event) => updateJudge(selectedIndex, { role_label: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Role or title</span><Input value={judge.title} onChange={(event) => updateJudge(selectedIndex, { title: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Organisation</span><Input value={judge.firm} onChange={(event) => updateJudge(selectedIndex, { firm: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Years of experience</span><Input type="number" min="0" value={judge.years_in_vc} onChange={(event) => updateJudge(selectedIndex, { years_in_vc: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Experience level</span><NativeSelect value={judge.experience_level} onChange={(event) => updateJudge(selectedIndex, { experience_level: event.target.value })}><option value="5">Senior</option><option value="3">Mid-level</option><option value="1">Junior</option></NativeSelect></label>
          <label className="space-y-1 md:col-span-2"><span className="text-[0.6875rem] font-bold">Expertise</span><Input value={judge.expertise} onChange={(event) => updateJudge(selectedIndex, { expertise: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Personality and style</span><Textarea rows={3} value={judge.personality} onChange={(event) => updateJudge(selectedIndex, { personality: event.target.value })} /></label>
          <label className="space-y-1"><span className="text-[0.6875rem] font-bold">How they evaluate</span><Textarea rows={3} value={judge.investment_strategy} onChange={(event) => updateJudge(selectedIndex, { investment_strategy: event.target.value })} /></label>
          <ScalePicker label="Strictness" value={judge.strictness} onChange={(value) => updateJudge(selectedIndex, { strictness: value })} low="Lenient" high="Strict" />
          <ScalePicker label="Risk tolerance" value={judge.risk_tolerance} onChange={(value) => updateJudge(selectedIndex, { risk_tolerance: value })} low="Cautious" high="Bold" />
          <label className="space-y-1 md:col-span-2"><span className="text-[0.6875rem] font-bold">Focus areas</span><Input value={judge.industry_focus} onChange={(event) => updateJudge(selectedIndex, { industry_focus: event.target.value })} placeholder="Comma separated" /></label>
          <label className="space-y-1 md:col-span-2"><span className="text-[0.6875rem] font-bold">Judge instructions · optional</span><Textarea rows={3} value={judge.prompt_override} onChange={(event) => updateJudge(selectedIndex, { prompt_override: event.target.value, authoring_mode: 'prompt' })} /></label>
          <Button type="button" variant="outline" size="sm" className="w-fit md:col-span-2" onClick={() => removeJudge(selectedIndex)}>Remove judge</Button>
        </div> : <div className="grid min-h-72 place-items-center text-center"><div><p className="text-sm text-muted-foreground">Add at least three judges to this template.</p><Button type="button" className="mt-3" onClick={() => setJudgeModalOpen(true)}>Add judges</Button></div></div>}
      </div>
    </div>
  )
}
