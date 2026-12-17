'use client'

import { useEffect, useState } from 'react'
import { materialAccessConfig, materialStorageObject } from '@/lib/workspace/material-storage'

type MaterialLinkOptions = {
  /** Ask Storage to send the file as a download with this name. */
  download?: string
  /** Keep the link fresh while the page stays open. Turn off for embeds,
   * which load once and would reload on every new link. Default true. */
  refresh?: boolean
}

/**
 * Sign a saved material link in the browser, under the viewer's own Storage
 * permissions (migration 52 RLS). Non-Storage links come back unchanged.
 * Resolves to null when the viewer may not read the file or it was deleted.
 */
export async function signMaterialUrl(fileUrl: string | null | undefined, options: Pick<MaterialLinkOptions, 'download'> = {}): Promise<string | null> {
  if (!fileUrl) return null
  const object = materialStorageObject(fileUrl)
  if (!object) return fileUrl
  // Loaded on first use so presentation components stay free of the SDK until
  // someone actually opens a private file.
  const { supabase } = await import('@/lib/supabase')
  const { data, error } = await supabase.storage
    .from(object.bucket)
    .createSignedUrl(object.path, materialAccessConfig.viewLinkSeconds, options.download ? { download: options.download } : undefined)
  return error || !data?.signedUrl ? null : data.signedUrl
}

/**
 * The link to open or embed for saved material. Private deck files get a
 * short-lived signed link that is renewed a minute before it expires; it is
 * null while signing and when the viewer cannot read the file.
 */
export function useMaterialUrl(fileUrl: string | null | undefined, options: MaterialLinkOptions = {}): string | null {
  const object = materialStorageObject(fileUrl)
  const { download, refresh = true } = options
  const key = object ? `${object.bucket}\n${object.path}\n${download ?? ''}` : null
  const [signed, setSigned] = useState<{ key: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!key || !fileUrl) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const sign = async () => {
      const url = await signMaterialUrl(fileUrl, { download }).catch(() => null)
      if (cancelled) return
      setSigned({ key, url })
      if (url && refresh) {
        timer = setTimeout(sign, Math.max(30, materialAccessConfig.viewLinkSeconds - 60) * 1000)
      }
    }
    void sign()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
    // `key` captures the object and download name; `fileUrl` only differs in
    // query/host spelling for the same object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refresh])

  if (!fileUrl) return null
  if (!key) return fileUrl
  return signed?.key === key ? signed.url : null
}
