import { ArrowUp, FileText, Film, Image as ImageIcon, Link2, Paperclip, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { ApprovalCard } from '@/components/assistant/approvals/approval-card'
import { AssistantMessageContent } from '@/components/assistant/assistant-message-content'
import { cn } from '@/lib/utils'
import type { ReactNode, RefObject } from 'react'
import type { ApprovalRequest, Attachment, Message } from '@/lib/assistant/runtime/state'

type AttachedFile = {
  id: string
  file: File
  kind: Attachment['kind']
}

type Props = {
  title: string
  subtitle: string
  messages: Message[]
  input: string
  attachedFiles: AttachedFile[]
  running: boolean
  canSend: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
  fileInputRef: RefObject<HTMLInputElement | null>
  messagesEndRef: RefObject<HTMLDivElement | null>
  onClose: () => void
  onInputChange: (value: string) => void
  onSubmit: () => void
  onAttachFiles: (files: FileList | null) => void
  onRemoveFile: (fileId: string) => void
  onReset: () => void
  onApprove: (request: ApprovalRequest) => void
  onReject: (request: ApprovalRequest) => void
  onRevise: (request: ApprovalRequest) => void
  emptyState: ReactNode
  inputPlaceholder?: string
  attachmentsEnabled?: boolean
}

export function ScoutPanel({
  title,
  subtitle,
  messages,
  input,
  attachedFiles,
  running,
  canSend,
  inputRef,
  fileInputRef,
  messagesEndRef,
  onClose,
  onInputChange,
  onSubmit,
  onAttachFiles,
  onRemoveFile,
  onReset,
  onApprove,
  onReject,
  onRevise,
  emptyState,
  inputPlaceholder = 'Ask Scout to review or change this template',
  attachmentsEnabled = true,
}: Props) {
  return (
    <aside
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-border bg-background"
      aria-label="Scout"
    >
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 className="break-words text-[1.375rem] font-black leading-[1.15] tracking-[-0.03em] text-foreground">{title}</h2>
          {subtitle ? <p className="mt-1 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">{subtitle}</p> : null}
        </div>
        <Button variant="ghost" size="icon" type="button" onClick={onClose} className="-mr-2 -mt-1 shrink-0 text-muted-foreground" aria-label="Close Scout">
          <X className="size-4" />
        </Button>
      </header>

      <section className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <div className="flex min-h-full flex-col gap-5">
            {messages.length === 0 && !running ? emptyState : messages.map((message) => (
              <ChatMessage
                key={message.id}
                message={message}
                onApprove={onApprove}
                onReject={onReject}
                onRevise={onRevise}
              />
            ))}
            {running ? (
              <div role="status" aria-label="Scout is working" className="space-y-2.5">
                <p className="text-xs font-bold text-muted-foreground">Scout is working</p>
                <Skeleton className="h-3.5 w-[82%]" />
                <Skeleton className="h-3.5 w-[58%]" />
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <form
          className="shrink-0 px-5 pb-4 pt-2"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          {attachmentsEnabled ? (
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="application/pdf,image/*,video/*"
              className="hidden"
              onChange={(event) => {
                onAttachFiles(event.target.files)
                event.target.value = ''
              }}
            />
          ) : null}

          <div className="rounded-[var(--radius-panel)] border border-input bg-card p-2 focus-within:border-foreground">
            {attachedFiles.length ? (
              <div className="mb-2 flex flex-wrap gap-2 px-1 pt-1">
                {attachedFiles.map((item) => (
                  <AttachedFileChip key={item.id} item={item} onRemove={onRemoveFile} />
                ))}
              </div>
            ) : null}
            <Textarea
              ref={inputRef}
              aria-label="Message to Scout"
              value={input}
              onChange={(event) => onInputChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  onSubmit()
                }
              }}
              placeholder={inputPlaceholder}
              disabled={running}
              rows={2}
              className="max-h-40 min-h-[3.25rem] w-full resize-none border-0 bg-transparent px-2 py-1.5 text-sm font-semibold leading-6 shadow-none focus-visible:ring-0"
            />
            <div className="flex items-center justify-between gap-2">
              {attachmentsEnabled ? (
                <Button variant="ghost" size="sm" type="button" onClick={() => fileInputRef.current?.click()} disabled={running} className="h-9 gap-1.5 px-2 font-bold text-muted-foreground" aria-label="Attach file">
                  <Paperclip className="size-4" />
                  {attachedFiles.length ? `${attachedFiles.length} attached` : 'Attach'}
                </Button>
              ) : <span />}
              <Button type="submit" size="icon" disabled={!canSend} aria-label="Send message" className="size-9 rounded-full">
                <ArrowUp className="size-4" />
              </Button>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 px-1 text-xs font-semibold text-muted-foreground">
            <span>You see every change before it is applied.</span>
            {messages.length ? (
              <Button variant="link" type="button" onClick={onReset} disabled={running} className="h-auto p-0 text-xs font-bold text-muted-foreground hover:text-foreground">
                New chat
              </Button>
            ) : null}
          </div>
        </form>
      </section>
    </aside>
  )
}

// The person's words sit in a quiet grey bubble on the right. Scout's reply is
// plain text on the page, with any change to accept shown as a card under it.
function ChatMessage({
  message,
  onApprove,
  onReject,
  onRevise,
}: {
  message: Message
  onApprove: (request: ApprovalRequest) => void
  onReject: (request: ApprovalRequest) => void
  onRevise: (request: ApprovalRequest) => void
}) {
  const isUser = message.role === 'user'
  const parts = message.parts?.length ? message.parts : [{ type: 'text' as const, text: message.content }]
  if (isUser) {
    return (
      <article className="flex w-full justify-end">
        <div className="min-w-0 max-w-[88%] rounded-[1.125rem] rounded-br-md bg-muted px-4 py-2.5">
          <p className="whitespace-pre-line break-words text-sm font-semibold leading-6 text-foreground">{message.content}</p>
          {message.attachments?.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {message.attachments.map((attachment) => <MessageAttachmentPill key={attachment.id} attachment={attachment} />)}
            </div>
          ) : null}
        </div>
      </article>
    )
  }
  const blocked = message.tags?.includes('Blocked')
  return (
    <article className="min-w-0 space-y-3">
      <p className="text-xs font-bold text-muted-foreground">Scout</p>
      {parts.map((part, index) => (
        part.type === 'text' ? (
          <div key={`text-${index}`} className={cn(blocked && 'rounded-[var(--radius-control)] bg-danger-surface px-3 py-2')}>
            <AssistantMessageContent text={part.text} />
          </div>
        ) : (
          <ApprovalCard
            key={part.request.id}
            request={part.request}
            onApprove={onApprove}
            onReject={onReject}
            onRevise={onRevise}
          />
        )
      ))}
    </article>
  )
}

function AttachedFileChip({
  item,
  onRemove,
}: {
  item: AttachedFile
  onRemove: (fileId: string) => void
}) {
  const Icon = item.kind === 'image' ? ImageIcon : item.kind === 'video' ? Film : FileText
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted py-1 pl-2.5 pr-1 text-xs font-semibold text-foreground">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="max-w-[220px] break-words">{item.file.name}</span>
      <Button variant="ghost" size="icon" type="button" onClick={() => onRemove(item.id)} className="size-6 shrink-0 rounded-full text-muted-foreground" aria-label={`Remove ${item.file.name}`}>
        <X className="size-3.5" />
      </Button>
    </span>
  )
}

function MessageAttachmentPill({ attachment }: { attachment: Attachment }) {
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
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-muted-foreground">
      <Icon className="size-3.5 shrink-0" />
      <span className="max-w-[220px] break-words">{attachment.name}</span>
    </span>
  )
}
