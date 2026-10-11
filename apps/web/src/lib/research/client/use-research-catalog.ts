'use client'
import { useDeferredValue, useState } from 'react'
import { useAuth } from '@/components/layout/auth-provider'
import { ALL_FILTER, DEFAULT_FILTERS } from '../catalog-contracts'
import { researchListUrl, validResearchList } from './read-research'
import { useResearchRead } from './use-research-read'

export function useResearchCatalog(enabled: boolean) {
  const { user, loading: authLoading } = useAuth()
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const read = useResearchRead(user?.id ?? null, enabled && !authLoading, researchListUrl(deferredQuery, filters), validResearchList)
  const filtersActive = Boolean(query.trim() || filters.status !== ALL_FILTER || filters.study !== ALL_FILTER || filters.activityType !== ALL_FILTER)
  const clearFilters = () => { setQuery(''); setFilters(DEFAULT_FILTERS) }
  return { ...read, query, setQuery, filters, setFilters, filtersActive, clearFilters }
}
