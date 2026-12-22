import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

// Turns a PowerPoint deck (.pptx or the old .ppt) into a PDF with LibreOffice,
// inside the Vercel function that imports this file. There is no server and no
// outside service: the deck never leaves the site.
//
// scripts/prepare-libreoffice.mjs puts LibreOffice beside the function at build
// time (lo/). On first use it is unpacked into /tmp (about 3 seconds); after
// that a 14-slide deck takes about 1.2 seconds and 220 MB, and a 33 MB deck of
// 30 photo slides 17.5 seconds and 660 MB (measured 22 December 2026).
//
// Only src/app/api/decks/convert may import this file: every route that does
// carries all 200 MB of LibreOffice.

export const PRESENTATION_PDF = {
  // The function's /tmp holds about 500 MB and LibreOffice takes 366 MB of it.
  // The deck, LibreOffice's working copy and the PDF share what is left.
  maxInputBytes: 60 * 1024 * 1024,
  timeoutMs: 240_000,
  root: '/tmp/lo',
  profile: '/tmp/lo-profile',
} as const

export class PresentationPdfError extends Error {
  /** 'unavailable': LibreOffice was not prepared here. 'too-large': past maxInputBytes. 'failed': it could not convert this file. */
  readonly reason: 'unavailable' | 'too-large' | 'failed'
  constructor(reason: PresentationPdfError['reason'], message: string) {
    super(message)
    this.name = 'PresentationPdfError'
    this.reason = reason
  }
}

type Manifest = { version: string; install: string }

function shipped() {
  const dir = path.join(process.cwd(), 'lo')
  return { dir, pack: path.join(dir, 'lo.pack.br'), manifest: path.join(dir, 'manifest.json'), fixed: path.join(dir, 'static') }
}

/** True where LibreOffice was prepared at build time (the deployed site, not a laptop). */
export function presentationPdfAvailable(): boolean {
  const files = shipped()
  return fs.existsSync(files.pack) && fs.existsSync(files.manifest)
}

// Fonts a deck names that are not here are replaced by the closest free one, so
// a sans-serif deck stays sans-serif and line breaks stay close. Calibri,
// Cambria, Arial, Times New Roman and Courier New have exact-width stand-ins
// that LibreOffice picks on its own.
const FONT_STAND_INS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['Carlito', ['Aptos', 'Aptos Display', 'Aptos Narrow', 'Segoe UI', 'Segoe UI Light', 'Segoe UI Semibold', 'Gill Sans', 'Gill Sans MT', 'Avenir', 'Avenir Next', 'Lato', 'Corbel', 'Candara', 'Trebuchet MS', 'Tahoma', 'Optima', 'Comic Sans MS', 'Source Sans Pro', 'Open Sans', 'Nunito']],
  ['Liberation Sans', ['Helvetica', 'Helvetica Neue', 'Verdana', 'Century Gothic', 'Futura', 'Montserrat', 'Roboto', 'Poppins', 'Inter', 'SF Pro', 'SF Pro Display', 'SF Pro Text', 'San Francisco', 'Franklin Gothic Book', 'Franklin Gothic Medium', 'Brandon Grotesque', 'Proxima Nova', 'DIN', 'Raleway', 'Work Sans', 'Manrope', 'DM Sans', 'Impact', 'Arial Black', 'Arial Narrow']],
  ['Liberation Serif', ['Georgia', 'Garamond', 'Palatino', 'Palatino Linotype', 'Book Antiqua', 'Baskerville', 'Didot', 'Playfair Display', 'Merriweather']],
  ['Liberation Mono', ['Consolas', 'Menlo', 'Monaco', 'SF Mono', 'Lucida Console', 'Source Code Pro']],
  ['Noto Sans CJK TC', ['PingFang HK', 'PingFang TC', 'Microsoft JhengHei', 'Microsoft JhengHei UI', 'PMingLiU', 'MingLiU', 'DFKai-SB', 'Heiti TC', 'Songti TC', 'Apple LiGothic']],
  ['Noto Sans CJK SC', ['PingFang SC', 'Microsoft YaHei', 'Microsoft YaHei UI', 'SimSun', 'SimHei', 'NSimSun', 'FangSong', 'KaiTi', 'DengXian', 'Heiti SC', 'Songti SC', 'STHeiti', 'STSong']],
  ['Noto Sans CJK JP', ['Hiragino Sans', 'Hiragino Kaku Gothic Pro', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', 'MS Gothic', 'MS PGothic', 'MS Mincho']],
  ['Noto Sans CJK KR', ['Malgun Gothic', 'Apple SD Gothic Neo', 'Gulim', 'Dotum', 'Batang']],
]

/** The font settings LibreOffice reads: where the fonts are, and what stands in for a font that is not there. */
export function fontSettings(fontFolders: readonly string[], cacheFolder: string): string {
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const aliases = FONT_STAND_INS.flatMap(([standIn, names]) => names.map((name) => `<alias binding="same"><family>${escape(name)}</family><prefer><family>${escape(standIn)}</family></prefer></alias>`))
  return [
    '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>',
    ...fontFolders.map((folder) => `<dir>${escape(folder)}</dir>`),
    `<cachedir>${escape(cacheFolder)}</cachedir>`,
    ...aliases,
    // Any other font nobody has heard of: a plain sans-serif, then Chinese, never a random serif.
    '<match target="pattern"><edit name="family" mode="append_last"><string>Liberation Sans</string><string>Noto Sans CJK TC</string></edit></match>',
    '</fontconfig>',
  ].join('')
}

let unpacking: Promise<Manifest> | null = null

/** Unpacks LibreOffice into /tmp once for the life of this function instance. */
function ensureLibreOffice(): Promise<Manifest> {
  if (!presentationPdfAvailable()) return Promise.reject(new PresentationPdfError('unavailable', 'PowerPoint conversion is not available here.'))
  unpacking ??= (async () => {
    const files = shipped(), root = PRESENTATION_PDF.root
    const manifest = JSON.parse(fs.readFileSync(files.manifest, 'utf8')) as Manifest
    if (fs.existsSync(`${root}/.ready`) && fs.readFileSync(`${root}/.ready`, 'utf8') === manifest.version) return manifest
    fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root, { recursive: true })
    // One line of JSON per entry, then the file's bytes (see scripts/prepare-libreoffice.mjs).
    const source = fs.createReadStream(files.pack).pipe(zlib.createBrotliDecompress())
    let buffer: Buffer = Buffer.alloc(0)
    let current: { fd: number; left: number } | null = null
    for await (const chunk of source) {
      buffer = buffer.length ? Buffer.concat([buffer, chunk as Buffer]) : (chunk as Buffer)
      for (;;) {
        if (current) {
          const take = Math.min(current.left, buffer.length)
          if (take) { fs.writeSync(current.fd, buffer, 0, take); buffer = buffer.subarray(take); current.left -= take }
          if (current.left > 0) break
          fs.closeSync(current.fd); current = null
        }
        const newline = buffer.indexOf(10)
        if (newline < 0) break
        const entry = JSON.parse(buffer.subarray(0, newline).toString('utf8')) as { p: string; s?: number; m?: number; l?: string }
        buffer = buffer.subarray(newline + 1)
        const target = path.join(root, entry.p)
        // The pack is ours, but a path must still stay inside the folder it is unpacked into.
        if (!target.startsWith(`${root}/`)) throw new Error('Unexpected path in the LibreOffice pack')
        fs.mkdirSync(path.dirname(target), { recursive: true })
        if (entry.l !== undefined) { try { fs.symlinkSync(entry.l, target) } catch { /* already there */ } continue }
        current = { fd: fs.openSync(target, 'w', entry.m || 0o644), left: entry.s || 0 }
      }
    }
    fs.writeFileSync(`${root}/.ready`, manifest.version)
    return manifest
  })().catch((error) => { unpacking = null; throw error })
  return unpacking
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv, timeoutMs: number) {
  return new Promise<{ code: number | null; output: string }>((resolve) => {
    const child = spawn(command, args, { env })
    let output = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.stdout.on('data', (data) => { output = (output + data).slice(-2000) })
    child.stderr.on('data', (data) => { output = (output + data).slice(-2000) })
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: -1, output: String(error) }) })
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, output }) })
  })
}

// One conversion at a time in an instance: LibreOffice keeps one profile, and
// two large decks at once would not fit in /tmp.
let queue: Promise<unknown> = Promise.resolve()

export type PresentationPdf = { pdf: Uint8Array; pages: number; ms: number; firstUse: boolean }

/** The deck as a PDF. `extension` is 'pptx' or 'ppt'. */
export function presentationToPdf(bytes: Uint8Array, extension: 'pptx' | 'ppt'): Promise<PresentationPdf> {
  const job = queue.then(() => convert(bytes, extension))
  queue = job.catch(() => undefined)
  return job
}

async function convert(bytes: Uint8Array, extension: 'pptx' | 'ppt'): Promise<PresentationPdf> {
  if (bytes.length > PRESENTATION_PDF.maxInputBytes) throw new PresentationPdfError('too-large', `This PowerPoint file is larger than ${Math.round(PRESENTATION_PDF.maxInputBytes / 1048576)} MB, so it cannot be converted to PDF.`)
  const started = Date.now()
  const firstUse = !fs.existsSync(`${PRESENTATION_PDF.root}/.ready`)
  const manifest = await ensureLibreOffice()
  const files = shipped()
  const program = `${PRESENTATION_PDF.root}/opt/${manifest.install}/program`
  const work = fs.mkdtempSync('/tmp/deck-')
  try {
    const input = path.join(work, `deck.${extension}`)
    fs.writeFileSync(input, bytes)
    fs.writeFileSync(path.join(work, 'fonts.conf'), fontSettings([`${files.fixed}/fonts`, `${PRESENTATION_PDF.root}/opt/${manifest.install}/share/fonts/truetype`], '/tmp/lo-fontcache'))
    const env = { ...process.env, HOME: '/tmp', TMPDIR: work, LD_LIBRARY_PATH: `${files.fixed}/syslib:${program}`, FONTCONFIG_FILE: path.join(work, 'fonts.conf') }
    const args = ['--headless', '--norestore', '--nolockcheck', '--nodefault', `-env:UserInstallation=file://${PRESENTATION_PDF.profile}`, '--convert-to', 'pdf', '--outdir', work, input]
    let result = await run(`${program}/soffice.bin`, args, env, PRESENTATION_PDF.timeoutMs)
    // On its very first start LibreOffice only sets up its profile and exits with 81, asking to be started again.
    if (result.code === 81) result = await run(`${program}/soffice.bin`, args, env, PRESENTATION_PDF.timeoutMs)
    const output = path.join(work, 'deck.pdf')
    if (result.code !== 0 || !fs.existsSync(output)) {
      console.error('[convert] LibreOffice did not make a PDF:', result.code, result.output.replace(/\s+/g, ' ').slice(-400))
      throw new PresentationPdfError('failed', 'This PowerPoint file could not be converted to PDF.')
    }
    const pdf = new Uint8Array(fs.readFileSync(output))
    const pages = (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length
    if (pdf.length < 200 || Buffer.from(pdf.subarray(0, 5)).toString('latin1') !== '%PDF-' || pages < 1) throw new PresentationPdfError('failed', 'This PowerPoint file could not be converted to PDF.')
    return { pdf, pages, ms: Date.now() - started, firstUse }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}
