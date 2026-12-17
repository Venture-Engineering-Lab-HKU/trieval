// The founder submit link: public wire shapes (no team ids, emails or tokens
// other than the caller's own).

export type CompetitionState = 'open' | 'not-open' | 'closed'

export type PublicCompetition = {
  name: string
  description: string | null
  opensAt: string | null
  closesAt: string | null
  tracks: string[]
  state: CompetitionState
}

/** What a founder sees of their own entry, from their private replace link. */
export type PublicEntry = {
  startupName: string
  founderName: string
  track: string | null
  submittedAt: string
  versions: number
}

export type SubmitPageData = { competition: PublicCompetition; entry: PublicEntry | null }

export type SubmitResult = { editToken: string; replaced: boolean }
