'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardList,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquareText,
  Paperclip,
  PanelRightOpen,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ReviewQueuePanel } from '@/components/assistant/hitl/review-queue-panel'
import { PitchInputShelf, getShelfItemName, type ShelfItem } from '@/components/submissions/pitch-input-shelf'
import { authFetch } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import { validateProfileDraft } from '@/lib/evaluation-profile-assistant/drafts'
import type {
  AssistantArtifact,
  AssistantMessage,
  AssistantMessageAttachment,
  AssistantProfileDraft,
  AssistantProposedAction,
  AssistantRunResponse,
  AssistantSourceSummary,
  AssistantSurfaceContext,
  AssistantTaskState,
  AssistantToolEvent,
  AssistantValidationResult,
} from '@/lib/evaluation-profile-assistant/types'
import type { EvaluationMetric, EvaluationSubcriterion } from '@/lib/types'

type Props = {
  open: boolean
  onClose: () => void
  onProfileSaved: (profileId?: string) => void | Promise<void>
}

type RightPanelTab = 'draft' | 'trace'

const profileAssistantSurfaceContext: AssistantSurfaceContext = {
  surface: 'profiles',
  entityType: 'profile',
  pageTitle: 'Evaluation profiles',
  availableActions: ['create_profile', 'edit_profile', 'create_rubric', 'edit_rubric', 'create_judges'],
}

const SCOUT_GREETING = 'Hi. I am Trieval Scout. I can answer questions, discuss attached material, recommend an evaluation workflow, or prepare profile, rubric, and judge drafts for your approval.'

function uid() {
  return crypto.randomUUID()
}

function totalWeight(metrics: EvaluationMetric[]) {
  return metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
}

function lines(value: string) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

function subcriteriaToText(items?: EvaluationSubcriterion[]) {
  return (items || [])
    .map((item) => item.description ? `${item.name}: ${item.description}` : item.name)
    .join('\n')
}

function textToSubcriteria(value: string, metricId: string): EvaluationSubcriterion[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [rawName, ...descriptionParts] = line.split(':')
      const name = rawName.trim() || `Signal ${index + 1}`
      return {
        id: `${metricId}_signal_${index + 1}`,
        name,
        description: descriptionParts.join(':').trim() || name,
        weight: 0,
      }
    })
}

function slug(value: string, fallback: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return /^[a-z]/.test(normalized) ? normalized : fallback
}

function blankMetric(index: number): EvaluationMetric {
  const id = `criterion_${index + 1}`
  return {
    id,
    name: `Criterion ${index + 1}`,
    description: 'Describe what this criterion should evaluate.',
    weight: 0,
    order: index + 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    subcriteria: [],
    evidence_requirements: [],
    score_anchors: [
      { score: 3, label: 'Weak', description: 'Important evidence is missing or unclear.' },
      { score: 7, label: 'Strong', description: 'Evidence is specific, relevant, and mostly complete.' },
      { score: 10, label: 'Excellent', description: 'Evidence is specific, convincing, and directly tied to the review goal.' },
    ],
    calibration_examples: [],
  }
}

function blankJudge(index: number): AssistantProfileDraft['judges'][number] {
  return {
    name: `Judge ${index + 1}`,
    role_label: 'Reviewer',
    title: '',
    firm: 'Profile-owned reviewer',
    expertise: 'Review expertise',
    years_in_vc: '',
    investment_strategy: 'Review the submission against this profile purpose and visible evidence.',
    personality: 'Careful, direct, and evidence-led.',
    strictness: '3',
    risk_tolerance: '3',
    experience_level: '3',
    industry_focus: 'General',
    authoring_mode: 'form',
    prompt_override: '',
  }
}

function shelfItemsToFormData(formData: FormData, items: ShelfItem[]) {
  const links: Array<{ url: string; name?: string }> = []
  const examples: Array<{ name: string; fileUrl: string; contentType?: string }> = []

  for (const item of items) {
    if (item.kind === 'pdf-file' || item.kind === 'image-file' || item.kind === 'video-file') {
      formData.append('files', item.file)
    } else if (item.kind === 'url') {
      links.push({ url: item.url, name: getShelfItemName(item) })
    } else if (item.kind === 'example') {
      examples.push({ name: item.name, fileUrl: item.fileUrl, contentType: item.contentType })
    }
  }

  formData.append('links', JSON.stringify(links))
  formData.append('examples', JSON.stringify(examples))
}

function shelfItemToMessageAttachment(item: ShelfItem): AssistantMessageAttachment {
  const kind = item.kind === 'pdf-file'
    ? 'pdf'
    : item.kind === 'image-file'
      ? 'image'
      : item.kind === 'video-file'
        ? 'video'
        : item.kind === 'url'
          ? 'url'
          : item.contentType

  return {
    id: item.id,
    name: getShelfItemName(item),
    kind,
  }
}

function mergeSourceSummaries(
  current: AssistantSourceSummary[],
  incoming: AssistantSourceSummary[]
) {
  const byId = new Map<string, AssistantSourceSummary>()
  for (const source of [...current, ...incoming]) {
    byId.set(source.id, source)
  }
  return Array.from(byId.values())
}

export function EvaluationProfileAssistantModal({ open, onClose, onProfileSaved }: Props) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [sessionId, setSessionId] = useState<string>(() => uid())
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: uid(),
      role: 'assistant',
      content: SCOUT_GREETING,
      tags: ['Needs goal'],
    },
  ])
  const [input, setInput] = useState('')
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([])
  const [sources, setSources] = useState<AssistantSourceSummary[]>([])
  const [toolEvents, setToolEvents] = useState<AssistantToolEvent[]>([])
  const [artifact, setArtifact] = useState<AssistantArtifact | null>(null)
  const [editableProfile, setEditableProfile] = useState<AssistantProfileDraft | null>(null)
  const [taskState, setTaskState] = useState<AssistantTaskState | null>(null)
  const [proposedActions, setProposedActions] = useState<AssistantProposedAction[]>([])
  const [skippedActionIds, setSkippedActionIds] = useState<string[]>([])
  const [reviewPanelHidden, setReviewPanelHidden] = useState(false)
  const [running, setRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [approvalOpen, setApprovalOpen] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [materialsOpen, setMaterialsOpen] = useState(false)
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('draft')

  const validation = useMemo(
    () => editableProfile ? validateProfileDraft(editableProfile) : artifact?.type === 'profile_draft' ? artifact.validation : null,
    [artifact, editableProfile]
  )
  const canSave = Boolean(editableProfile && validation && validation.errors.length === 0)

  useEffect(() => {
    if (!open) return
    messagesEndRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, running, open])

  if (!open) return null

  const resetConversation = () => {
    setSessionId(uid())
    setMessages([
      {
        id: uid(),
        role: 'assistant',
        content: SCOUT_GREETING,
        tags: ['Needs goal'],
      },
    ])
    setInput('')
    setShelfItems([])
    setSources([])
    setToolEvents([])
    setArtifact(null)
    setEditableProfile(null)
    setTaskState(null)
    setProposedActions([])
    setSkippedActionIds([])
    setReviewPanelHidden(false)
    setApprovalOpen(false)
    setMaterialsOpen(false)
    setRightPanelTab('draft')
  }

  const visibleProposedActions = proposedActions.filter((action) => !skippedActionIds.includes(action.id))

  const acceptReviewAction = (action?: AssistantProposedAction) => {
    if (action && action.target !== 'evaluation_profile') {
      toast.error('This proposal type is not executable in the profile-page test surface yet')
      return
    }
    if (!editableProfile) {
      toast.error('No editable profile draft is available')
      return
    }
    setApprovalOpen(true)
  }

  const editReviewAction = () => {
    setRightPanelTab('draft')
    setReviewPanelHidden(false)
  }

  const skipReviewAction = (action?: AssistantProposedAction) => {
    if (action) {
      setSkippedActionIds((current) => [...new Set([...current, action.id])])
    }
    setReviewPanelHidden(true)
    toast.message('Proposal skipped')
  }

  const rejectReviewAction = () => {
    setArtifact(null)
    setEditableProfile(null)
    setProposedActions([])
    setSkippedActionIds([])
    setReviewPanelHidden(false)
    setApprovalOpen(false)
    setMessages((current) => [
      ...current,
      {
        id: uid(),
        role: 'assistant',
        content: 'Rejected the current draft locally. Nothing was saved.',
        created_at: new Date().toISOString(),
        tags: ['Review required'],
      },
    ])
  }

  const sendMessage = async () => {
    const message = input.trim()
    if (!message && shelfItems.length === 0) return
    if (extracting) {
      toast.error('Wait for attachment processing to finish')
      return
    }

    const outgoingItems = shelfItems
    const attachments = outgoingItems.map(shelfItemToMessageAttachment)
    const userMessage: AssistantMessage = {
      id: uid(),
      role: 'user',
      content: message || `Use attached material: ${attachments.map((item) => item.name).join(', ')}`,
      created_at: new Date().toISOString(),
      attachments,
    }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setInput('')
    setShelfItems([])
    setMaterialsOpen(false)
    setRunning(true)

    try {
      const formData = new FormData()
      formData.append('session_id', sessionId)
      formData.append('message', message)
      formData.append('history', JSON.stringify(nextMessages.map(({ role, content }) => ({ role, content }))))
      formData.append('known_sources', JSON.stringify(sources))
      formData.append('task_state', JSON.stringify(taskState))
      formData.append('surface_context', JSON.stringify(profileAssistantSurfaceContext))
      shelfItemsToFormData(formData, outgoingItems)

      const res = await authFetch('/api/user/evaluation-profile-assistant', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json().catch(() => ({} as Partial<AssistantRunResponse> & { error?: unknown }))
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Assistant failed')

      const response = data as AssistantRunResponse
      setSessionId(response.session_id)
      setMessages((current) => [...current, ...response.messages])
      setToolEvents(response.tool_events || [])
      setTaskState(response.task_state || null)
      setProposedActions(response.proposed_actions || [])
      setSkippedActionIds([])
      setReviewPanelHidden(false)
      if (response.sources?.length) {
        setSources((current) => mergeSourceSummaries(current, response.sources))
      }
      if (response.artifact) {
        setArtifact(response.artifact)
        setEditableProfile(response.artifact.type === 'profile_draft' ? response.artifact.profile : null)
      }
      setRightPanelTab(response.artifact || response.sources?.length ? 'draft' : 'trace')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Assistant failed')
      setMessages((current) => [
        ...current,
        {
          id: uid(),
          role: 'assistant',
          content: 'I could not complete that run. Check the error and try again.',
          tags: ['Blocked'],
        },
      ])
    } finally {
      setRunning(false)
    }
  }

  const saveProfile = async () => {
    if (!editableProfile || !validation) return
    if (validation.errors.length > 0) {
      toast.error('Fix validation errors before saving')
      return
    }

    setSaving(true)
    try {
      const normalizedMetrics = editableProfile.metrics.map((metric, index) => ({
        ...metric,
        id: slug(metric.name || metric.id, `criterion_${index + 1}`),
        name: metric.name.trim() || `Criterion ${index + 1}`,
        description: metric.description.trim() || 'No description provided.',
        weight: Number(metric.weight) || 0,
        order: index + 1,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      }))
      const res = await authFetch('/api/user/evaluation-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editableProfile.name,
          description: editableProfile.description,
          purpose: editableProfile.purpose,
          judge_selection: editableProfile.judges.length > 3 ? 'random' : 'manual',
          rubric: {
            name: editableProfile.rubricName,
            description: editableProfile.rubricDescription,
            metrics: normalizedMetrics,
            rejection_reasons: lines(editableProfile.rejectionReasons),
          },
          prompt: {
            name: editableProfile.promptName,
            description: editableProfile.promptDescription,
            prompt_template: editableProfile.promptTemplate,
            visual_prompt_template: editableProfile.visualPromptTemplate,
            guidance_prompt: editableProfile.guidancePrompt,
          },
          judge_group: editableProfile.judges.map((judge) => ({
            ...judge,
            years_in_vc: judge.years_in_vc ? Number(judge.years_in_vc) : null,
            strictness: Number(judge.strictness || 3),
            risk_tolerance: Number(judge.risk_tolerance || 3),
            experience_level: Number(judge.experience_level || 3),
          })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not save profile')

      try {
        await authFetch('/api/user/evaluation-profile-assistant/approval', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            action_type: 'create_profile',
            approval_text: `User approved saving "${editableProfile.name}" as a new profile.`,
            result_ref: data.profile?.profile_id || null,
          }),
        })
      } catch {
        // The production profile save succeeded. Approval persistence can be repaired separately.
      }

      toast.success('Profile saved')
      setApprovalOpen(false)
      setMessages((current) => [
        ...current,
        {
          id: uid(),
          role: 'assistant',
          content: `Saved "${editableProfile.name}" as a new custom profile.`,
          tags: ['Applied'],
        },
      ])
      await onProfileSaved(data.profile?.profile_id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e0f0c]/55 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="relative flex h-[calc(100vh-16px)] w-full max-w-[1480px] flex-col overflow-hidden rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.30)_0_34px_90px] sm:h-[calc(100vh-32px)]">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[rgba(14,15,12,0.10)] bg-white px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
              <Bot className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
                <Sparkles className="size-3.5" />
                Trieval Scout
              </div>
              <h2 id="assistant-modal-title" className="truncate text-xl font-black text-[#0e0f0c] sm:text-2xl">Workspace assistant</h2>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <StatusPill label={editableProfile ? 'draft ready' : running ? 'working' : 'chat'} tone={editableProfile ? 'success' : running ? 'warning' : 'neutral'} />
            <button
              type="button"
              onClick={onClose}
              className="grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c]"
              aria-label="Close assistant"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 bg-[#f6f8f3] lg:grid-cols-[minmax(0,1fr)_460px]">
          <section className="flex min-h-0 flex-col bg-white">
            <div className="min-h-0 flex-1 overflow-y-auto bg-[#fbfcf8] px-3 py-4 sm:px-5">
              <div className="mx-auto flex min-h-full max-w-4xl flex-col gap-4">
                {messages.map((message) => (
                  <ChatBubble key={message.id} message={message} />
                ))}
                {running ? (
                  <div className="mr-auto flex items-center gap-2 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white px-4 py-3 text-sm font-black text-[#454745] shadow-sm">
                    <Loader2 className="size-4 animate-spin" />
                    Trieval Scout is working
                  </div>
                ) : null}
                <div className="lg:hidden">
                  {editableProfile && validation ? (
                    <div className="grid gap-4">
                      {!reviewPanelHidden ? (
                        <ReviewQueuePanel
                          artifact={artifact}
                          actions={visibleProposedActions}
                          validation={validation}
                          canSave={canSave}
                          saving={saving}
                          onAccept={acceptReviewAction}
                          onEdit={editReviewAction}
                          onSkip={skipReviewAction}
                          onReject={rejectReviewAction}
                        />
                      ) : null}
                      <ProfileArtifactEditor
                        draft={editableProfile}
                        validation={validation}
                        onChange={setEditableProfile}
                        onApprove={() => setApprovalOpen(true)}
                        canSave={canSave}
                        saving={saving}
                      />
                    </div>
                  ) : artifact?.type === 'extraction_draft' ? (
                    <ExtractionArtifact artifact={artifact} />
                  ) : taskState ? (
                    <WorkingBriefPanel taskState={taskState} proposedActions={proposedActions} sources={sources} />
                  ) : sources.length ? (
                    <EmptyArtifact sources={sources} />
                  ) : null}
                </div>
                <div ref={messagesEndRef} />
              </div>
            </div>

            <form
              className="shrink-0 border-t border-[rgba(14,15,12,0.10)] bg-white p-3 sm:p-4"
              onSubmit={(event) => {
                event.preventDefault()
                void sendMessage()
              }}
            >
              {materialsOpen ? (
                <div className="mb-3 max-h-[280px] overflow-y-auto rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-2">
                  <PitchInputShelf
                    items={shelfItems}
                    onChange={setShelfItems}
                    onExtractingChange={setExtracting}
                  />
                </div>
              ) : null}

              <div className="mx-auto max-w-4xl rounded-[24px] border border-[rgba(14,15,12,0.14)] bg-white p-2 shadow-[0_12px_34px_rgba(14,15,12,0.10)]">
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMaterialsOpen((current) => !current)}
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-full transition',
                      materialsOpen || shelfItems.length
                        ? 'bg-[#e2f6d5] text-[#163300]'
                        : 'bg-[#f4f7f0] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#163300]'
                    )}
                    aria-label="Add material"
                  >
                    <Paperclip className="size-4" />
                  </button>
                  <Textarea
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        void sendMessage()
                      }
                    }}
                    placeholder="Message Trieval Scout. Ask a question, discuss material, or request a draft."
                    className="max-h-32 min-h-11 flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm font-semibold shadow-none focus-visible:ring-0"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={running || extracting || (!input.trim() && shelfItems.length === 0)}
                    aria-label="Send message"
                  >
                    {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  </Button>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-semibold text-[#454745]">
                  <span>{shelfItems.length ? `${shelfItems.length} material item${shelfItems.length === 1 ? '' : 's'} attached` : 'Enter to send · Shift+Enter for a new line'}</span>
                  <button
                    type="button"
                    onClick={resetConversation}
                    disabled={running || saving}
                    className="rounded-full px-3 py-1 font-black text-[#454745] transition hover:bg-[#f4f7f0] hover:text-[#0e0f0c] disabled:opacity-40"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </form>
          </section>

          <aside className="hidden min-h-0 flex-col border-l border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] lg:flex">
            <div className="shrink-0 border-b border-[rgba(14,15,12,0.10)] bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
                <PanelRightOpen className="size-4" />
                Review panel
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRightPanelTab('draft')}
                  className={cn(
                    'flex h-10 items-center justify-center gap-2 rounded-full text-sm font-black transition',
                    rightPanelTab === 'draft' ? 'bg-[#0e0f0c] text-white' : 'bg-[#f4f7f0] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  )}
                >
                  <ClipboardList className="size-4" />
                  Review
                </button>
                <button
                  type="button"
                  onClick={() => setRightPanelTab('trace')}
                  className={cn(
                    'flex h-10 items-center justify-center gap-2 rounded-full text-sm font-black transition',
                    rightPanelTab === 'trace' ? 'bg-[#0e0f0c] text-white' : 'bg-[#f4f7f0] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  )}
                >
                  <ShieldCheck className="size-4" />
                  Trace
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {rightPanelTab === 'trace' ? (
                <RunStatusPanel toolEvents={toolEvents} sources={sources} />
              ) : editableProfile && validation ? (
                <div className="grid gap-4">
                  {!reviewPanelHidden ? (
                    <ReviewQueuePanel
                      artifact={artifact}
                      actions={visibleProposedActions}
                      validation={validation}
                      canSave={canSave}
                      saving={saving}
                      onAccept={acceptReviewAction}
                      onEdit={editReviewAction}
                      onSkip={skipReviewAction}
                      onReject={rejectReviewAction}
                    />
                  ) : null}
                  <ProfileArtifactEditor
                    draft={editableProfile}
                    validation={validation}
                    onChange={setEditableProfile}
                    onApprove={() => setApprovalOpen(true)}
                    canSave={canSave}
                    saving={saving}
                  />
                </div>
              ) : artifact?.type === 'extraction_draft' ? (
                <ExtractionArtifact artifact={artifact} />
              ) : taskState ? (
                <WorkingBriefPanel taskState={taskState} proposedActions={proposedActions} sources={sources} />
              ) : (
                <EmptyArtifact sources={sources} />
              )}
            </div>
          </aside>
        </div>
      </div>

      {approvalOpen && editableProfile && validation ? (
        <ApprovalModal
          draft={editableProfile}
          validation={validation}
          saving={saving}
          onCancel={() => setApprovalOpen(false)}
          onSave={saveProfile}
        />
      ) : null}
    </div>
  )
}

function ChatBubble({ message }: { message: AssistantMessage }) {
  const isUser = message.role === 'user'
  return (
    <article className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}>
      <div className={cn(
        'flex max-w-[82%] items-start gap-3 sm:max-w-[720px]',
        isUser ? 'flex-row-reverse' : ''
      )}
      >
        <div className={cn(
          'mt-1 grid size-8 shrink-0 place-items-center rounded-full',
          isUser ? 'bg-[#0e0f0c] text-white' : 'bg-[#e2f6d5] text-[#163300]'
        )}
        >
          {isUser ? <Users className="size-3.5" /> : <Bot className="size-3.5" />}
        </div>
        <div className={cn(
          'min-w-0 rounded-[22px] px-4 py-3 shadow-sm',
          isUser
            ? 'rounded-br-md bg-[#0e0f0c] text-white'
            : 'rounded-bl-md border border-[rgba(14,15,12,0.10)] bg-white text-[#0e0f0c]'
        )}
        >
          <p className={cn('whitespace-pre-line text-sm font-semibold leading-6', isUser ? 'text-white' : 'text-[#2f312f]')}>
            {message.content}
          </p>
          {message.attachments?.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.attachments.map((attachment) => (
                <MessageAttachmentPill
                  key={attachment.id}
                  attachment={attachment}
                  inverted={isUser}
                />
              ))}
            </div>
          ) : null}
          {message.tags?.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {message.tags.map((tag) => (
                <span
                  key={tag}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[10px] font-black uppercase',
                    isUser ? 'bg-white/10 text-white' : 'bg-[#fbfcf8] text-[#454745]'
                  )}
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function MessageAttachmentPill({
  attachment,
  inverted,
}: {
  attachment: AssistantMessageAttachment
  inverted: boolean
}) {
  const Icon = attachment.kind === 'pdf'
    ? FileText
    : attachment.kind === 'image'
      ? ImageIcon
      : attachment.kind === 'video'
        ? Film
        : attachment.kind === 'url'
          ? Link2
          : Paperclip

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-black',
        inverted ? 'bg-white/10 text-white' : 'bg-[#f4f7f0] text-[#454745]'
      )}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="max-w-[220px] truncate">{attachment.name}</span>
      <span className={cn('uppercase', inverted ? 'text-white/70' : 'text-[#687068]')}>
        {attachment.kind}
      </span>
    </span>
  )
}

function WorkingBriefPanel({
  taskState,
  proposedActions,
  sources,
}: {
  taskState: AssistantTaskState
  proposedActions: AssistantProposedAction[]
  sources: AssistantSourceSummary[]
}) {
  const brief = taskState.workingBrief

  return (
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
            <ClipboardList className="size-4" />
            Working brief
          </div>
          <h3 className="mt-2 text-xl font-black">Assistant memory</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusPill label={taskState.surface} tone="neutral" />
          <StatusPill label={taskState.mode.replaceAll('_', ' ')} tone="neutral" />
          <StatusPill
            label={taskState.readiness.replaceAll('_', ' ')}
            tone={taskState.readiness === 'ready_to_draft' || taskState.readiness === 'drafted' ? 'success' : 'warning'}
          />
        </div>
      </div>

      <div className="mt-4 grid gap-3">
        <BriefValue label="Goal" value={brief.goal} empty="Not decided yet" />
        <BriefValue label="Material" value={brief.materialType} empty={sources.length ? 'Material attached' : 'No material required yet'} />
        {brief.materialSummary ? <BriefValue label="Source summary" value={brief.materialSummary} /> : null}
        <BriefList label="Criteria" items={brief.criteria} empty="No criteria captured yet" />
        <BriefList label="Excluded criteria" items={brief.excludedCriteria} empty="Nothing excluded" />
        <BriefValue label="Judge count" value={brief.judgeCount ? String(brief.judgeCount) : undefined} empty="Not decided yet" />
        <BriefList label="Judge lenses" items={brief.judgeLenses} empty="No judge lenses captured yet" />
        <BriefValue label="Scoring style" value={brief.scoringStyle} empty="Not decided yet" />
        <BriefList label="Open questions" items={brief.unresolvedQuestions} empty="No open questions" tone="warning" />
      </div>

      {proposedActions.length ? (
        <div className="mt-4 border-t border-[rgba(14,15,12,0.10)] pt-4">
          <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Proposed actions</div>
          <div className="mt-2 grid gap-2">
            {proposedActions.map((item) => (
              <div key={item.id} className="rounded-[16px] bg-[#fbfcf8] px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-black">{item.label}</span>
                  <StatusPill label={item.requiresApproval ? 'approval' : item.type} tone={item.requiresApproval ? 'warning' : 'neutral'} />
                </div>
                <p className="mt-1 text-xs font-semibold leading-5 text-[#454745]">{item.summary}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function BriefValue({
  label,
  value,
  empty = '-',
}: {
  label: string
  value?: string | null
  empty?: string
}) {
  return (
    <div className="rounded-[16px] bg-[#fbfcf8] px-4 py-3">
      <div className="text-[10px] font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <p className="mt-1 text-sm font-semibold leading-6 text-[#0e0f0c]">{value || empty}</p>
    </div>
  )
}

function BriefList({
  label,
  items,
  empty,
  tone = 'neutral',
}: {
  label: string
  items: string[]
  empty: string
  tone?: 'neutral' | 'warning'
}) {
  return (
    <div className="rounded-[16px] bg-[#fbfcf8] px-4 py-3">
      <div className="text-[10px] font-black uppercase tracking-wide text-[#454745]">{label}</div>
      {items.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <StatusPill key={item} label={item} tone={tone === 'warning' ? 'warning' : 'neutral'} />
          ))}
        </div>
      ) : (
        <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{empty}</p>
      )}
    </div>
  )
}

function RunStatusPanel({
  toolEvents,
  sources,
}: {
  toolEvents: AssistantToolEvent[]
  sources: AssistantSourceSummary[]
}) {
  return (
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
            <ShieldCheck className="size-4" />
            Run trace
          </div>
          <h3 className="mt-2 text-xl font-black">Context and guardrails</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusPill label={`${sources.length} sources`} tone={sources.length ? 'success' : 'neutral'} />
          <StatusPill label={`${toolEvents.length} tool steps`} tone={toolEvents.length ? 'success' : 'neutral'} />
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          {toolEvents.length ? toolEvents.map((event) => (
            <div key={event.id} className="rounded-[16px] bg-white px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-black">{event.label}</span>
                <StatusPill label={event.status} tone={event.status === 'failed' ? 'danger' : event.status === 'completed' ? 'success' : 'warning'} />
              </div>
              {event.detail ? <p className="mt-1 text-xs font-semibold leading-5 text-[#454745]">{event.detail}</p> : null}
            </div>
          )) : (
            <p className="rounded-[16px] bg-white px-4 py-3 text-sm font-semibold text-[#454745]">No run yet.</p>
          )}
        </div>
        <div className="space-y-2">
          {sources.length ? sources.map((source) => (
            <div key={source.id} className="rounded-[16px] bg-white px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-sm font-black">{source.name}</span>
                <StatusPill label={source.kind} tone="neutral" />
              </div>
              <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-[#454745]">{source.summary}</p>
              {source.risk_tags.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {source.risk_tags.map((tag) => <StatusPill key={tag} label={tag} tone="warning" />)}
                </div>
              ) : null}
            </div>
          )) : (
            <p className="rounded-[16px] bg-white px-4 py-3 text-sm font-semibold text-[#454745]">No material attached.</p>
          )}
        </div>
      </div>
    </section>
  )
}

function ProfileArtifactEditor({
  draft,
  validation,
  onChange,
  onApprove,
  canSave,
  saving,
}: {
  draft: AssistantProfileDraft
  validation: AssistantValidationResult
  onChange: (draft: AssistantProfileDraft) => void
  onApprove: () => void
  canSave: boolean
  saving: boolean
}) {
  const updateMetric = (id: string, updates: Partial<EvaluationMetric>) => {
    onChange({
      ...draft,
      metrics: draft.metrics.map((metric) => {
        if (metric.id !== id) return metric
        const updated = { ...metric, ...updates }
        if (typeof updates.name === 'string') {
          updated.id = slug(updates.name || metric.id, metric.id)
        }
        return updated
      }),
    })
  }

  const addMetric = () => {
    onChange({
      ...draft,
      metrics: [...draft.metrics, blankMetric(draft.metrics.length)],
    })
  }

  const removeMetric = (id: string) => {
    if (draft.metrics.length <= 1) return
    onChange({
      ...draft,
      metrics: draft.metrics
        .filter((metric) => metric.id !== id)
        .map((metric, index) => ({ ...metric, order: index + 1 })),
    })
  }

  const updateJudge = (index: number, updates: Partial<AssistantProfileDraft['judges'][number]>) => {
    onChange({
      ...draft,
      judges: draft.judges.map((judge, judgeIndex) => judgeIndex === index ? { ...judge, ...updates } : judge),
    })
  }

  const removeJudge = (index: number) => {
    onChange({ ...draft, judges: draft.judges.filter((_, judgeIndex) => judgeIndex !== index) })
  }

  const addJudge = () => {
    onChange({ ...draft, judges: [...draft.judges, blankJudge(draft.judges.length)] })
  }

  return (
    <>
      <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
              <FileText className="size-4" />
              Profile draft
            </div>
            <Input
              value={draft.name}
              onChange={(event) => onChange({ ...draft, name: event.target.value })}
              className="mt-2 h-12 max-w-3xl rounded-[16px] text-2xl font-black"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusPill label={`${totalWeight(draft.metrics)}% weight`} tone={Math.abs(totalWeight(draft.metrics) - 100) <= 0.01 ? 'success' : 'warning'} />
            <StatusPill label={`${draft.judges.length} judges`} tone={draft.judges.length >= 3 ? 'success' : 'warning'} />
            <StatusPill label={draft.confidence} tone={draft.confidence === 'high' ? 'success' : 'warning'} />
          </div>
        </div>

        <div className="mt-4 grid gap-3">
          <Input
            value={draft.description}
            onChange={(event) => onChange({ ...draft, description: event.target.value })}
            placeholder="Short profile description"
            className="h-11 font-semibold"
          />
          <Textarea
            value={draft.purpose}
            onChange={(event) => onChange({ ...draft, purpose: event.target.value })}
            placeholder="What should this profile evaluate?"
            className="min-h-[86px] font-semibold"
          />
          <ValidationBox validation={validation} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(14,15,12,0.10)] pt-4">
            <p className="text-sm font-semibold leading-6 text-[#454745]">Approval creates a new profile, rubric version, prompt version, and profile-owned custom judges.</p>
            <Button onClick={onApprove} disabled={!canSave || saving}>
              <Save className="size-4" />
              Save as new profile
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] p-5">
        <SectionHeading icon={<FileText className="size-4" />} title="Instructions" />
        <div className="mt-4 grid gap-3">
          <Input
            value={draft.promptName}
            onChange={(event) => onChange({ ...draft, promptName: event.target.value })}
            placeholder="Instruction set name"
            className="h-11 font-semibold"
          />
          <Input
            value={draft.promptDescription}
            onChange={(event) => onChange({ ...draft, promptDescription: event.target.value })}
            placeholder="Instruction note"
            className="h-11 font-semibold"
          />
          <Textarea
            value={draft.promptTemplate}
            onChange={(event) => onChange({ ...draft, promptTemplate: event.target.value })}
            placeholder="Main evaluator prompt. Must include {{criteria_list}}."
            className="min-h-[190px] font-mono text-sm"
          />
          <Textarea
            value={draft.guidancePrompt}
            onChange={(event) => onChange({ ...draft, guidancePrompt: event.target.value })}
            placeholder="Extra scoring, tone, or evidence guidance"
            className="min-h-[86px] font-semibold"
          />
        </div>
      </section>

      <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] p-5">
        <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <SectionHeading icon={<FileText className="size-4" />} title="Criteria" borderless />
          <Button variant="outline" size="sm" onClick={addMetric}>
            <Plus className="size-4" />
            Add criterion
          </Button>
        </div>
        <div className="mt-4 grid gap-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <Input
              value={draft.rubricName}
              onChange={(event) => onChange({ ...draft, rubricName: event.target.value })}
              placeholder="Rubric name"
              className="h-11 font-semibold"
            />
            <Input
              value={draft.rubricDescription}
              onChange={(event) => onChange({ ...draft, rubricDescription: event.target.value })}
              placeholder="Rubric note"
              className="h-11 font-semibold"
            />
          </div>
          {draft.metrics.map((metric, index) => (
            <article key={metric.id} className="rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="text-sm font-black text-[#454745]">Criterion {index + 1}</div>
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={() => removeMetric(metric.id)}
                  disabled={draft.metrics.length <= 1}
                  aria-label="Remove criterion"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_120px]">
                <Input
                  value={metric.name}
                  onChange={(event) => updateMetric(metric.id, { name: event.target.value })}
                  placeholder="Criterion name"
                  className="h-11 font-black"
                />
                <Input
                  type="number"
                  value={metric.weight}
                  onChange={(event) => updateMetric(metric.id, { weight: Number(event.target.value) || 0 })}
                  placeholder="Weight"
                  className="h-11 font-semibold"
                />
                <Textarea
                  value={metric.description}
                  onChange={(event) => updateMetric(metric.id, { description: event.target.value })}
                  placeholder="What this criterion checks"
                  className="min-h-[80px] font-semibold lg:col-span-2"
                />
                <Textarea
                  value={subcriteriaToText(metric.subcriteria)}
                  onChange={(event) => updateMetric(metric.id, { subcriteria: textToSubcriteria(event.target.value, metric.id) })}
                  placeholder="Signals inside this criterion. One per line."
                  className="min-h-[80px] font-semibold lg:col-span-2"
                />
              </div>
            </article>
          ))}
          <Textarea
            value={draft.rejectionReasons}
            onChange={(event) => onChange({ ...draft, rejectionReasons: event.target.value })}
            placeholder="Rejection reasons, one per line"
            className="min-h-[86px] font-semibold"
          />
        </div>
      </section>

      <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] p-5">
        <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <SectionHeading icon={<Users className="size-4" />} title="Judge group" borderless />
          <Button variant="outline" size="sm" onClick={addJudge}>
            <Plus className="size-4" />
            Add judge
          </Button>
        </div>
        <div className="mt-4 grid gap-3">
          {draft.judges.map((judge, index) => (
            <article key={`${judge.name}-${index}`} className="rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Input
                    value={judge.name}
                    onChange={(event) => updateJudge(index, { name: event.target.value })}
                    className="h-11 font-black"
                  />
                </div>
                <Button variant="outline" size="icon-sm" onClick={() => removeJudge(index)} aria-label="Remove judge">
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <Input value={judge.role_label} onChange={(event) => updateJudge(index, { role_label: event.target.value })} placeholder="Judge lens" className="h-11 font-semibold" />
                <Input value={judge.expertise} onChange={(event) => updateJudge(index, { expertise: event.target.value })} placeholder="Expertise" className="h-11 font-semibold" />
                <Input value={judge.title} onChange={(event) => updateJudge(index, { title: event.target.value })} placeholder="Role/title" className="h-11 font-semibold" />
                <Input value={judge.firm} onChange={(event) => updateJudge(index, { firm: event.target.value })} placeholder="Background" className="h-11 font-semibold" />
                <Input value={judge.industry_focus} onChange={(event) => updateJudge(index, { industry_focus: event.target.value })} placeholder="Focus areas" className="h-11 font-semibold lg:col-span-2" />
                <Textarea value={judge.personality} onChange={(event) => updateJudge(index, { personality: event.target.value })} placeholder="Personality and judging style" className="min-h-[76px] font-semibold lg:col-span-2" />
                <Textarea value={judge.investment_strategy} onChange={(event) => updateJudge(index, { investment_strategy: event.target.value })} placeholder="How this judge evaluates submissions" className="min-h-[76px] font-semibold lg:col-span-2" />
              </div>
            </article>
          ))}
          {draft.judges.length === 0 ? (
            <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] p-6 text-center">
              <p className="text-sm font-semibold text-[#454745]">Add at least 3 judges before saving this profile.</p>
              <Button className="mt-4" onClick={addJudge}>
                <Plus className="size-4" />
                Add judge
              </Button>
            </div>
          ) : null}
        </div>
      </section>
    </>
  )
}

function ExtractionArtifact({ artifact }: { artifact: Extract<AssistantArtifact, { type: 'extraction_draft' }> }) {
  const draft = artifact.extraction
  return (
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] p-5">
      <SectionHeading icon={<Table2 className="size-4" />} title="Extraction draft" />
      <h3 className="mt-4 text-2xl font-black">{draft.name}</h3>
      <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{draft.purpose}</p>
      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <ListPanel title="Fields to extract" items={draft.fields_to_extract} />
        <ListPanel title="Counts to compute" items={draft.counts_to_compute} />
      </div>
      <div className="mt-4 rounded-[18px] bg-[#fbfcf8] p-4">
        <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Output columns</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {draft.output_table_columns.map((column) => <StatusPill key={column} label={column} tone="neutral" />)}
        </div>
      </div>
    </section>
  )
}

function EmptyArtifact({ sources }: { sources: AssistantSourceSummary[] }) {
  if (sources.length > 0) {
    return (
      <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
        <div className="grid size-11 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
          <Paperclip className="size-5" />
        </div>
        <h3 className="mt-4 text-xl font-black">Material checked</h3>
        <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
          This material is available for discussion or profile drafting when you ask.
        </p>
        <div className="mt-4 grid gap-2">
          {sources.map((source) => (
            <div key={source.id} className="rounded-[16px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 truncate text-sm font-black">{source.name}</div>
                <StatusPill label={source.kind} tone="neutral" />
              </div>
              <p className="mt-1 line-clamp-3 text-xs font-semibold leading-5 text-[#454745]">{source.summary}</p>
              {source.text_excerpt ? (
                <p className="mt-2 line-clamp-3 rounded-[12px] bg-white px-3 py-2 text-xs font-semibold leading-5 text-[#454745]">
                  {source.text_excerpt.slice(0, 260)}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <div>
        <div className="grid size-11 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
          <MessageSquareText className="size-5" />
        </div>
        <h3 className="mt-4 text-xl font-black">No draft yet</h3>
        <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
          Ask a question, attach material, discuss an evaluation problem, or request a draft. Draft controls appear only after there is an artifact to review.
        </p>
      </div>
    </section>
  )
}

function ApprovalModal({
  draft,
  validation,
  saving,
  onCancel,
  onSave,
}: {
  draft: AssistantProfileDraft
  validation: AssistantValidationResult
  saving: boolean
  onCancel: () => void
  onSave: () => void
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#0e0f0c]/65 p-3 sm:items-center sm:p-4">
      <div className="w-full max-w-[560px] overflow-hidden rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.35)_0_28px_80px]">
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.10)] p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-widest text-[#454745]">Human approval</div>
              <h2 className="mt-1 text-2xl font-black leading-tight">Create this profile?</h2>
              <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">
                This writes a real custom profile. The assistant cannot save it without this confirmation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="grid size-8 shrink-0 place-items-center rounded-full text-[#454745] transition hover:bg-[#f4f7f0] hover:text-[#0e0f0c] disabled:opacity-40"
            aria-label="Close approval"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="grid gap-3 p-5">
          <div className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
            <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Profile</div>
            <div className="mt-1 text-xl font-black">{draft.name}</div>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{draft.purpose}</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <ApprovalStat label="Criteria" value={String(draft.metrics.length)} />
              <ApprovalStat label="Judges" value={String(draft.judges.length)} />
              <ApprovalStat label="Weight" value={`${totalWeight(draft.metrics)}%`} />
            </div>
          </div>
          <ValidationBox validation={validation} />
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[rgba(14,15,12,0.10)] bg-[#f6f8f3] px-5 py-4">
          <Button variant="outline" onClick={onCancel} disabled={saving}>Back to edit</Button>
          <Button onClick={onSave} disabled={saving || validation.errors.length > 0}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
            Approve and create
          </Button>
        </div>
      </div>
    </div>
  )
}

function ApprovalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] bg-white px-3 py-2">
      <div className="text-[10px] font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <div className="mt-0.5 text-sm font-black text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function ValidationBox({ validation }: { validation: AssistantValidationResult }) {
  const tone = validation.errors.length ? 'danger' : validation.warnings.length ? 'warning' : 'success'
  const items = [...validation.errors, ...validation.warnings]
  return (
    <div className={cn(
      'rounded-[20px] border p-4',
      tone === 'success' ? 'border-[#9fe870] bg-[#eefbe8]' : tone === 'warning' ? 'border-[#f2d48b] bg-[#fff7d8]' : 'border-[#f2b8b5] bg-[#fff0ef]'
    )}
    >
      <div className="flex items-center gap-2 text-sm font-black text-[#0e0f0c]">
        {tone === 'success' ? <CheckCircle2 className="size-5 text-[#163300]" /> : <AlertTriangle className="size-5 text-[#6a4a00]" />}
        {validation.status === 'valid' ? 'Validation passed' : validation.status === 'needs_review' ? 'Review warnings' : 'Validation errors'}
      </div>
      {items.length ? (
        <ul className="mt-2 space-y-1 text-sm font-semibold leading-6 text-[#454745]">
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : (
        <p className="mt-2 text-sm font-semibold text-[#454745]">This draft is ready for approval.</p>
      )}
    </div>
  )
}

function SectionHeading({ icon, title, borderless = false }: { icon: ReactNode; title: string; borderless?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2 text-xl font-black', borderless ? '' : 'border-b border-[rgba(14,15,12,0.10)] pb-4')}>
      <span className="text-[#163300]">{icon}</span>
      {title}
    </div>
  )
}

function ListPanel({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-[18px] bg-[#fbfcf8] p-4">
      <div className="text-sm font-black">{title}</div>
      <div className="mt-3 grid gap-2">
        {items.map((item) => (
          <div key={item} className="flex items-center gap-2 text-sm font-semibold text-[#454745]">
            <CheckCircle2 className="size-4 shrink-0 text-[#163300]" />
            {item}
          </div>
        ))}
      </div>
    </div>
  )
}

function StatusPill({
  label,
  tone,
}: {
  label: string
  tone: 'neutral' | 'success' | 'warning' | 'danger'
}) {
  return (
    <span className={cn(
      'inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[10px] font-black uppercase',
      tone === 'success' ? 'bg-[#e2f6d5] text-[#163300]' : null,
      tone === 'warning' ? 'bg-[#fff3cf] text-[#6a4a00]' : null,
      tone === 'danger' ? 'bg-[#ffe4e1] text-[#7a241f]' : null,
      tone === 'neutral' ? 'bg-white text-[#454745]' : null
    )}
    >
      {label}
    </span>
  )
}
