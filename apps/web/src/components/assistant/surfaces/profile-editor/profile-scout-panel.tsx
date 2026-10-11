'use client'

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

  const sendMessage = async () => {
    if (runningRef.current || !canSend) return
    runningRef.current = true
    const messageText = input.trim()
    const outgoingFiles = attachedFiles
    const attachments = outgoingFiles.map(fileAttachment)
    const userMessage: Message = {
      id: uid(),
      role: 'user',
      content: messageText || `Use attached material: ${attachments.map((item) => item.name).join(', ')}`,
      created_at: new Date().toISOString(),
      attachments,
    }
    setMessages((current) => [...current, userMessage])
    setInput('')
    setAttachedFiles([])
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
          content: 'I could not complete that run. Check the error and try again.',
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

  return (
    <ScoutPanel
      title="Edit this profile"
      subtitle="Ask for feedback or changes to the profile, rubric, evaluator prompt, or judges."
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
      onSubmit={sendMessage}
      onAttachFiles={attachFiles}
      onRemoveFile={(fileId) => setAttachedFiles((current) => current.filter((item) => item.id !== fileId))}
      onReset={resetConversation}
      onApprove={(request) => void decideApproval(request, 'approve')}
      onReject={(request) => void decideApproval(request, 'reject')}
      onRevise={(request) => {
        setInput(`Revise this ${request.toolCall.name.replace('update_', '').replace(/_/g, ' ')}: `)
        requestAnimationFrame(() => inputRef.current?.focus())
      }}
      emptyState={<ProfileScoutEmptyState onSelectPrompt={(prompt) => {
        setInput(prompt)
        requestAnimationFrame(() => inputRef.current?.focus())
      }}
      />}
    />
  )
}

function ProfileScoutEmptyState({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) {
  const actions = [
    ['Review profile', 'What do you think about this profile?'],
    ['Review rubric', 'What do you think about the rubric?'],
    ['Improve rubric', 'Make this rubric better for this profile.'],
    ['Tune judges', 'Create a better judge group for this profile.'],
  ] as const

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col justify-end gap-4 py-8">
      <div>
        <h3 className="text-xl font-semibold leading-tight text-foreground">Ask Scout about this profile</h3>
        <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
          Ask for an opinion, or request a rubric, prompt, or judge change for approval.
        </p>
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {actions.map(([label, prompt]) => (
          <Button variant="ghost" size="sm"
            key={label}
            type="button"
            onClick={() => onSelectPrompt(prompt)}
            className="inline-block h-auto min-w-0 whitespace-normal rounded-[var(--radius-control)] bg-card px-3 py-2 text-left text-xs font-semibold text-foreground shadow-sm transition hover:bg-success-surface focus:outline-none focus:ring-2 focus:ring-ring/15"
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  )
}
