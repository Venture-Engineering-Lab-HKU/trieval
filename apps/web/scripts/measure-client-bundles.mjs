import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export function routeClientFiles(manifest, route) {
  if (!manifest?.pages || !Array.isArray(manifest.pages[route])) throw new Error('Compiled route entry is unavailable')
  const segments = route.split('/').filter(Boolean)
  const layouts = segments.map((_, index) => '/' + segments.slice(0, index).join('/') + (index ? '/layout' : 'layout'))
  return [...new Set([...manifest.pages[route], ...layouts.flatMap(layout => manifest.pages[layout] ?? [])])].filter(file => file.endsWith('.js')).sort()
}

export function measureClientBundles(manifest, readAsset) {
  return Object.keys(manifest.pages).filter(route => route.endsWith('/page')).sort().map(route => {
    const files = routeClientFiles(manifest, route)
    const sizes = files.map(file => {
      const bytes = readAsset(file)
      return { rawBytes: bytes.length, gzipBytes: gzipSync(bytes).length }
    })
    return { route, files: files.length, rawBytes: sizes.reduce((total, item) => total + item.rawBytes, 0), gzipBytes: sizes.reduce((total, item) => total + item.gzipBytes, 0) }
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const webRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
  const manifest = JSON.parse(readFileSync(path.join(webRoot, '.next/app-build-manifest.json'), 'utf8'))
  console.log('Compiled route JS asset sizes, including ancestor layouts, deduplicated per route. Gzip is calculated per asset; CSS, async chunks, prefetch and network timing are excluded. This is not full-build or release acceptance.')
  for (const row of measureClientBundles(manifest, file => readFileSync(path.join(webRoot, '.next', file)))) {
    console.log(JSON.stringify({ route: row.route, files: row.files, rawKiB: +(row.rawBytes / 1024).toFixed(1), gzipKiB: +(row.gzipBytes / 1024).toFixed(1) }))
  }
}
