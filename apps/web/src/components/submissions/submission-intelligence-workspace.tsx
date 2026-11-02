'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { useGrowthSection } from '@/lib/workspace/submissions/growth/use-growth-section'
import { useDiscovery, type DiscoveryController } from '@/lib/workspace/submissions/intelligence/use-discovery'
import { discoveryRequest } from '@/lib/workspace/submissions/intelligence/client'
import { crunchbaseFailureMessage } from '@/lib/workspace/submissions/intelligence/crunchbase-status'
import { type Company, type CompanyProvider, type Program } from '@/lib/workspace/submissions/intelligence/contracts'
import { CompanyResults, ProgramResults, SavedProgramRow } from './intelligence-results'
import { GrowthState } from './growth-state'

export function ResearchFeedback({ controller }: { controller: DiscoveryController }) {
  const snapshot = controller.data?.state.snapshot
  const failure = controller.error || (controller.data?.state.attempt?.status === 'failed' ? controller.data.state.attempt.error : null)
  return <>
    {controller.loading ? <p role="status" className="py-6 text-sm text-muted-foreground">Loading saved research…</p> : null}
    {controller.running ? <p role="status" aria-live="polite" className="border-b border-border py-4 text-sm">Searching sources. You can keep working in the other workspace.</p> : null}
    {failure ? <div className="space-y-3 rounded-[var(--radius-control)] border border-border bg-card p-4"><p role="alert" className="text-sm text-destructive">{failure}</p>{snapshot ? <p className="text-xs text-muted-foreground">Your previous results are still shown below.</p> : null}<Button type="button" variant="outline" size="sm" disabled={controller.running || controller.loading} onClick={() => void controller.reload()}>Reload saved results</Button></div> : null}
    {controller.data?.state.attempt?.status === 'running' && !controller.running && !controller.loading ? <p role="status" className="text-sm text-muted-foreground">The previous search was interrupted. You can start a new search.</p> : null}
    {!controller.loading && !controller.running && !failure && !snapshot ? <div className="py-10"><h3 className="text-lg font-semibold">Research for your business</h3><p className="mt-2 max-w-lg text-sm text-muted-foreground">Find relevant companies and programs using the business described in your submission. Every result includes a source.</p></div> : null}
    {snapshot ? <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-2 border-b border-border pb-4 text-xs text-muted-foreground"><p>Updated {new Date(snapshot.checkedAt).toLocaleDateString()}</p><details className="min-w-0"><summary className="cursor-pointer">About this research</summary><div className="mt-2 max-w-3xl space-y-2 [overflow-wrap:anywhere]">{snapshot.notices.map((notice, index) => <p key={index}>{notice}</p>)}{snapshot.consumedTokens !== null ? <p>{snapshot.consumedTokens} Crunchbase data tokens used</p> : null}</div></details>{snapshot.notices.filter(notice => /One search|exhausted|unavailable/i.test(notice)).map((notice, index) => <p key={index} className="basis-full">{notice}</p>)}</div> : null}
  </>
}
function actionFor(item: Company | Program): GrowthAction {
  const program = 'organizer' in item
  return { id: `${program ? 'program' : 'company'}-${item.id}`, title: `${program ? 'Prepare an application for' : 'Compare our product with'} ${item.name}`,
    reason: item.description, nextStep: program ? 'Check eligibility and the current application deadline on the organizer website.' : 'Review the company website and identify a concrete difference in our product or customer experience.',
    completion: program ? 'Application requirements checked and next steps recorded.' : 'A source-backed comparison is recorded.', category: program ? 'Applications' : 'Market research', criterionId: '',
    origin: program ? 'opportunity' : 'competitor', sourceId: item.id, reportIds: [], references: [item.sourceUrl], priority: 'Medium', status: 'todo', owner: '', dueDate: '', notes: '' }
}

export function SubmissionIntelligenceWorkspace({ actorId, versionId, addAction }: { actorId: string; versionId: string; addAction: (action: GrowthAction) => Promise<boolean> }) {
  const companies = useDiscovery(actorId, versionId, 'companies'), programs = useDiscovery(actorId, versionId, 'programs')
  const companySaved = useGrowthSection({ actorId, versionId, section: 'competitors' }), programSaved = useGrowthSection({ actorId, versionId, section: 'opportunities' })
  const [selected, setSelected] = useState<'companies' | 'programs'>('companies')
  const [companyProvider, setCompanyProvider] = useState<CompanyProvider>('web')
  const sourceControlId = useId()
  const [connecting, setConnecting] = useState(false), connectionBusy = useRef(false)
  const mounted = useRef(true)
  const [connectionError, setConnectionError] = useState<string | null>(null), [message, setMessage] = useState<string | null>(null)
  const companyRequest = companies.data?.state.attempt?.requestId + ':' + companies.data?.state.attempt?.status
  const programRequest = programs.data?.state.attempt?.requestId + ':' + programs.data?.state.attempt?.status
  useEffect(() => { companySaved.reload() /* independent searches advance the document revision */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyRequest])
  useEffect(() => { programSaved.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programRequest])
  useEffect(() => {
    mounted.current = true
    const outcome = new URLSearchParams(window.location.search).get('crunchbase')
    const failure = crunchbaseFailureMessage(outcome)
    const reference = new URLSearchParams(window.location.search).get('crunchbase_reference')
    if (failure) setConnectionError(failure + (reference && /^[\da-f-]{36}$/i.test(reference) ? ` Reference: ${reference}` : ''))
    if (outcome) { const url = new URL(window.location.href); url.searchParams.delete('crunchbase'); url.searchParams.delete('crunchbase_reference'); window.history.replaceState(window.history.state, '', url) }
    return () => { mounted.current = false }
    // The parent keys this workspace by actor and version.
  }, [actorId, versionId])
  const connect = async () => {
    if (connectionBusy.current) return
    connectionBusy.current = true; setConnecting(true); setConnectionError(null)
    try {
      const body = await discoveryRequest('/api/user/integrations/crunchbase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnTo: window.location.pathname + window.location.search }) })
      if (!mounted.current) return
      const url = new URL(String(body.url))
      if (url.origin !== 'https://www.crunchbase.com' || url.pathname !== '/oauth/authorize') throw new Error('Crunchbase sign-in returned an invalid destination.')
      window.location.assign(url.href)
    } catch (error) { if (mounted.current) { setConnectionError(error instanceof Error ? error.message : 'Crunchbase could not be connected.'); setConnecting(false) }; connectionBusy.current = false }
  }
  const disconnect = async () => {
    if (connectionBusy.current) return
    connectionBusy.current = true; setConnecting(true)
    try { await discoveryRequest('/api/user/integrations/crunchbase', { method: 'DELETE' }); if (mounted.current) await companies.reload() }
    catch (error) { if (mounted.current) setConnectionError(error instanceof Error ? error.message : 'Disconnect failed.') }
    finally { if (mounted.current) setConnecting(false); connectionBusy.current = false }
  }
  const saveCompany = async (company: Company) => {
    const saved = companySaved.data.savedCompanies || [], exists = saved.some(item => item.id === company.id)
    if (!exists && saved.length >= 30) { setMessage('Your company watchlist has reached its 30-company limit.'); return }
    await companySaved.save({ ...companySaved.data, savedCompanies: exists ? saved.filter(item => item.id !== company.id) : [...saved, company] })
  }
  const saveProgram = async (program: Program) => {
    const saved = programSaved.data.savedPrograms || [], exists = saved.some(item => item.program.id === program.id)
    if (!exists && saved.length >= 30) { setMessage('Your application list has reached its 30-program limit.'); return }
    await programSaved.save({ ...programSaved.data, savedPrograms: exists ? saved.filter(item => item.program.id !== program.id) : [...saved, { program, status: 'saved', notes: '' }] })
  }
  const addTask = async (item: Company | Program) => { if (await addAction(actionFor(item))) setMessage('Added to your action plan.') }
  const controller = selected === 'companies' ? companies : programs
  const provider = selected === 'companies' && companies.data?.connected ? companyProvider : 'web'
  const searchAvailable = provider === 'crunchbase' ? controller.data?.crunchbaseAvailable : controller.data?.available
  const disabledCompanies = !companySaved.ready || companySaved.saving || companies.running
  const disabledPrograms = !programSaved.ready || programSaved.saving || programs.running
  return <section aria-label="Market research" className="min-w-0 max-w-full space-y-5 border-t border-border pt-7 [overflow-wrap:anywhere]">
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-4"><div className="min-w-0"><h2 className="text-xl font-semibold">Market research</h2><p className="mt-1 text-sm text-muted-foreground">Competitors and opportunities, based on your submission.</p></div>
      <Button type="button" className="w-full sm:w-auto" disabled={controller.loading || controller.running || !searchAvailable} onClick={() => void controller.run(provider)}>{controller.running ? 'Researching…' : controller.data?.state.snapshot ? selected === 'companies' ? 'Refresh competitors' : 'Refresh programs' : selected === 'companies' ? 'Find competitors' : 'Find programs'}</Button>
    </header>
    {!controller.loading && controller.data && !searchAvailable ? <p role="status" className="text-sm text-muted-foreground">Research is temporarily unavailable. Saved results remain accessible.</p> : null}
    <nav aria-label="Research workspaces" className="flex flex-wrap gap-1 border-b border-border">{([{ id: 'companies', label: 'Competitors' }, { id: 'programs', label: 'Programs & competitions' }] as const).map(item => <Button key={item.id} type="button" variant="ghost" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)} className={cn('max-w-full whitespace-normal rounded-none border-b-2 px-4', selected === item.id ? 'border-foreground font-semibold' : 'border-transparent text-muted-foreground')}>{item.label}</Button>)}</nav>
    {connectionError ? <p role="alert" className="text-sm text-destructive">{connectionError}</p> : null}
    {message ? <p role="status" className="text-sm">{message}</p> : null}
    <div className="min-w-0 space-y-5"><ResearchFeedback controller={controller} />
        {selected === 'companies' ? <>
          {companies.data?.state.snapshot?.companies.length ? <CompanyResults key={companies.data.state.snapshot.requestId} companies={companies.data.state.snapshot.companies} savedIds={(companySaved.data.savedCompanies || []).map(item => item.id)} disabled={disabledCompanies} onSave={item => void saveCompany(item)} /> : companies.data?.state.snapshot && !companies.running && !companies.error && companies.data.state.attempt?.status !== 'failed' ? <p className="py-6 text-sm text-muted-foreground">No source-backed competitors were found for this submission. You can refresh the research later.</p> : null}
          <section className="space-y-3 border-t border-border pt-5" aria-label="Company watchlist"><GrowthState {...companySaved} /><details><summary className="cursor-pointer text-sm font-semibold">Saved companies <span className="font-normal text-muted-foreground">({companySaved.ready ? companySaved.data.savedCompanies?.length || 0 : '…'})</span></summary>
            {(companySaved.data.savedCompanies || []).length ? <ul className="divide-y divide-border">{companySaved.data.savedCompanies?.map(company => <li key={company.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><a href={company.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold hover:underline">{company.name} ↗</a><div className="flex max-w-full flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={disabledCompanies} onClick={() => void addTask(company)}>Add to action plan</Button><Button type="button" size="sm" variant="ghost" disabled={disabledCompanies} onClick={() => void saveCompany(company)}>Remove</Button></div></li>)}</ul> : companySaved.ready ? <p className="text-xs text-muted-foreground">Save companies to keep them here across searches.</p> : null}
            {companySaved.data.entries.length ? <details className="text-sm"><summary className="cursor-pointer font-semibold">Earlier comparison notes ({companySaved.data.entries.length})</summary><ul className="divide-y divide-border">{companySaved.data.entries.map(item => <li key={item.id} className="space-y-2 py-3"><a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{item.companyName}</a><p>{item.companySummary}</p><p>{item.similarity}</p><p>{item.difference}</p>{item.nextTest ? <p>{item.nextTest}</p> : null}</li>)}</ul></details> : null}
          </details></section>
        </> : <>
          {programs.data?.state.snapshot?.programs.length ? <ProgramResults key={programs.data.state.snapshot.requestId} programs={programs.data.state.snapshot.programs} savedIds={(programSaved.data.savedPrograms || []).map(item => item.program.id)} disabled={disabledPrograms} onSave={item => void saveProgram(item)} /> : programs.data?.state.snapshot && !programs.running && !programs.error && programs.data.state.attempt?.status !== 'failed' ? <p className="py-6 text-sm text-muted-foreground">No suitable organizer pages were found for this submission. You can refresh the research later.</p> : null}
          <section className="space-y-3 border-t border-border pt-5" aria-label="Application pipeline"><GrowthState {...programSaved} /><details><summary className="cursor-pointer text-sm font-semibold">Saved programs <span className="font-normal text-muted-foreground">({programSaved.ready ? programSaved.data.savedPrograms?.length || 0 : '…'})</span></summary>
            <ul className="divide-y divide-border">{programSaved.data.savedPrograms?.map(item => <SavedProgramRow key={item.program.id} item={item} disabled={disabledPrograms} onStatus={status => void programSaved.save({ ...programSaved.data, savedPrograms: programSaved.data.savedPrograms?.map(saved => saved.program.id === item.program.id ? { ...saved, status } : saved) })} onRemove={() => void saveProgram(item.program)} onTask={() => void addTask(item.program)} />)}</ul>
            {!programSaved.data.savedPrograms?.length && programSaved.ready ? <p className="text-xs text-muted-foreground">Save a program to track preparation and applications here.</p> : null}
            {programSaved.data.shortlist.length ? <details className="text-sm"><summary className="cursor-pointer font-semibold">Earlier saved applications ({programSaved.data.shortlist.length})</summary><ul>{programSaved.data.shortlist.map(item => <li key={item.opportunity.id} className="space-y-1 py-3"><a href={item.opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{item.opportunity.name}</a><p>{item.status} · {item.opportunity.deadlineLabel}</p>{item.notes ? <p>{item.notes}</p> : null}</li>)}</ul></details> : null}
          </details></section>

        </>}
    </div>
    {selected === 'companies' ? <details className="min-w-0 border-t border-border pt-4 text-xs text-muted-foreground"><summary className="w-fit cursor-pointer font-semibold">Research settings</summary>
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-3">
        {companies.data?.connected ? <><label htmlFor={sourceControlId}>Source</label><NativeSelect id={sourceControlId} className="w-auto max-w-full" value={provider} disabled={companies.running || companies.loading} onChange={event => setCompanyProvider(event.target.value as CompanyProvider)}><option value="web">Web research</option><option value="crunchbase">Crunchbase</option></NativeSelect><Button type="button" size="sm" variant="ghost" disabled={connecting || companies.running} onClick={() => void disconnect()}>Disconnect Crunchbase</Button></> : <><p>Crunchbase is optional. Research works without another account.</p><Button type="button" size="sm" variant="outline" disabled={connecting || companies.running || !companies.data?.crunchbaseAvailable} onClick={() => void connect()}>{connecting ? 'Opening sign-in…' : 'Connect Crunchbase'}</Button></>}
      </div>
    </details> : null}
  </section>
}
