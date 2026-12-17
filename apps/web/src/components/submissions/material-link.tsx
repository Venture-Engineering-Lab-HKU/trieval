'use client'

import { forwardRef, type AnchorHTMLAttributes, type MouseEvent } from 'react'
import { signMaterialUrl } from '@/hooks/use-material-url'
import { isPrivateMaterialUrl } from '@/lib/workspace/material-storage'

type MaterialLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'download'> & {
  /** The saved `file_url`. Private deck files are signed when clicked. */
  fileUrl: string
  /** Download under this name instead of opening the file. */
  downloadName?: string
}

/**
 * A link to saved material. Private deck files have no lasting URL, so the
 * link signs a fresh short-lived URL at click time; a page left open for hours
 * never hands out an expired link. Other links behave like a normal anchor.
 */
export const MaterialLink = forwardRef<HTMLAnchorElement, MaterialLinkProps>(function MaterialLink(
  { fileUrl, downloadName, onClick, target, rel, ...props },
  ref,
) {
  const isPrivate = isPrivateMaterialUrl(fileUrl)

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (event.defaultPrevented || !isPrivate) return
    event.preventDefault()
    // Open the tab inside the click so pop-up blockers allow it, then point it
    // at the signed link once Storage returns one.
    const opened = target === '_blank' && !downloadName ? window.open('', '_blank') : null
    if (opened) opened.opener = null
    void signMaterialUrl(fileUrl, { download: downloadName }).then((url) => {
      if (!url) {
        opened?.close()
        return
      }
      if (opened) opened.location.href = url
      else window.location.assign(url)
    })
  }

  return (
    <a
      ref={ref}
      href={isPrivate ? '#' : fileUrl}
      target={isPrivate ? undefined : target}
      rel={rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)}
      download={isPrivate ? undefined : downloadName}
      onClick={handleClick}
      {...props}
    />
  )
})
