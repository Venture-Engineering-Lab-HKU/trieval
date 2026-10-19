import type { EvaluationProfile } from './editor-contracts'

export type ProfileDirectoryFilter = 'all' | 'mine' | 'ready-made'

export function summarizeProfileDirectory(profiles: EvaluationProfile[]) {
  const mine = profiles.filter(profile => profile.source_type === 'custom').length
  return { all: profiles.length, mine, readyMade: profiles.length - mine }
}

export function filterProfileDirectory(profiles: EvaluationProfile[], query: string, filter: ProfileDirectoryFilter) {
  const normalized = query.trim().toLowerCase()
  return profiles.filter(profile => {
    const sourceMatches = filter === 'all'
      || (filter === 'mine' ? profile.source_type === 'custom' : profile.source_type === 'system')
    const queryMatches = !normalized || [profile.name, profile.description, profile.purpose]
      .some(value => value?.toLowerCase().includes(normalized))
    return sourceMatches && queryMatches
  })
}
