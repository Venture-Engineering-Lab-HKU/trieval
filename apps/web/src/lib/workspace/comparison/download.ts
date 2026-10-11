import type { ExportType } from './contracts'

type DownloadTarget = { urls: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>; anchor: () => Pick<HTMLAnchorElement, 'href' | 'download' | 'click'> }
export function downloadComparisonCsv(blob: Blob, groupName: string | undefined, type: ExportType, target: DownloadTarget = { urls: window.URL, anchor: () => document.createElement('a') }) {
  const url = target.urls.createObjectURL(blob)
  const anchor = target.anchor()
  anchor.href = url
  anchor.download = `${groupName || 'review-group'}-${type}.csv`
  anchor.click()
  target.urls.revokeObjectURL(url)
}
