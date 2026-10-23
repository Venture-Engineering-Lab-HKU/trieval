'use client'

import { useEffect, useState } from 'react'
import {
  emptyOpportunityProfile, hasOpportunityProfile, nextOpportunityRefreshDelay, suggestStartupOpportunities,
} from '../startup-opportunities'

export function useStartupOpportunities() {
  const [profile, setProfile] = useState(emptyOpportunityProfile)
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const at = Date.now()
      setNow(new Date(at))
      timer = setTimeout(refresh, nextOpportunityRefreshDelay(at))
    }
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh() }
    refresh()
    document.addEventListener('visibilitychange', onVisibility)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility) }
  }, [])

  return {
    profile, setProfile, now, hasProfile: hasOpportunityProfile(profile),
    suggestions: now ? suggestStartupOpportunities(profile, now) : [],
  }
}
