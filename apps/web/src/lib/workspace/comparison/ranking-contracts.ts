export type GroupCategoryRanking = {
  id: string
  category: string
  judge: string
  model: string
  depth: string
  rows: Array<{
    deck_id: string
    team_name: string
    score: number
    rank: number
    tied: boolean
  }>
}
