'use client'

import type { ReactNode } from 'react'
import { Dialog } from '@/components/ui/dialog'

// Presentation modality only. Each surface retains its own conversation,
// approval, attachment and request owner. Provider work is not cancelled here.
export function ScoutDrawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return <Dialog variant="drawer" label={label} onClose={onClose} className="min-w-0 overflow-hidden">
    <div className="h-full min-h-0 min-w-0">{children}</div>
  </Dialog>
}
