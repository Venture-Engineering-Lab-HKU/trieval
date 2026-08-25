#!/usr/bin/env node

import fsp from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const [input, pageValue, output] = process.argv.slice(2)
if (!input || !pageValue || !output) {
  throw new Error('Usage: node render-review-page.mjs <pdf> <page> <png>')
}

const page = Number.parseInt(pageValue, 10)
if (!Number.isInteger(page) || page < 1) throw new Error('Page must be a positive integer')
const { PDFParse } = await import(pathToFileURL(path.join(ROOT, 'apps/web/node_modules/pdf-parse/dist/pdf-parse/esm/index.js')).href)
const parser = new PDFParse({ data: await fsp.readFile(path.resolve(input)) })
try {
  const screenshot = await parser.getScreenshot({ partial: [page], desiredWidth: 2200, imageBuffer: true, imageDataUrl: false })
  const rendered = screenshot.pages[0]
  if (!rendered?.data?.length) throw new Error(`No rendered data for page ${page}`)
  await fsp.mkdir(path.dirname(path.resolve(output)), { recursive: true })
  await fsp.writeFile(path.resolve(output), rendered.data)
  process.stdout.write(`${rendered.width}x${rendered.height}\n`)
} finally {
  await parser.destroy().catch(() => undefined)
}
