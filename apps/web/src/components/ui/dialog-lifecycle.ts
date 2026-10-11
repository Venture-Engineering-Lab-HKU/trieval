// Native showModal provides top-layer modality, background inertness and focus
// containment. This helper owns balanced scroll locks and effect cleanup only.
const bodyLocks = new WeakMap<HTMLElement, { count: number; overflow: string }>()

export function mountDialog(dialog: HTMLDialogElement, initialFocus?: HTMLElement | null) {
  const document = dialog.ownerDocument
  const body = document.body
  const previousFocus = document.activeElement
  const lock = bodyLocks.get(body) || { count: 0, overflow: body.style.overflow }
  lock.count += 1
  bodyLocks.set(body, lock)
  body.style.overflow = 'hidden'
  let released = false
  const release = () => {
    if (released) return
    released = true
    lock.count -= 1
    if (lock.count === 0) {
      body.style.overflow = lock.overflow
      bodyLocks.delete(body)
    }
  }
  try {
    dialog.showModal()
    initialFocus?.focus()
  } catch (error) {
    release()
    throw error
  }
  return () => {
    if (released) return
    try {
      if (dialog.open) dialog.close()
    } finally {
      release()
      const previousElement = previousFocus as HTMLElement | null
      if (previousElement?.isConnected && typeof previousElement.focus === 'function') previousElement.focus()
    }
  }
}
