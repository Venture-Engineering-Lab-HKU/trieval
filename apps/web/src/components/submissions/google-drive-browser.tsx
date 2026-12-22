'use client'

import { PPTX_FILE_MIME } from '@/lib/workspace/materials'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Cloud, FileText, Folder, Loader2, X } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { cn } from '@/lib/utils'

export type DriveBrowserFile = {
  id: string
  name: string
  kind: 'file'
  mime_type: string
  size_bytes: number
  url: string
}

type DriveBrowserFolder = {
  id: string
  name: string
  kind: 'folder'
  mime_type: string
  size_bytes: number
  url: string
}

type DriveBrowserItem = DriveBrowserFile | DriveBrowserFolder

type BrowsePayload = {
  folder?: DriveBrowserFolder
  items?: DriveBrowserItem[]
  hidden_count?: number
  error?: string
}

type FolderContents = {
  folder: DriveBrowserFolder
  items: DriveBrowserItem[]
  hiddenCount: number
}

async function requestFolder(input: { url?: string; folder_id?: string }): Promise<FolderContents> {
  const response = await authFetch('/api/user/drive-browse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'browse', ...input }),
  })
  const payload = await response.json().catch(() => ({})) as BrowsePayload
  if (!response.ok || !payload.folder || !payload.items) {
    throw new Error(payload.error || 'Could not open this Drive folder.')
  }
  return {
    folder: payload.folder,
    items: payload.items,
    hiddenCount: payload.hidden_count || 0,
  }
}

export function GoogleDriveBrowser({
  initialUrl,
  onClose,
  onConfirm,
}: {
  initialUrl: string
  onClose: () => void
  onConfirm: (files: DriveBrowserFile[]) => void
}) {
  const [rootFolder, setRootFolder] = useState<DriveBrowserFolder | null>(null)
  const [folders, setFolders] = useState<Record<string, FolderContents>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [loadingFolders, setLoadingFolders] = useState<Set<string>>(new Set())
  const [folderErrors, setFolderErrors] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<Record<string, DriveBrowserItem>>({})
  const [initialLoading, setInitialLoading] = useState(true)
  const [initialError, setInitialError] = useState<string | null>(null)
  const [resolving, setResolving] = useState(false)
  const requestsInFlight = useRef(new Set<string>())

  const selectedItems = useMemo(() => Object.values(selected), [selected])

  const ensureFolderLoaded = useCallback(async (folder: DriveBrowserFolder) => {
    if (folders[folder.id] || requestsInFlight.current.has(folder.id)) return
    requestsInFlight.current.add(folder.id)
    setLoadingFolders((current) => new Set(current).add(folder.id))
    setFolderErrors((current) => {
      const next = { ...current }
      delete next[folder.id]
      return next
    })

    try {
      const contents = await requestFolder({ folder_id: folder.id })
      setFolders((current) => ({ ...current, [folder.id]: contents }))
    } catch (loadError) {
      setFolderErrors((current) => ({
        ...current,
        [folder.id]: loadError instanceof Error ? loadError.message : 'Could not open this folder.',
      }))
    } finally {
      requestsInFlight.current.delete(folder.id)
      setLoadingFolders((current) => {
        const next = new Set(current)
        next.delete(folder.id)
        return next
      })
    }
  }, [folders])

  useEffect(() => {
    let cancelled = false
    setInitialLoading(true)
    setInitialError(null)
    requestFolder({ url: initialUrl })
      .then((contents) => {
        if (cancelled) return
        setRootFolder(contents.folder)
        setFolders({ [contents.folder.id]: contents })
        setExpanded(new Set([contents.folder.id]))
      })
      .catch((loadError) => {
        if (!cancelled) {
          setInitialError(loadError instanceof Error ? loadError.message : 'Could not open this Drive folder.')
        }
      })
      .finally(() => {
        if (!cancelled) setInitialLoading(false)
      })
    return () => { cancelled = true }
  }, [initialUrl])

  const toggleSelected = (item: DriveBrowserItem) => {
    setSelected((current) => {
      const next = { ...current }
      if (next[item.id]) delete next[item.id]
      else next[item.id] = item
      return next
    })
  }

  const toggleFolder = (folder: DriveBrowserFolder) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(folder.id)) next.delete(folder.id)
      else next.add(folder.id)
      return next
    })
    if (!expanded.has(folder.id)) void ensureFolderLoaded(folder)
  }

  const retryFolder = (folder: DriveBrowserFolder) => {
    setFolderErrors((current) => {
      const next = { ...current }
      delete next[folder.id]
      return next
    })
    void ensureFolderLoaded(folder)
  }

  const confirmSelection = async () => {
    if (selectedItems.length === 0) return
    setResolving(true)
    setInitialError(null)
    try {
      const response = await authFetch('/api/user/drive-browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve',
          selections: selectedItems.map(({ id, kind, name, mime_type, size_bytes }) => ({
            id,
            kind,
            name,
            mime_type,
            size_bytes,
          })),
        }),
      })
      const payload = await response.json().catch(() => ({})) as { files?: DriveBrowserFile[]; error?: string }
      if (!response.ok || !payload.files) {
        throw new Error(payload.error || 'Could not resolve the selected Drive files.')
      }
      if (payload.files.length === 0) {
        throw new Error('The selected folders do not contain any PDF or PowerPoint decks.')
      }
      onConfirm(payload.files)
    } catch (resolveError) {
      setInitialError(resolveError instanceof Error ? resolveError.message : 'Could not resolve the selected Drive files.')
      setResolving(false)
    }
  }

  const renderFolder = (folder: DriveBrowserFolder, depth: number): React.ReactNode => {
    const isExpanded = expanded.has(folder.id)
    const isLoading = loadingFolders.has(folder.id)
    const contents = folders[folder.id]
    const error = folderErrors[folder.id]
    const isSelected = Boolean(selected[folder.id])

    return (
      <div key={folder.id}>
        <div
          className={cn(
            'group flex min-h-12 items-center gap-2 rounded-[var(--radius-control)] border px-2 py-1.5 transition',
            isSelected ? 'border-primary bg-success-surface' : 'border-transparent hover:border-border hover:bg-muted/40'
          )}
          style={{ marginLeft: `${Math.min(depth * 18, 72)}px` }}
        >
          <Button variant="ghost" size="sm"
            type="button"
            onClick={() => toggleFolder(folder)}
            onPointerEnter={() => void ensureFolderLoaded(folder)}
            onFocus={() => void ensureFolderLoaded(folder)}
            className="inline-block h-auto min-w-0 whitespace-normal grid min-w-0 size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-card"
            aria-label={isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
            aria-expanded={isExpanded}
          >
            {isLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ChevronRight className={cn('size-4 transition-transform', isExpanded && 'rotate-90')} />
            )}
          </Button>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => toggleSelected(folder)}
            className="size-4 shrink-0 accent-primary"
            aria-label={`Select all decks in ${folder.name}`}
          />
          <Folder className="size-4 shrink-0 text-primary" />
          <Button variant="ghost" size="sm"
            type="button"
            onClick={() => toggleFolder(folder)}
            onPointerEnter={() => void ensureFolderLoaded(folder)}
            className="inline-block h-auto min-w-0 whitespace-normal min-w-0 flex-1 py-1 text-left"
          >
            <p className="break-words text-sm font-semibold text-foreground">{folder.name}</p>
            <p className="text-xs font-semibold text-muted-foreground">Select the checkbox for every nested deck</p>
          </Button>
        </div>

        {isExpanded ? (
          <div>
            {error ? (
              <div className="my-1 rounded-[var(--radius-control)] border border-border bg-danger-surface px-3 py-2 text-xs font-semibold text-destructive" style={{ marginLeft: `${Math.min((depth + 1) * 18, 90)}px` }}>
                {error}{' '}
                <Button variant="ghost" size="sm" type="button" onClick={() => retryFolder(folder)} className="inline-block h-auto min-w-0 whitespace-normal font-semibold underline">Retry</Button>
              </div>
            ) : null}
            {!contents && isLoading ? (
              <div className="flex items-center gap-2 px-3 py-3 text-xs font-semibold text-muted-foreground" style={{ marginLeft: `${Math.min((depth + 1) * 18, 90)}px` }}>
                <Loader2 className="size-3.5 animate-spin" /> Loading contents…
              </div>
            ) : null}
            {contents?.items.map((item) => item.kind === 'folder'
              ? renderFolder(item, depth + 1)
              : renderFile(item, depth + 1))}
            {contents && contents.items.length === 0 ? (
              <p className="px-3 py-2 text-xs font-semibold text-muted-foreground" style={{ marginLeft: `${Math.min((depth + 1) * 18, 90)}px` }}>No PDF or PowerPoint decks in this folder.</p>
            ) : null}
            {contents && contents.hiddenCount > 0 ? (
              <p className="px-3 py-1 text-[11px] font-semibold text-muted-foreground/70" style={{ marginLeft: `${Math.min((depth + 1) * 18, 90)}px` }}>
                {contents.hiddenCount} unsupported {contents.hiddenCount === 1 ? 'item hidden' : 'items hidden'}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    )
  }

  const renderFile = (file: DriveBrowserFile, depth: number): React.ReactNode => {
    const isSelected = Boolean(selected[file.id])
    return (
      <label
        key={file.id}
        className={cn(
          'flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border px-3 py-1.5 transition',
          isSelected ? 'border-primary bg-success-surface' : 'border-transparent hover:border-border hover:bg-muted/40'
        )}
        style={{ marginLeft: `${Math.min(depth * 18 + 36, 108)}px` }}
      >
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => toggleSelected(file)}
          className="size-4 shrink-0 accent-primary"
        />
        <FileText className="size-4 shrink-0 text-success" />
        <span className="min-w-0 flex-1 break-words text-sm font-bold text-foreground">{file.name}</span>
        <span className="hidden shrink-0 text-[11px] font-semibold text-muted-foreground sm:inline">
          {file.mime_type === 'application/pdf' || file.mime_type === PPTX_FILE_MIME
            ? `${file.size_bytes ? `${(file.size_bytes / 1024 / 1024).toFixed(1)} MB · ` : ''}${file.mime_type === PPTX_FILE_MIME ? 'PowerPoint' : 'PDF'}`
            : 'Export as PDF'}
        </span>
      </label>
    )
  }

  return (
    <Dialog label="Choose Google Drive PDFs" onClose={onClose} size="large" className="overflow-hidden p-0">
      <div className="flex h-[min(760px,88dvh)] w-full min-w-0 flex-col overflow-hidden bg-card">
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <div className="flex items-center gap-2">
              <Cloud className="size-5 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">Choose PDFs from Google Drive</h2>
            </div>
            <p className="mt-1 text-xs font-semibold text-muted-foreground sm:text-sm">
              Expand folders in place, then select any combination of folders and PDFs.
            </p>
          </div>
          <Button variant="ghost" size="sm" type="button" onClick={onClose} className="inline-block h-auto min-w-0 whitespace-normal grid min-w-0 size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted" aria-label="Close Drive browser">
            <X className="size-5" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {initialError ? (
            <div className="mb-3 rounded-[var(--radius-control)] border border-border bg-danger-surface p-4 text-sm font-semibold leading-6 text-destructive">{initialError}</div>
          ) : null}

          {initialLoading ? (
            <div className="grid min-w-0 h-full min-h-48 place-items-center">
              <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Opening shared folder…</div>
            </div>
          ) : rootFolder ? (
            <div className="space-y-1">{renderFolder(rootFolder, 0)}</div>
          ) : null}
        </div>

        <div className="border-t border-border bg-card px-4 py-3 sm:flex sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <p className="mb-2 text-xs font-semibold text-muted-foreground sm:mb-0">
            {selectedItems.length === 0
              ? 'Nothing selected yet'
              : `${selectedItems.length} ${selectedItems.length === 1 ? 'item' : 'items'} selected${selectedItems.some((item) => item.kind === 'folder') ? ' · folders include all nested PDFs' : ''}`}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" type="button" onClick={onClose} className="inline-block h-auto min-w-0 whitespace-normal h-11 flex-1 rounded-full border border-border px-5 text-sm font-semibold text-muted-foreground sm:flex-none">Cancel</Button>
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => void confirmSelection()}
              disabled={selectedItems.length === 0 || resolving}
              className="inline-block h-auto min-w-0 whitespace-normal flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
            >
              {resolving ? <Loader2 className="size-4 animate-spin" /> : null}
              {resolving ? 'Collecting PDFs…' : 'Add selected PDFs'}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
