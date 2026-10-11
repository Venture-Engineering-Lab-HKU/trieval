'use client'

import { useEffect, useState } from 'react'
import { NativeSelect } from '@/components/ui/native-select'
import { supabase } from '@/lib/supabase'
import type { Cohort } from '@/lib/types'

interface CohortSelectorProps {
  value: string | null
  onChange: (cohortId: string | null) => void
  placeholder?: string
  includeAll?: boolean
  className?: string
  id?: string
  label?: string
  'aria-describedby'?: string
}

export function CohortSelector({
  value,
  onChange,
  placeholder = 'All Teams',
  includeAll = true,
  className = '',
  id,
  label = 'Filter by team',
  'aria-describedby': describedBy,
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
      <NativeSelect
        id={id}
        aria-describedby={describedBy}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={loading}
        aria-label={label}
      >
        {includeAll && <option value="">{loading ? 'Loading…' : placeholder}</option>}
        {cohorts.map((c) => (
          <option key={c.cohort_id} value={c.cohort_id}>
            {c.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  )
}
