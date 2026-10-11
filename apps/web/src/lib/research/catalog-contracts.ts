export const ALL_FILTER = '__all__'
export type ResearchFilters = { status: string; study: string; activityType: string }
export const DEFAULT_FILTERS: ResearchFilters = { status: ALL_FILTER, study: ALL_FILTER, activityType: ALL_FILTER }
