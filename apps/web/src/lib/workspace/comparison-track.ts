export const COMPARISON_TRACKS = ['AI', 'Med', 'Others'] as const
export type ComparisonTrack = (typeof COMPARISON_TRACKS)[number]

const TRACK_SET = new Set<string>(COMPARISON_TRACKS)
const AI_PATTERN = /(^|[^a-z])(ai|ml)([^a-z]|$)|machine learning|nlp|computer vision|robotics|automation|deep tech/i
const MED_PATTERN = /(^|[^a-z])med([^a-z]|$)|health|healthcare|medtech|biotech|pharma|wellness|life science|digital health/i

export function isComparisonTrack(value: unknown): value is ComparisonTrack {
  return typeof value === 'string' && TRACK_SET.has(value)
}

export function normalizeComparisonTrack(value: unknown, fallback: ComparisonTrack = 'Others'): ComparisonTrack {
  return isComparisonTrack(value) ? value : fallback
}

export function normalizeComparisonTracks(value: unknown): ComparisonTrack[] {
  if (!Array.isArray(value)) return []
  const unique = new Set<ComparisonTrack>()
  for (const item of value) {
    if (isComparisonTrack(item)) {
      unique.add(item)
    }
  }
  return COMPARISON_TRACKS.filter((track) => unique.has(track))
}

function extractIndustryFocus(traits: unknown): string[] {
  if (!traits || typeof traits !== 'object') return []
  const maybeFocus = (traits as { industry_focus?: unknown }).industry_focus
  if (!Array.isArray(maybeFocus)) return []
  return maybeFocus
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter(Boolean)
}

export function inferComparisonTracksFromProfile(expertise: unknown, traits: unknown): ComparisonTrack[] {
  const expertiseText = typeof expertise === 'string' ? expertise : ''
  const focusText = extractIndustryFocus(traits).join(' ')
  const profileText = `${expertiseText} ${focusText}`.trim()

  const matchesAi = AI_PATTERN.test(profileText)
  const matchesMed = MED_PATTERN.test(profileText)

  const inferred = new Set<ComparisonTrack>()
  if (matchesAi) inferred.add('AI')
  if (matchesMed) inferred.add('Med')
  if (inferred.size === 0) inferred.add('Others')

  return COMPARISON_TRACKS.filter((track) => inferred.has(track))
}

export type JudgeTrackSource = {
  comparison_tracks?: unknown
  expertise?: unknown
  traits?: unknown
}

export function resolveJudgeComparisonTracks(source: JudgeTrackSource): ComparisonTrack[] {
  const explicit = normalizeComparisonTracks(source.comparison_tracks)
  if (explicit.length > 0) {
    return explicit
  }
  return inferComparisonTracksFromProfile(source.expertise, source.traits)
}

export function judgeMatchesComparisonTrack(source: JudgeTrackSource, track: ComparisonTrack): boolean {
  return resolveJudgeComparisonTracks(source).includes(track)
}

export function getJudgeTrackCoverage(judges: JudgeTrackSource[]): Record<ComparisonTrack, number> {
  const coverage: Record<ComparisonTrack, number> = {
    AI: 0,
    Med: 0,
    Others: 0,
  }

  for (const judge of judges) {
    const tracks = resolveJudgeComparisonTracks(judge)
    for (const track of tracks) {
      coverage[track] += 1
    }
  }

  return coverage
}
