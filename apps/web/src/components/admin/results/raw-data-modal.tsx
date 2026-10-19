import { RawDataDialog } from '@/components/submissions/raw-data-dialog'
import type { DeckWithTeam } from '@/lib/evaluation/admin-results/contracts'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { EvaluationWithJudge } from '@/lib/evaluation/reports/admin-contracts'
import { adminResultsRawData } from '@/lib/evaluation/admin-results/read'
import { formatVersionName } from '@/lib/versions/version-format'

export function RawDataModal({
  deck,
  versions,
  reports,
  evaluations,
  onClose,
}: {
  deck: DeckWithTeam
  versions: BranchPayload[]
  reports: EvaluationResultsReport[]
  evaluations: EvaluationWithJudge[]
  onClose: () => void
}) {
  const payload = adminResultsRawData(deck, versions, reports, evaluations)
  const json = JSON.stringify(payload, null, 2)

  return (
    <RawDataDialog
      description="Technical payload for the selected version. It stays out of the main report."
      json={json}
      metadata={[
        { label: 'Version', value: formatVersionName(deck.branch_name, deck.branch_order) },
        { label: 'Reports', value: reports.length },
        { label: 'Status', value: deck.status },
        { label: 'Versions', value: versions.length },
      ]}
      onClose={onClose}
    />
  )
}
