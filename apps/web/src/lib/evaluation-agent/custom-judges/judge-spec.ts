// Owner-written judges ("write your own judge").
//
// A custom judge is a rubric the owner writes by hand: their criteria, the
// levels they use, and anchor examples taken from decks they have read, each
// with the reason it earns its level. The model only applies the rubric. It
// never writes or edits it. The owner checks the judge against their own
// ratings of a small golden set before trusting it (see calibration.ts).

export const CUSTOM_JUDGE_SPEC_VERSION = 'custom-judge-v1'

export type CustomJudgeLevel = {
  /** 1 is the weakest level. Levels are numbered 1..N with no gaps. */
  level: number
  label: string
  /** What a deck must show to earn this level, in the owner's words. */
  description: string
  /** Inclusive score band on the 1-10 scale. Bands must not overlap. */
  min_score: number
  max_score: number
}

export type CustomJudgeAnchor = {
  /** Deck the owner took the example from (never sent to the model as a hint about the deck under review). */
  source: string
  /** Short excerpt or slide summary, as the owner remembers it. */
  excerpt: string
  level: number
  score: number
  /** Why this earns the level. The article's main lesson: a reason teaches more than a number. */
  reason: string
}

export type CustomJudgeCriterion = {
  id: string
  name: string
  /** The question the owner asks of every deck for this criterion. */
  question: string
  /** Weight in the overall score. 0 keeps the criterion visible but out of the total. */
  weight: number
  /** If true, a score at or below the deal-breaker score caps the overall score. */
  deal_breaker?: boolean
  levels: CustomJudgeLevel[]
  anchors: CustomJudgeAnchor[]
}

export type CustomJudgeSpec = {
  version: typeof CUSTOM_JUDGE_SPEC_VERSION
  id: string
  name: string
  /** Who wrote the rubric. Required: the point is that a person, not a model, authored it. */
  author: string
  /** Who the judge is and how they decide, in one or two sentences. */
  stance: string
  /** Overall score at or above which this judge would take a meeting. */
  backing_bar: number
  /** A deal-breaker criterion at or below this score caps the overall at deal_breaker_cap. */
  deal_breaker_score?: number
  deal_breaker_cap?: number
  criteria: CustomJudgeCriterion[]
}

export type SpecIssue = { severity: 'error' | 'warning'; path: string; message: string }

export const DEFAULT_DEAL_BREAKER_SCORE = 3
export const DEFAULT_DEAL_BREAKER_CAP = 5
export const MIN_ANCHORS_PER_CRITERION = 2

const ID_PATTERN = /^[a-z][a-z0-9_]{1,40}$/

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/**
 * Check a hand-written spec. Errors block a run; warnings are the article's
 * pitfalls (thin anchors, anchors without reasons, numbers that act as
 * magnets) and are shown to the owner but do not block.
 */
export function validateJudgeSpec(input: unknown): SpecIssue[] {
  const issues: SpecIssue[] = []
  const error = (path: string, message: string) => issues.push({ severity: 'error', path, message })
  const warn = (path: string, message: string) => issues.push({ severity: 'warning', path, message })

  if (!input || typeof input !== 'object') {
    error('', 'Spec must be a JSON object')
    return issues
  }
  const spec = input as Partial<CustomJudgeSpec>
  if (spec.version !== CUSTOM_JUDGE_SPEC_VERSION) error('version', `Must be "${CUSTOM_JUDGE_SPEC_VERSION}"`)
  if (!nonEmpty(spec.id) || !ID_PATTERN.test(spec.id)) error('id', 'Use lowercase letters, digits and underscores')
  if (!nonEmpty(spec.name)) error('name', 'Required')
  if (!nonEmpty(spec.author)) error('author', 'Name the person who wrote this rubric')
  if (!nonEmpty(spec.stance)) error('stance', 'Required')
  if (!isFiniteNumber(spec.backing_bar) || spec.backing_bar < 1 || spec.backing_bar > 10) {
    error('backing_bar', 'Must be a number from 1 to 10')
  }
  if (spec.deal_breaker_score !== undefined && (!isFiniteNumber(spec.deal_breaker_score) || spec.deal_breaker_score < 1 || spec.deal_breaker_score > 10)) {
    error('deal_breaker_score', 'Must be a number from 1 to 10')
  }
  if (spec.deal_breaker_cap !== undefined && (!isFiniteNumber(spec.deal_breaker_cap) || spec.deal_breaker_cap < 1 || spec.deal_breaker_cap > 10)) {
    error('deal_breaker_cap', 'Must be a number from 1 to 10')
  }
  if (!Array.isArray(spec.criteria) || spec.criteria.length === 0) {
    error('criteria', 'Add at least one criterion')
    return issues
  }

  const seen = new Set<string>()
  let totalWeight = 0
  spec.criteria.forEach((criterion, index) => {
    const at = `criteria[${index}]`
    if (!criterion || typeof criterion !== 'object') {
      error(at, 'Must be an object')
      return
    }
    if (!nonEmpty(criterion.id) || !ID_PATTERN.test(criterion.id)) error(`${at}.id`, 'Use lowercase letters, digits and underscores')
    else if (seen.has(criterion.id)) error(`${at}.id`, `Duplicate id "${criterion.id}"`)
    else seen.add(criterion.id)
    if (!nonEmpty(criterion.name)) error(`${at}.name`, 'Required')
    if (!nonEmpty(criterion.question)) error(`${at}.question`, 'Required')
    if (!isFiniteNumber(criterion.weight) || criterion.weight < 0) error(`${at}.weight`, 'Must be 0 or more')
    else totalWeight += criterion.weight

    const levels = Array.isArray(criterion.levels) ? [...criterion.levels].sort((a, b) => a.level - b.level) : []
    if (levels.length < 3) error(`${at}.levels`, 'Use at least 3 levels, each with a description')
    levels.forEach((level, levelIndex) => {
      const lat = `${at}.levels[${levelIndex}]`
      if (level.level !== levelIndex + 1) error(lat, 'Levels must be numbered 1..N with no gaps')
      if (!nonEmpty(level.label) || !nonEmpty(level.description)) error(lat, 'Each level needs a label and a description')
      if (!isFiniteNumber(level.min_score) || !isFiniteNumber(level.max_score) || level.min_score > level.max_score
        || level.min_score < 1 || level.max_score > 10) {
        error(lat, 'Score band must satisfy 1 <= min_score <= max_score <= 10')
      } else if (levelIndex > 0) {
        const previous = levels[levelIndex - 1]
        if (isFiniteNumber(previous.max_score) && level.min_score <= previous.max_score) {
          error(lat, `Band overlaps level ${previous.level}; higher levels must start above the level below`)
        }
      }
    })

    const anchors = Array.isArray(criterion.anchors) ? criterion.anchors : []
    if (anchors.length < MIN_ANCHORS_PER_CRITERION) {
      warn(`${at}.anchors`, `Only ${anchors.length} anchor(s). Add at least ${MIN_ANCHORS_PER_CRITERION} from decks you have read, a strong one and a weak one`)
    }
    const anchorLevels = new Set<number>()
    const anchorScores = new Map<number, number>()
    anchors.forEach((anchor, anchorIndex) => {
      const aat = `${at}.anchors[${anchorIndex}]`
      if (!nonEmpty(anchor.excerpt)) error(aat, 'Anchor needs an excerpt')
      if (!nonEmpty(anchor.reason)) error(aat, 'Anchor needs a reason (why it earns this level)')
      const band = levels.find((level) => level.level === anchor.level)
      if (!band) error(aat, `Level ${anchor.level} is not defined`)
      else if (!isFiniteNumber(anchor.score) || anchor.score < band.min_score || anchor.score > band.max_score) {
        error(aat, `Score must sit inside level ${anchor.level}'s band (${band.min_score}-${band.max_score})`)
      }
      anchorLevels.add(anchor.level)
      if (isFiniteNumber(anchor.score)) anchorScores.set(anchor.score, (anchorScores.get(anchor.score) || 0) + 1)
    })
    if (anchors.length >= MIN_ANCHORS_PER_CRITERION && anchorLevels.size < 2) {
      warn(`${at}.anchors`, 'All anchors sit on one level. Spread them so the judge sees what separates levels')
    }
    for (const [score, count] of anchorScores) {
      if (count >= 3) warn(`${at}.anchors`, `${count} anchors share the score ${score}; repeated numbers become score magnets`)
    }
  })

  if (totalWeight <= 0) error('criteria', 'At least one criterion needs a weight above 0')
  return issues
}

export function assertValidJudgeSpec(input: unknown): CustomJudgeSpec {
  const errors = validateJudgeSpec(input).filter((issue) => issue.severity === 'error')
  if (errors.length > 0) {
    throw new Error(`Invalid judge spec:\n${errors.map((issue) => `- ${issue.path || '(root)'}: ${issue.message}`).join('\n')}`)
  }
  return input as CustomJudgeSpec
}

export function levelBand(criterion: CustomJudgeCriterion, level: number): CustomJudgeLevel | undefined {
  return criterion.levels.find((entry) => entry.level === level)
}
