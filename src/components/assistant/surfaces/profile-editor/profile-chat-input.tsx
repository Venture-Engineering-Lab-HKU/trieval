import type { Attachment } from '@/lib/assistant/runtime/state'

export type AttachedProfileFile = {
  id: string
  file: File
  kind: Attachment['kind']
}

export function profileFileKind(file: File): Attachment['kind'] {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return 'pdf'
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  return 'pdf'
}
