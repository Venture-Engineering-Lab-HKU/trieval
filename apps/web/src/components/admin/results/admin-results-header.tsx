import { Braces, ChevronDown, Download, FileText, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ReportToolbarHeader } from '@/components/submissions/report-toolbar-header'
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
  | 'setShowExport'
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
  setShowExport,
  openReEvaluationModal,
  deckTitle,
  teamName,
  selectedVersionName,
  selectedReportModeLabel,
}: Props) {
  return (
    <ReportToolbarHeader title={deckTitle} backHref="/admin/submissions" status={deck.status === 'completed' ? 'Evaluated' : deck.status} metadata={<><span>{selectedReportModeLabel}</span><span>{teamName}</span></>} actions={<>
        <Button type="button" variant="outline" onClick={() => setShowVersionsPanel(true)}>{selectedVersionName}<ChevronDown className="size-4" /></Button>
        <Button type="button" variant="outline" size="icon" onClick={openAddVersionModal} aria-label="Add new version"><Plus className="size-4" /></Button>
        <Button type="button" variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}><FileText className="size-4" />Material</Button>
        {evaluations.length > 0 && <>
          <Button type="button" variant="outline" onClick={() => setShowRawData(true)}><Braces className="size-4" />Raw data</Button>
          <Button type="button" variant="outline" onClick={() => setShowExport(true)}><Download className="size-4" />Export</Button>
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
