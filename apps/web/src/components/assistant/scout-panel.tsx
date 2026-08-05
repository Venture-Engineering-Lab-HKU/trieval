import { FileText, Film, Image as ImageIcon, Link2, Loader2, Paperclip, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ApprovalCard } from '@/components/assistant/approvals/approval-card'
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
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] animate-in slide-in-from-right-8 duration-300"
      aria-label="Trieval Scout"
    >
      <header className="shrink-0 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[#454745]">
              Trieval Scout
            </div>
            <h2 className="mt-1 truncate text-2xl font-black leading-none text-[#0e0f0c]">{title}</h2>
            <p className="mt-1 max-w-[36rem] text-xs font-semibold leading-5 text-[#454745]">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-white text-[#454745] shadow-[rgba(14,15,12,0.12)_0_0_0_1px] transition hover:bg-[#eef3e9] hover:text-[#0e0f0c]"
            aria-label="Close assistant"
          >
            <X className="size-4" />
          </button>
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
              <div className="mr-auto flex items-center gap-2 rounded-[8px] border border-[rgba(14,15,12,0.10)] bg-white px-4 py-3 text-sm font-black text-[#454745] shadow-sm">
                <Loader2 className="size-4 animate-spin" />
                Scout is working
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <form
          className="shrink-0 border-t border-[rgba(14,15,12,0.08)] bg-white/70 p-3 backdrop-blur"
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

          <div className="mx-auto max-w-4xl rounded-[8px] bg-white p-2 shadow-[rgba(14,15,12,0.12)_0_0_0_1px,rgba(14,15,12,0.06)_0_12px_32px]">
            {attachedFiles.length ? (
              <div className="mb-2 flex flex-wrap gap-2 px-1">
                {attachedFiles.map((item) => (
                  <AttachedFileChip key={item.id} item={item} onRemove={onRemoveFile} />
                ))}
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              {attachmentsEnabled ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={running}
                  className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-[8px] transition',
                    attachedFiles.length
                      ? 'bg-[#e2f6d5] text-[#163300]'
                      : 'bg-[#f4f7f0] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#163300]'
                  )}
                  aria-label="Attach file"
                >
                  <Paperclip className="size-4" />
                </button>
              ) : null}
              <Textarea
                ref={inputRef}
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
              <Button type="submit" size="icon" disabled={!canSend} aria-label="Send message" className="rounded-[8px]">
                {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-semibold text-[#454745]">
              <span>{attachedFiles.length ? `${attachedFiles.length} file${attachedFiles.length === 1 ? '' : 's'} attached` : 'Enter to send · Shift+Enter for a new line'}</span>
              <button
                type="button"
                onClick={onReset}
                disabled={running}
                className="rounded-[8px] px-3 py-1 font-black text-[#454745] transition hover:bg-[#f4f7f0] hover:text-[#0e0f0c] disabled:opacity-40"
              >
                Reset
              </button>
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
          'min-w-0 rounded-[8px] px-4 py-3',
          isUser
            ? 'rounded-br-md bg-[#0e0f0c] text-white'
            : 'rounded-bl-md bg-white text-[#0e0f0c] shadow-[rgba(14,15,12,0.10)_0_0_0_1px]'
        )}
        >
          <div className="space-y-3">
            {parts.map((part, index) => (
              part.type === 'text' ? (
                <p key={`text-${index}`} className={cn('whitespace-pre-line text-sm font-semibold leading-6', isUser ? 'text-white' : 'text-[#2f312f]')}>
                  {part.text}
                </p>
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
                    'rounded-[8px] px-2.5 py-1 text-[10px] font-black uppercase',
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

function AttachedFileChip({
  item,
  onRemove,
}: {
  item: AttachedFile
  onRemove: (fileId: string) => void
}) {
  const Icon = item.kind === 'image' ? ImageIcon : item.kind === 'video' ? Film : FileText
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-[8px] bg-[#f4f7f0] px-2.5 py-1.5 text-xs font-black text-[#454745]">
      <Icon className="size-3.5 shrink-0" />
      <span className="max-w-[220px] truncate">{item.file.name}</span>
      <button
        type="button"
        onClick={() => onRemove(item.id)}
        className="grid size-5 shrink-0 place-items-center rounded-[6px] text-[#777b75] transition hover:bg-white hover:text-[#0e0f0c]"
        aria-label={`Remove ${item.file.name}`}
      >
        <X className="size-3.5" />
      </button>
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
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-black', inverted ? 'bg-white/10 text-white' : 'bg-[#f4f7f0] text-[#454745]')}>
      <Icon className="size-3.5 shrink-0" />
      <span className="max-w-[220px] truncate">{attachment.name}</span>
      <span className={cn('uppercase', inverted ? 'text-white/70' : 'text-[#687068]')}>{attachment.kind}</span>
    </span>
  )
}
