'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RubricJsonImporter } from '@/components/settings/rubric-json-importer'
import { Copy, Loader2, Plus, RotateCcw } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type Props = Pick<
  TeamSettingsController,
  'metrics'
  | 'importMetrics'
  | 'saving'
  | 'copyingRubric'
  | 'creatingRubricGroup'
  | 'switchingRubricGroup'
  | 'rubricGroups'
  | 'activeRubricGroupId'
  | 'rubricCopySources'
  | 'copySourceCohortId'
  | 'setCopySourceCohortId'
  | 'newRubricName'
  | 'setNewRubricName'
  | 'switchRubricGroup'
  | 'createRubricGroup'
  | 'resetRubric'
  | 'copyRubricFromTeam'
>

export function TeamRubricSources({
  metrics,
  importMetrics,
  saving,
  copyingRubric,
  creatingRubricGroup,
  switchingRubricGroup,
  rubricGroups,
  activeRubricGroupId,
  rubricCopySources,
  copySourceCohortId,
  setCopySourceCohortId,
  newRubricName,
  setNewRubricName,
  switchRubricGroup,
  createRubricGroup,
  resetRubric,
  copyRubricFromTeam,
}: Props) {
  return (
    <section className="grid min-w-0 gap-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
      <div className="grid min-w-0 gap-3">
        <div className="grid min-w-0 gap-3 @4xl:grid-cols-[minmax(0,1fr)_auto]">
          <Select
            value={activeRubricGroupId ?? 'system'}
            onValueChange={(value) => {
              if (value === 'system') {
                void resetRubric()
              } else {
                void switchRubricGroup(value)
              }
            }}
            disabled={saving || Boolean(switchingRubricGroup)}
          >
            <SelectTrigger aria-label="Active team rubric" className="h-11 rounded-full bg-card font-semibold">
              <SelectValue placeholder="Active rubric" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="system">System default rubric</SelectItem>
              {rubricGroups.map((group) => (
                <SelectItem key={group.group_id} value={group.group_id}>
                  {group.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={resetRubric}
            disabled={saving}
            className="rounded-full font-semibold"
          >
            <RotateCcw className="size-4" />
            Use system rubric
          </Button>
        </div>

        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <Input
            aria-label="New team rubric name"
            value={newRubricName}
            onChange={(event) => setNewRubricName(event.target.value)}
            placeholder="New rubric name"
            className="h-11 rounded-full bg-card font-semibold"
            disabled={creatingRubricGroup}
          />
          <Button
            type="button"
            onClick={createRubricGroup}
            disabled={creatingRubricGroup || !newRubricName.trim()}
            className="rounded-full font-semibold"
          >
            {creatingRubricGroup ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Create rubric
          </Button>
        </div>
      </div>

      <div className="grid min-w-0 gap-3">
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <Select
            value={copySourceCohortId}
            onValueChange={setCopySourceCohortId}
            disabled={copyingRubric || rubricCopySources.length === 0}
          >
            <SelectTrigger className="h-11 rounded-full bg-card font-semibold">
              <SelectValue placeholder="Copy from team" />
            </SelectTrigger>
            <SelectContent>
              {rubricCopySources.map((item) => (
                <SelectItem key={item.cohort_id} value={item.cohort_id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={copyRubricFromTeam}
            disabled={copyingRubric || !copySourceCohortId}
            className="rounded-full font-semibold"
          >
            {copyingRubric ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
            Copy
          </Button>
        </div>
        <details className="rounded-[var(--radius-control)] border border-dashed border-border bg-card p-3">
          <summary className="cursor-pointer text-sm font-semibold">Advanced import</summary>
          <div className="mt-3">
            <RubricJsonImporter
              metrics={metrics}
              onImport={importMetrics}
            />
          </div>
        </details>
      </div>
    </section>
  )
}
