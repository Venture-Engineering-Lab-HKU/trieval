import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { AnalyticsRangeTabs } from '../analytics-shell'
import type { AnalyticsTimeRange, PlatformRead, PlatformTeamOption } from '@/lib/workspace/analytics/platform-analytics-contracts'

export function PlatformAnalyticsFilters({ timeRange, cohortFilter, teams, onTimeRangeChange, onCohortChange, onRetryTeams }: {
  timeRange: AnalyticsTimeRange
  cohortFilter: string | null
  teams: PlatformRead<PlatformTeamOption[]>
  onTimeRangeChange: (value: AnalyticsTimeRange) => void
  onCohortChange: (value: string | null) => void
  onRetryTeams: () => void
}) {
  const options = teams.state === 'ready' ? teams.data : []
  const missingSelected = !!cohortFilter && !options.some(option => option.cohort_id === cohortFilter)
  return (
    <div className="grid min-w-0 gap-3 @xl:grid-cols-2 @xl:items-end">
      <Field label="Filter by team" hint={teams.state === 'loading' ? 'Loading active team options.' : 'Active teams are listed; your selection is preserved during recovery.'}
        error={teams.state === 'unavailable' ? teams.error : null}>
        {control => <NativeSelect {...control} value={cohortFilter ?? ''} disabled={teams.state === 'loading'}
          onChange={event => onCohortChange(event.target.value || null)}>
          <option value="">All Teams</option>
          {missingSelected ? <option value={cohortFilter!}>Selected team (not in current options)</option> : null}
          {options.map(team => <option key={team.cohort_id} value={team.cohort_id}>{team.name}</option>)}
        </NativeSelect>}
      </Field>
      <AnalyticsRangeTabs value={timeRange} onChange={onTimeRangeChange} options={[
        { value: '7d', label: '7D' }, { value: '30d', label: '30D' }, { value: '90d', label: '90D' }, { value: 'all', label: 'All time' },
      ]} />
      {teams.state === 'unavailable' ? <Button type="button" variant="outline" onClick={onRetryTeams}>Retry team options</Button> : null}
    </div>
  )
}
