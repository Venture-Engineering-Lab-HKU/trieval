import { FileText, Film, Image as ImageIcon, Link2, Loader2, Paperclip, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  inputPlaceholder = 'Ask Scout to review or edit this profile.',
  attachmentsEnabled = true,
}: Props) {
  return (
    <aside
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-border bg-muted/40 animate-in slide-in-from-right-8 duration-300"
      aria-label="Trieval Scout"
    >
      <header className="shrink-0 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Trieval Scout
            </div>
            <h2 className="mt-1 break-words text-2xl font-semibold leading-none text-foreground">{title}</h2>
            <p className="mt-1 max-w-[36rem] text-xs font-semibold leading-5 text-muted-foreground">{subtitle}</p>
          </div>
          <Button variant="ghost" size="sm"
            type="button"
            onClick={onClose}
            className="inline-block h-auto min-w-0 whitespace-normal grid min-w-0 size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-card text-muted-foreground shadow-sm transition hover:bg-secondary hover:text-foreground"
            aria-label="Close assistant"
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <section className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="flex min-h-full flex-col gap-3">
            {messages.length === 0 && !running ? emptyState : messages.map((message) => (
              <ChatBubble
                key={message.id}
                message={message}
                onApprove={onApprove}
                onReject={onReject}
                onRevise={onRevise}
              />
            ))}
            {running ? (
              <div role="status" className="mr-auto flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-4 py-3 text-sm font-semibold text-muted-foreground shadow-sm">
                <Loader2 className="size-4 animate-spin" />
                Scout is working
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <form
          className="shrink-0 border-t border-border bg-card/70 p-3 backdrop-blur"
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

          <div className="mx-auto max-w-4xl rounded-[var(--radius-control)] bg-card p-2 shadow-sm">
            {attachedFiles.length ? (
              <div className="mb-2 flex flex-wrap gap-2 px-1">
                {attachedFiles.map((item) => (
                  <AttachedFileChip key={item.id} item={item} onRemove={onRemoveFile} />
                ))}
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              {attachmentsEnabled ? (
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={running}
                  className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                    'grid min-w-0 size-10 shrink-0 place-items-center rounded-[var(--radius-control)] transition',
                    attachedFiles.length
                      ? 'bg-success-surface text-success'
                      : 'bg-muted text-muted-foreground hover:bg-success-surface hover:text-success'
                  )].join(" ")}
                  aria-label="Attach file"
                >
                  <Paperclip className="size-4" />
                </Button>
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
                className="max-h-32 min-h-11 flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm font-semibold shadow-none focus-visible:ring-0"
              />
              <Button type="submit" size="icon" disabled={!canSend} aria-label="Send message" className="rounded-[var(--radius-control)]">
                {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-semibold text-muted-foreground">
              <span>{attachedFiles.length ? `${attachedFiles.length} file${attachedFiles.length === 1 ? '' : 's'} attached` : 'Enter to send · Shift+Enter for a new line'}</span>
              <Button variant="ghost" size="sm"
                type="button"
                onClick={onReset}
                disabled={running}
                className="inline-block h-auto min-w-0 whitespace-normal rounded-[var(--radius-control)] px-3 py-1 font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                Reset
              </Button>
            </div>
          </div>
        </form>
      </section>
    </aside>
  )
}

function ChatBubble({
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
  return (
    <article className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}>
      <div className={cn('flex max-w-[86%] items-start sm:max-w-[720px]', isUser ? 'justify-end' : 'justify-start')}>
        <div className={cn(
          'min-w-0 rounded-[var(--radius-control)] px-4 py-3',
          isUser
            ? 'rounded-br-md bg-primary text-primary-foreground'
            : 'rounded-bl-md bg-card text-foreground shadow-sm'
        )}
        >
          <div className="space-y-3">
            {parts.map((part, index) => (
              part.type === 'text' ? isUser ? (
                <p key={`text-${index}`} className={cn('whitespace-pre-line text-sm font-semibold leading-6', isUser ? 'text-primary-foreground' : 'text-foreground')}>
                  {part.text}
                </p>
              ) : (
                <AssistantMessageContent key={`text-${index}`} text={part.text} />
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
          </div>
          {message.attachments?.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.attachments.map((attachment) => (
                <MessageAttachmentPill key={attachment.id} attachment={attachment} inverted={isUser} />
              ))}
            </div>
          ) : null}
          {message.tags?.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {message.tags.map((tag) => (
                <span
                  key={tag}
                  className={cn(
                    'rounded-[var(--radius-control)] px-2.5 py-1 text-[10px] font-semibold uppercase',
                    isUser ? 'bg-card/10 text-primary-foreground' : 'bg-muted/40 text-muted-foreground'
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

function AttachedFileChip({
  item,
  onRemove,
}: {
  item: AttachedFile
  onRemove: (fileId: string) => void
}) {
  const Icon = item.kind === 'image' ? ImageIcon : item.kind === 'video' ? Film : FileText
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-[var(--radius-control)] bg-muted px-2.5 py-1.5 text-xs font-semibold text-muted-foreground">
      <Icon className="size-3.5 shrink-0" />
      <span className="max-w-[220px] break-words">{item.file.name}</span>
      <Button variant="ghost" size="sm"
        type="button"
        onClick={() => onRemove(item.id)}
        className="inline-block h-auto min-w-0 whitespace-normal grid min-w-0 size-5 shrink-0 place-items-center rounded-[6px] text-muted-foreground transition hover:bg-card hover:text-foreground"
        aria-label={`Remove ${item.file.name}`}
      >
        <X className="size-3.5" />
      </Button>
    </span>
  )
}

function MessageAttachmentPill({
  attachment,
  inverted,
}: {
  attachment: Attachment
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
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-semibold', inverted ? 'bg-card/10 text-primary-foreground' : 'bg-muted text-muted-foreground')}>
      <Icon className="size-3.5 shrink-0" />
      <span className="max-w-[220px] break-words">{attachment.name}</span>
      <span className={cn('uppercase', inverted ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{attachment.kind}</span>
    </span>
  )
}
