'use client'

import Link from 'next/link'
import { FileText, Loader2, PanelsTopLeft, Plus, RotateCcw, Save, Shield, SlidersHorizontal, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ContentState } from '@/components/layout/content-state'
import { formatJudgeDisplayName, formatJudgeSubtitle } from '@/lib/evaluation/judge-utils'
import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import type { SystemJudgePoolRow, SystemSettingsTab } from '@/lib/profiles/system-settings-contracts'
import { MetricCard } from './metric-card'
import { PromptEditor } from './prompt-editor'
import { RubricGroupSelector } from './rubric-group-selector'
import { RubricJsonImporter } from './rubric-json-importer'
import { WeightValidator } from './weight-validator'
import { SettingsActionRow, SettingsHero, SettingsPageShell, SettingsSaveButton, SettingsSectionHeader, SettingsSidebar, SettingsSidebarButton, SettingsStatsGrid, SettingsSurface, SettingsWorkspace } from './settings-shell'

export function SystemEvaluationSettingsScreen({
  tab, metrics, promptTemplate, guidancePrompt, saving, rubricGroups, activeRubricGroupId, judgePool, reviewerEngine, groupsState,
  onTabChange, onMetricsChange, onPromptChange, onGuidanceChange, onGroupsChange, onActiveGroupChange,
  onAddMetric, onUpdateMetric, onDeleteMetric, onMoveMetric, onJudgePoolRowChange,
  onSaveRubric, onSavePrompts, onSaveGuidance, onSaveJudgePool, onReset, onRetryGroups,
}: {
  tab: SystemSettingsTab
  metrics: EvaluationMetric[]
  promptTemplate: string
  guidancePrompt: string
  saving: boolean
  rubricGroups: RubricGroup[]
  activeRubricGroupId: string | null
  judgePool: SystemJudgePoolRow[]
  reviewerEngine: string
  groupsState: 'loading' | 'ready' | 'unavailable'
  onTabChange: (tab: SystemSettingsTab) => void
  onMetricsChange: (metrics: EvaluationMetric[]) => void
  onPromptChange: (value: string) => void
  onGuidanceChange: (value: string) => void
  onGroupsChange: (groups: RubricGroup[]) => void
  onActiveGroupChange: (groupId: string, metrics: EvaluationMetric[]) => void
  onAddMetric: () => void
  onUpdateMetric: (index: number, metric: EvaluationMetric) => void
  onDeleteMetric: (index: number) => void
  onMoveMetric: (index: number, direction: 'up' | 'down') => void
  onJudgePoolRowChange: (id: string, updates: Partial<SystemJudgePoolRow>) => void
  onSaveRubric: () => void
  onSavePrompts: () => void
  onSaveGuidance: () => void
  onSaveJudgePool: () => void
  onReset: () => void
  onRetryGroups: () => void
}) {
  const save = (label: string, onClick: () => void) => <SettingsSaveButton saving={saving} label={label} onClick={onClick}
    icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} />
  return <SettingsPageShell>
    <SettingsHero eyebrow="Admin" title="System"
      description="Defaults for every new account and team: the default scoring parts, the judges every template picks from, and the standing guidance."
      actions={<>
        <Button asChild variant="outline"><Link href="/user/evaluation-profiles"><PanelsTopLeft className="size-4" />Templates</Link></Button>
        <Button asChild variant="outline"><Link href="/admin/judges">Judges</Link></Button>
        <Button asChild variant="outline"><Link href="/admin/submissions">All submissions</Link></Button>
        <Button type="button" variant="outline" onClick={onReset} disabled={saving}><RotateCcw className="size-4" />Reset to defaults</Button>
      </>} />
    <SettingsWorkspace sidebar={<SettingsSidebar>
      {[
        { key: 'rubric' as const, label: 'Default Rubric', description: 'Scoring criteria and weights', icon: <SlidersHorizontal className="size-4" /> },
        { key: 'judges' as const, label: 'Judge Pool', description: 'Default named reviewers', icon: <UsersRound className="size-4" /> },
        { key: 'prompts' as const, label: 'Default Prompts', description: 'Evaluation prompt templates', icon: <FileText className="size-4" /> },
        { key: 'guidance' as const, label: 'Guidance', description: 'Global evaluation standards', icon: <Shield className="size-4" /> },
      ].map(item => <SettingsSidebarButton key={item.key} active={tab === item.key} icon={item.icon} label={item.label}
        description={item.description} onClick={() => onTabChange(item.key)} />)}
    </SettingsSidebar>}>
      <SettingsSurface>
        <div className="min-w-0 space-y-5" aria-busy={saving}>
          {tab === 'rubric' ? <>
            <SettingsSectionHeader title="Default Rubric" subtitle="The system rubric all users see by default. Users can copy it to create their own custom version." />
            {groupsState === 'ready' ? <RubricGroupSelector groups={rubricGroups} activeGroupId={activeRubricGroupId} currentMetrics={metrics}
              onGroupsChange={onGroupsChange} onActiveGroupChange={onActiveGroupChange} />
              : <ContentState kind={groupsState === 'loading' ? 'loading' : 'unavailable'}
                description={groupsState === 'loading' ? 'Loading rubric groups…' : 'Rubric groups could not be loaded. The current rubric is still editable.'}
                action={groupsState === 'unavailable' ? <Button type="button" variant="outline" onClick={onRetryGroups}>Retry rubric groups</Button> : undefined} />}
            <WeightValidator metrics={metrics} />
            <RubricJsonImporter metrics={metrics} onImport={onMetricsChange} />
            <div className="min-w-0 space-y-3">{metrics.map((metric, index) => <MetricCard key={metric.id} metric={metric}
              onUpdate={updated => onUpdateMetric(index, updated)} onDelete={() => onDeleteMetric(index)}
              onMoveUp={() => onMoveMetric(index, 'up')} onMoveDown={() => onMoveMetric(index, 'down')}
              canMoveUp={index > 0} canMoveDown={index < metrics.length - 1} />)}</div>
            <SettingsActionRow>
              <Button type="button" variant="outline" onClick={onAddMetric} disabled={metrics.length >= 15} className="border-dashed"><Plus className="size-4" />Add metric{metrics.length >= 15 ? ' (max)' : ''}</Button>
              {save('Save rubric', onSaveRubric)}
            </SettingsActionRow>
          </> : tab === 'judges' ? <>
            <SettingsSectionHeader title="Judge Pool" subtitle="Controls which system judges appear in user auto-selection and manual judge selection. Existing legacy judges stay available in Admin / Judges." />
            <SettingsStatsGrid columnsClassName="grid-cols-1 @sm:grid-cols-3" items={[
              { label: 'Default active', value: judgePool.filter(judge => judge.status !== 'archived' && judge.is_default_pool).length },
              { label: 'Total system judges', value: judgePool.length },
              { label: 'Reviewer engine', value: reviewerEngine },
            ]} />
            <p className="text-sm leading-6 text-muted-foreground">Jev reads each deck and answers the judges&apos; questions; DeepSeek writes the report.</p>
            <div className="min-w-0 space-y-3">{judgePool.map((judge, index) => <section key={judge.judge_id} className="@container min-w-0 rounded-[var(--radius-panel)] border border-border p-4">
              <div className="grid min-w-0 gap-4 @3xl:grid-cols-[minmax(0,1fr)_auto_140px] @3xl:items-center">
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="break-words text-lg font-semibold">{formatJudgeDisplayName(judge)}</h3>
                    {judge.persona_type ? <Badge variant="secondary" className="capitalize">{judge.persona_type}</Badge> : null}
                  </div>
                  <p className="mt-1 break-words text-sm text-muted-foreground">{formatJudgeSubtitle(judge)}</p>
                  {judge.expertise ? <p className="mt-2 break-words text-xs leading-5 text-muted-foreground">{judge.expertise}</p> : null}
                </div>
                <div role="group" aria-label={`Pool settings for ${judge.name}`} className="flex flex-wrap gap-2">
                  <Button type="button" variant={judge.is_default_pool ? 'default' : 'outline'} aria-pressed={Boolean(judge.is_default_pool)}
                    onClick={() => onJudgePoolRowChange(judge.judge_id, { is_default_pool: !judge.is_default_pool })}>{judge.is_default_pool ? 'Default' : 'Hidden'}</Button>
                  <Button type="button" variant={judge.status === 'archived' ? 'outline' : 'default'} aria-pressed={judge.status !== 'archived'}
                    onClick={() => onJudgePoolRowChange(judge.judge_id, { status: judge.status === 'archived' ? 'active' : 'archived' })}>{judge.status === 'archived' ? 'Archived' : 'Active'}</Button>
                </div>
                <Field label={`Display order for ${judge.name}`}>
                  {(control) => <Input {...control} value={judge.display_order ?? index + 1} onChange={event => onJudgePoolRowChange(judge.judge_id, {
                    display_order: Number.isFinite(Number(event.target.value)) ? Number(event.target.value) : null,
                  })} />}
                </Field>
              </div>
            </section>)}</div>
            <SettingsActionRow>{save('Save judge pool', onSaveJudgePool)}</SettingsActionRow>
          </> : tab === 'prompts' ? <>
            <SettingsSectionHeader title="Default Prompts" subtitle="System prompt templates users copy when creating their own. Required variables must remain present." />
            <PromptEditor value={promptTemplate} onChange={onPromptChange} />
            <SettingsActionRow>{save('Save prompts', onSavePrompts)}</SettingsActionRow>
          </> : <>
            <SettingsSectionHeader title="Guidance" subtitle="Global enforcement standards applied across all judge evaluations. Sets tone, rigor, and evidence expectations." />
            <Field label="Scoring guidance" hint="Plain-language enforcement standards appended to judge evaluations.">
              {(control) => <Textarea {...control} value={guidancePrompt} onChange={event => onGuidanceChange(event.target.value)} rows={14}
                className="min-h-64 font-mono text-sm" placeholder="Example: Be strict about evidence quality. Penalize claims not supported by traction, customer proof, or a credible go-to-market plan." />}
            </Field>
            <p className="text-xs text-muted-foreground">{guidancePrompt.length} characters</p>
            <SettingsActionRow>{save('Save guidance', onSaveGuidance)}</SettingsActionRow>
          </>}
        </div>
      </SettingsSurface>
    </SettingsWorkspace>
  </SettingsPageShell>
}
