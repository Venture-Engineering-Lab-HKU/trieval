'use client'

import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { Cohort } from '@/lib/types'

interface CohortSelectorProps {
  value: string | null
  onChange: (cohortId: string | null) => void
  placeholder?: string
  includeAll?: boolean
  className?: string
}

export function CohortSelector({
  value,
  onChange,
  placeholder = 'All Teams',
  includeAll = true,
  className = '',
}: CohortSelectorProps) {
  const [cohorts, setCohorts] = useState<Cohort[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData.session?.access_token
        if (!token) return

        const res = await fetch('/api/cohorts?status=active', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (res.ok) {
          const { cohorts: data } = await res.json()
          setCohorts(data ?? [])
        }
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  return (
    <div className={`relative inline-block ${className}`}>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={loading}
        className="h-11 w-full appearance-none rounded-full border border-[rgba(14,15,12,0.14)] bg-white pl-4 pr-10 text-sm font-black text-[#0e0f0c] shadow-sm transition focus:outline-none focus:ring-2 focus:ring-[#9fe870] disabled:opacity-60"
        aria-label="Filter by team"
      >
        {includeAll && <option value="">{loading ? 'Loading…' : placeholder}</option>}
        {cohorts.map((c) => (
          <option key={c.cohort_id} value={c.cohort_id}>
            {c.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
    </div>
  )
}
