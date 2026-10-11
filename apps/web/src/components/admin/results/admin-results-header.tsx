import { Braces, Download, FileText, Layers3, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ReportPageHeader, SubmissionStateBadge } from '@/components/submissions/report-page-header'
import type { AdminResultsController } from '@/lib/evaluation/admin-results/use-admin-results'
import type { DeckWithTeam } from '@/lib/evaluation/admin-results/contracts'
import type { adminResultsHeading } from '@/lib/evaluation/admin-results/read'

type Props = Pick<AdminResultsController,
  | 'selectedBranch'
  | 'evaluations'
  | 'reEvaluating'
  | 'openAddVersionModal'
  | 'setShowDeckPanel'
  | 'setShowVersionsPanel'
  | 'setShowRawData'
  | 'exportToCSV'
  | 'openReEvaluationModal'
> & ReturnType<typeof adminResultsHeading> & { deck: DeckWithTeam }

export function AdminResultsHeader({
  deck,
  selectedBranch,
  evaluations,
  reEvaluating,
  openAddVersionModal,
  setShowDeckPanel,
  setShowVersionsPanel,
  setShowRawData,
  exportToCSV,
  openReEvaluationModal,
  deckTitle,
  teamName,
  selectedVersionName,
  selectedReportModeLabel,
}: Props) {
  return (
    <ReportPageHeader title={deckTitle} backHref="/admin/submissions" backLabel="Current results"
      metadata={<>
        <Badge variant="outline">{selectedVersionName}</Badge>
        <Badge variant="outline">{selectedReportModeLabel}</Badge>
        <Badge variant="outline">Team: {teamName}</Badge>
        <SubmissionStateBadge status={deck.status} />
      </>}
      actions={<>
        <Button type="button" variant="outline" onClick={openAddVersionModal}><Plus className="size-4" />New version</Button>
        <Button type="button" variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}><FileText className="size-4" />Deck</Button>
        <Button type="button" variant="outline" onClick={() => setShowVersionsPanel(true)}><Layers3 className="size-4" />Versions</Button>
        {evaluations.length > 0 && <>
          <Button type="button" variant="outline" onClick={() => setShowRawData(true)}><Braces className="size-4" />Raw data</Button>
          <Button type="button" variant="outline" onClick={exportToCSV}><Download className="size-4" />Export</Button>
        </>}
        {evaluations.length > 0 && deck.status !== 'evaluating' && (
          <Button type="button" onClick={openReEvaluationModal} disabled={reEvaluating}>
            <RotateCcw className={reEvaluating ? 'size-4 animate-spin' : 'size-4'} />
            {reEvaluating ? 'Re-evaluating' : 'Re-evaluate'}
          </Button>
        )}
      </>}
    />
  )
}
