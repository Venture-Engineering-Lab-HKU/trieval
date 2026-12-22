'use client'

import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ScoutPanel } from '@/components/assistant/scout-panel'
import {
  type AttachedProfileFile,
  profileFileKind,
} from '@/components/assistant/surfaces/profile-editor/profile-chat-input'
import {
  applyApprovalStatus,
  pendingApprovalsFromMessages,
} from '@/components/assistant/surfaces/profile-editor/profile-message-list'
import { authFetch } from '@/lib/api-client'
import type {
  ApprovalDecision,
  ApprovalRequest,
  Attachment,
  Message,
  ProfilePatch,
  RunResponse,
  SourceSummary,
  ToolName,
} from '@/lib/assistant/runtime/state'
import { toProfileSurfaceContext } from '@/lib/assistant/surfaces/profile-editor/adapter'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'

type Props = {
  open: boolean
  mode: 'create_profile' | 'edit_profile'
  profileState: ProfileEditorState
  allowedTools?: ToolName[]
  onApplyPatch: (patch: ProfilePatch, sourceTool?: ToolName | null) => void
  onClose: () => void
}

function uid() {
  return crypto.randomUUID()
}

function filesToFormData(formData: FormData, items: AttachedProfileFile[]) {
  for (const item of items) formData.append('files', item.file)
  formData.append('links', JSON.stringify([]))
  formData.append('examples', JSON.stringify([]))
}

function fileAttachment(item: AttachedProfileFile): Attachment {
  return {
    id: item.id,
    name: item.file.name,
    kind: item.kind,
  }
}

function mergeSources(current: SourceSummary[], incoming: SourceSummary[]) {
  const byId = new Map<string, SourceSummary>()
  for (const source of [...current, ...incoming]) byId.set(source.id, source)
  return Array.from(byId.values())
}

export function ProfileScoutPanel({ open, mode, profileState, allowedTools, onApplyPatch, onClose }: Props) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const runningRef = useRef(false)
  const generationRef = useRef(0)
  const mountedRef = useRef(false)
  const requestRef = useRef<AbortController | null>(null)
  const [sessionId, setSessionId] = useState(() => uid())
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [attachedFiles, setAttachedFiles] = useState<AttachedProfileFile[]>([])
  const [sources, setSources] = useState<SourceSummary[]>([])
  const [running, setRunning] = useState(false)
  const canSend = !running && (input.trim().length > 0 || attachedFiles.length > 0)

  useEffect(() => {
    if (!open) return
    messagesEndRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, running, open])

  useEffect(() => {
    const mounted = mountedRef, generation = generationRef, request = requestRef, running = runningRef
    mountedRef.current = open
    return () => {
      mounted.current = false
      generation.current++
      request.current?.abort()
      running.current = false
    }
  }, [open])

  if (!open) return null

  const resetConversation = () => {
    generationRef.current++
    requestRef.current?.abort()
    setSessionId(uid())
    setMessages([])
    setInput('')
    setAttachedFiles([])
    setSources([])
    runningRef.current = false
    setRunning(false)
  }

  const surfaceContext = () => toProfileSurfaceContext({
    mode,
    profile: profileState,
    allowedTools,
    pendingApprovals: pendingApprovalsFromMessages(messages),
  })

  const appendResponse = (response: RunResponse) => {
    setSessionId(response.session_id)
    setMessages((current) => applyApprovalStatus([...current, ...response.messages], response.approval_requests))
    if (response.applied_patch) onApplyPatch(response.applied_patch, response.applied_tool)
    if (response.sources?.length) setSources((current) => mergeSources(current, response.sources))
  }

  const requestAssistant = async (
    inputMessage: string,
    outgoingFiles: AttachedProfileFile[],
    approvalDecision?: ApprovalDecision,
    historyMessages = messages
  ) => {
    const generation = generationRef.current
    const controller = new AbortController()
    requestRef.current = controller
    const formData = new FormData()
    formData.append('session_id', sessionId)
    formData.append('message', inputMessage)
    formData.append('history', JSON.stringify(historyMessages.map(({ role, content }) => ({ role, content }))))
    formData.append('known_sources', JSON.stringify(sources))
    formData.append('surface_context', JSON.stringify(surfaceContext()))
    if (approvalDecision) formData.append('approval_decision', JSON.stringify(approvalDecision))
    filesToFormData(formData, outgoingFiles)

    const res = await authFetch('/api/user/evaluation-profile-assistant', {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    })
    const data = await res.json().catch(() => ({} as Partial<RunResponse> & { error?: unknown }))
    if (!mountedRef.current || generation !== generationRef.current || controller.signal.aborted) return
    if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Assistant failed')
    if (data.session_id !== sessionId || !Array.isArray(data.messages) || !Array.isArray(data.approval_requests) || !Array.isArray(data.tool_events) || !Array.isArray(data.sources)) throw new Error('Invalid assistant response')
    appendResponse(data as RunResponse)
  }

  // A suggestion is sent as it stands, so a first request takes one click.
  const sendMessage = async (suggestion?: string) => {
    if (runningRef.current || (!suggestion && !canSend)) return
    runningRef.current = true
    const messageText = (suggestion ?? input).trim()
    const outgoingFiles = suggestion ? [] : attachedFiles
    const attachments = outgoingFiles.map(fileAttachment)
    const userMessage: Message = {
      id: uid(),
      role: 'user',
      content: messageText || `Use attached material: ${attachments.map((item) => item.name).join(', ')}`,
      created_at: new Date().toISOString(),
      attachments,
    }
    setMessages((current) => [...current, userMessage])
    if (!suggestion) {
      setInput('')
      setAttachedFiles([])
    }
    setRunning(true)
    const generation = generationRef.current

    try {
      await requestAssistant(messageText, outgoingFiles, undefined, [...messages, userMessage])
    } catch (error) {
      if (!mountedRef.current || generation !== generationRef.current) return
      toast.error(error instanceof Error ? error.message : 'Assistant failed')
      setMessages((current) => [
        ...current,
        {
          id: uid(),
          role: 'assistant',
          content: 'Something went wrong and nothing was changed. Please send that again.',
          tags: ['Blocked'],
        },
      ])
    } finally {
      if (mountedRef.current && generation === generationRef.current) { runningRef.current = false; setRunning(false) }
    }
  }

  const decideApproval = async (request: ApprovalRequest, decision: 'approve' | 'reject') => {
    if (runningRef.current || request.status !== 'pending') return
    runningRef.current = true
    setRunning(true)
    const generation = generationRef.current
    try {
      await requestAssistant('', [], { requestId: request.id, request, decision })
    } catch (error) {
      if (mountedRef.current && generation === generationRef.current) toast.error(error instanceof Error ? error.message : 'Assistant failed')
    } finally {
      if (mountedRef.current && generation === generationRef.current) { runningRef.current = false; setRunning(false) }
    }
  }

  const attachFiles = (files: FileList | null) => {
    if (!files?.length) return
    setAttachedFiles((current) => [
      ...current,
      ...Array.from(files).map((file) => ({
        id: uid(),
        file,
        kind: profileFileKind(file),
      })),
    ])
  }

  const readOnly = Boolean(allowedTools && !allowedTools.some((tool) => tool.startsWith('update_') || tool.startsWith('add_')))
  const partCount = profileState.metrics.length, judgeCount = profileState.judges.length

  return (
    <ScoutPanel
      title="Scout"
      subtitle={readOnly ? 'Ask about this template. Copy it to make changes.' : 'Writes scoring parts and judges for this template, or reviews what you have.'}
      messages={messages}
      input={input}
      attachedFiles={attachedFiles}
      running={running}
      canSend={canSend}
      inputRef={inputRef}
      fileInputRef={fileInputRef}
      messagesEndRef={messagesEndRef}
      onClose={onClose}
      onInputChange={setInput}
      onSubmit={() => void sendMessage()}
      onAttachFiles={attachFiles}
      onRemoveFile={(fileId) => setAttachedFiles((current) => current.filter((item) => item.id !== fileId))}
      onReset={resetConversation}
      onApprove={(request) => void decideApproval(request, 'approve')}
      onReject={(request) => void decideApproval(request, 'reject')}
      onRevise={(request) => {
        setInput(request.toolCall.name === 'update_judges' || request.toolCall.name === 'add_judge' ? 'Change the judges: ' : 'Change the scoring parts: ')
        requestAnimationFrame(() => inputRef.current?.focus())
      }}
      inputPlaceholder={readOnly ? 'Ask Scout about this template' : 'Tell Scout what this template judges, or what to change'}
      emptyState={<ProfileScoutEmptyState readOnly={readOnly} partCount={partCount} judgeCount={judgeCount} onSend={(prompt) => void sendMessage(prompt)} />}
    />
  )
}

// What Scout can do next, picked from the state of the template: an empty one
// is offered scoring parts first, then judges.
export function scoutSuggestions(input: { readOnly: boolean; partCount: number; judgeCount: number }): Array<readonly [string, string]> {
  const review = ['Review this template', 'What do you think about this template?'] as const
  if (input.readOnly) return [review, ['Explain the judges', 'Explain what each judge in this template looks for.']]
  return [
    input.partCount === 0 ? ['Write the scoring parts', 'Write the scoring parts for this template.'] as const : ['Improve the scoring parts', 'Improve the scoring parts for this template.'] as const,
    input.judgeCount === 0 ? ['Create 3 judges', 'Create 3 judges for this template.'] as const : ['Add a judge', 'Add one more judge with a lens the others do not cover.'] as const,
    review,
    ['Is it ready to save?', 'Is this template ready to save?'],
  ]
}

function ProfileScoutEmptyState({ readOnly, partCount, judgeCount, onSend }: { readOnly: boolean; partCount: number; judgeCount: number; onSend: (prompt: string) => void }) {
  return (
    <div className="flex min-h-full w-full flex-col justify-end gap-3 pb-1">
      <div>
        <h3 className="text-[1.0625rem] font-extrabold leading-6 text-foreground">What should Scout do?</h3>
        <p className="mt-1 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">
          {readOnly ? 'Pick one, or ask in your own words.' : 'Pick one, or say what this template judges in your own words.'}
        </p>
      </div>
      <ul aria-label="Suggestions" className="grid min-w-0 gap-2">
        {scoutSuggestions({ readOnly, partCount, judgeCount }).map(([label, prompt]) => (
          <li key={label}>
            <Button variant="outline" type="button" onClick={() => onSend(prompt)} className="h-11 w-full justify-between px-4 font-bold">
              {label}
              <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
