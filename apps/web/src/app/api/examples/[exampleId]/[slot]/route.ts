import { findExampleGroup, type ExampleSlot } from '@/lib/examples/catalog'

function isExampleSlot(value: string): value is ExampleSlot {
  return value === 'a5' || value === 'a8'
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ exampleId: string; slot: string }> },
) {
  const { exampleId, slot } = await params
  if (!isExampleSlot(slot)) {
    return Response.json({ error: 'Example version must be a5 or a8.' }, { status: 400 })
  }

  const group = findExampleGroup(exampleId)
  if (!group) return Response.json({ error: 'Example not found.' }, { status: 404 })

  const rawVariant = new URL(request.url).searchParams.get('variant') || '0'
  const variant = Number.parseInt(rawVariant, 10)
  if (!Number.isInteger(variant) || variant < 0) {
    return Response.json({ error: 'Example variant is invalid.' }, { status: 400 })
  }

  const source = group.sources[slot][variant]
  if (!source) return Response.json({ error: 'This example version is not available.' }, { status: 404 })

  const downloadUrl = new URL('https://drive.usercontent.google.com/download')
  downloadUrl.searchParams.set('id', source.fileId)
  downloadUrl.searchParams.set('export', 'download')
  downloadUrl.searchParams.set('confirm', 't')

  let upstream: Response
  try {
    upstream = await fetch(downloadUrl, {
      cache: 'force-cache',
      headers: { Accept: 'application/pdf' },
    })
  } catch {
    return Response.json({ error: 'The example could not be fetched from Google Drive.' }, { status: 502 })
  }

  if (!upstream.ok) {
    return Response.json({ error: `Google Drive returned HTTP ${upstream.status}.` }, { status: 502 })
  }

  const upstreamType = upstream.headers.get('content-type') || ''
  if (upstreamType.includes('text/html')) {
    return Response.json({ error: 'Google Drive returned a non-PDF response. Check file sharing and download permissions.' }, { status: 502 })
  }

  const headers = new Headers({
    'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    'Content-Disposition': `inline; filename="${source.filename.replace(/"/g, '')}"`,
    'Content-Type': 'application/pdf',
  })
  const contentLength = upstream.headers.get('content-length')
  if (contentLength) headers.set('Content-Length', contentLength)

  return new Response(upstream.body, { headers })
}
