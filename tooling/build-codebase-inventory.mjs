#!/usr/bin/env node
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
export const OUTPUT = 'docs/architecture/repository-inventory'
const GENERATED = new Set(['.git', 'node_modules', '.next', 'dist', 'target', '.venv', '__pycache__', 'coverage', '.vercel', '.pnpm-store', 'tmp', 'temp', '.turbo'])
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rs', '.css', '.scss', '.html', '.sql', '.sh', '.bash', '.ps1', '.go', '.c', '.h', '.cpp', '.hpp', '.java', '.rb', '.pl', '.r', '.vue', '.svelte'])
const comparePath = (a, b) => a < b ? -1 : a > b ? 1 : 0

export function exclusion(file) {
  if (file === OUTPUT || file.startsWith(`${OUTPUT}/`)) return 'inventory outputs (avoid self-counting)'
  if (file.split('/').some(segment => GENERATED.has(segment))) return 'dependency, build, cache or temporary path'
  const name = path.posix.basename(file)
  if ((/^\.env(?:\.|$)/.test(name) || /\.env$/.test(name)) && !name.endsWith('.env.example')) return 'private environment file'
  if (/\.(?:pem|key|p12|pfx)$/i.test(name)) return 'credential/key material'
  return null
}

export function isSource(file) {
  return SOURCE_EXTENSIONS.has(path.posix.extname(file).toLowerCase()) || ['Makefile', 'Dockerfile'].includes(path.posix.basename(file))
}

export function textMetrics(buffer) {
  if (buffer.includes(0)) return { kind: 'binary', lines: null, nonblank_lines: null }
  let text
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer) }
  catch { return { kind: 'binary-or-non-utf8', lines: null, nonblank_lines: null } }
  if (!text) return { kind: 'text', lines: 0, nonblank_lines: 0 }
  const lines = text.split(/\r\n|\n|\r/)
  if (lines.at(-1) === '') lines.pop()
  return { kind: 'text', lines: lines.length, nonblank_lines: lines.filter(line => line.trim()).length }
}

export function category(file) {
  if (file.startsWith('apps/web/src/app/api/')) return 'web API handler'
  if (file.startsWith('apps/web/src/app/')) return /\/(page|layout)\.[jt]sx?$/.test(file) ? 'web route/layout' : 'web route resource'
  if (file.startsWith('apps/web/src/components/ui/')) return 'shared UI primitive'
  if (file.startsWith('apps/web/src/components/layout/')) return 'application layout/navigation'
  if (file.startsWith('apps/web/src/components/')) return 'web feature presentation'
  if (file.startsWith('apps/web/src/lib/')) return 'web domain/infrastructure logic'
  if (file.startsWith('apps/web/src/hooks/')) return 'web shared hook'
  if (file.startsWith('apps/web/scripts/')) return file.includes('.test.') ? 'web regression test' : 'web command/tool'
  if (file.startsWith('apps/desktop/src-tauri/')) return 'desktop native/configuration'
  if (file.startsWith('apps/desktop/src/')) return 'desktop frontend'
  if (file.startsWith('infra/supabase/migrations/')) return 'ordered database migration'
  if (file.startsWith('infra/supabase/manual/')) return 'manual database operation/reference'
  if (file.startsWith('services/ocr/')) return 'OCR service/configuration'
  if (file.startsWith('packages/')) return 'shared package/contracts'
  if (file.startsWith('research/') && file.includes('/pipelines/')) return 'research pipeline'
  if (file.startsWith('research/') && file.includes('/reports/')) return 'published research report/artifact'
  if (file.startsWith('research/') && file.includes('/evidence/')) return 'curated research evidence'
  if (file.startsWith('research/literature/')) return 'research literature'
  if (file.startsWith('research/')) return 'research catalog/protocol/documentation'
  if (file.startsWith('data/')) return `versioned data/${file.split('/')[1]}`
  if (file.startsWith('tooling/')) return 'repository tooling/test'
  if (file.endsWith('.md')) return 'documentation/instructions'
  if (file.startsWith('apps/web/public/')) return 'web public asset'
  return 'configuration/resource'
}

export const byLines = (a, b) => (b.lines ?? -1) - (a.lines ?? -1) || b.bytes - a.bytes || comparePath(a.path, b.path)
export const bySize = (a, b) => b.bytes - a.bytes || comparePath(a.path, b.path)
export const byCode = (a, b) => (b.code_lines ?? -1) - (a.code_lines ?? -1) || byLines(a, b)

export function csvCell(value) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  let text = String(value)
  if (/^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/u.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}
const csv = (fields, rows) => `${fields.join(',')}\n${rows.map(row => fields.map(field => csvCell(row[field])).join(',')).join('\n')}${rows.length ? '\n' : ''}`

export function routeEntry(file) {
  const match = file.match(/^apps\/web\/src\/app\/(.*\/)?(page|route|layout)\.(tsx?|jsx?)$/)
  if (!match) return null
  const segments = (match[1] || '').split('/').filter(segment => segment && !/^\(.*\)$/.test(segment))
  return { route: '/' + segments.join('/'), type: match[2] === 'route' ? 'API handler' : match[2], path: file }
}

function git(args, input) {
  return execFileSync('git', args, { cwd: ROOT, input, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}

async function directories() {
  const found = new Set(['.'])
  async function walk(relative) {
    for (const entry of await fs.readdir(path.join(ROOT, relative), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue // Never traverse symlinks.
      const name = relative === '.' ? entry.name : `${relative}/${entry.name}`
      if (exclusion(name)) continue
      found.add(name)
      await walk(name)
    }
  }
  await walk('.')
  const candidates = [...found].filter(name => name !== '.')
  let ignored = ''
  try { ignored = git(['check-ignore', '--stdin', '-z'], candidates.map(name => `${name}/\0`).join('')) }
  catch (error) { if (error.status !== 1) throw error }
  const ignoredNames = ignored.split('\0').filter(Boolean).map(name => name.replace(/\/$/, ''))
  return [...found].filter(name => !ignoredNames.some(ignoredName => name === ignoredName || name.startsWith(`${ignoredName}/`))).sort(comparePath)
}

async function sourceCounts(files, cloc) {
  const input = files.filter(row => row.kind === 'text' && isSource(row.path) && row.lines > 0).map(row => row.path)
  assert.ok(input.every(name => !/[\r\n]/.test(name)), 'cloc file names must not contain newlines')
  const args = ['--list-file=-', '--by-file', '--json', '--quiet', '--skip-uniqueness', '--timeout=0']
  const command = cloc.endsWith('.pl') ? 'perl' : cloc
  const result = JSON.parse(execFileSync(command, cloc.endsWith('.pl') ? [cloc, ...args] : args, {
    cwd: ROOT, input: input.join('\n') + '\n', encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  }))
  for (const row of files) {
    row.language = null; row.code_lines = null; row.comment_lines = null; row.blank_lines = null
    if (row.kind !== 'text' || !isSource(row.path)) continue
    const counts = result[row.path] || result[`./${row.path}`]
    if (!counts && row.lines === 0) {
      row.code_lines = 0; row.comment_lines = 0; row.blank_lines = 0
      continue
    }
    assert.ok(counts, `cloc did not count source file: ${row.path}`)
    assert.equal(counts.code + counts.comment + counts.blank, row.lines, `cloc/text line totals disagree: ${row.path}`)
    row.language = counts.language
    row.code_lines = counts.code; row.comment_lines = counts.comment; row.blank_lines = counts.blank
  }
  return String(result.header.cloc_version)
}

function folderRows(names, files) {
  return names.map(name => {
    const members = files.filter(file => name === '.' || file.path.startsWith(`${name}/`))
    return {
      path: name, files: members.length, direct_files: members.filter(file => path.posix.dirname(file.path) === name).length,
      bytes: members.reduce((sum, file) => sum + file.bytes, 0),
      text_lines: members.reduce((sum, file) => sum + (file.lines ?? 0), 0),
      code_lines: members.reduce((sum, file) => sum + (file.code_lines ?? 0), 0),
    }
  })
}

function tree(folders) {
  const children = new Map()
  for (const folder of folders.filter(folder => folder.path !== '.')) {
    const parent = path.posix.dirname(folder.path)
    children.set(parent, [...(children.get(parent) || []), folder])
  }
  const lines = ['trieval/']
  function render(parent, prefix) {
    const nodes = children.get(parent) || []
    nodes.forEach((folder, index) => {
      const last = index === nodes.length - 1
      lines.push(`${prefix}${last ? '└──' : '├──'} ${path.posix.basename(folder.path)}/ [${folder.files} files; ${folder.bytes} bytes]`)
      render(folder.path, prefix + (last ? '    ' : '│   '))
    })
  }
  render('.', '')
  return lines.join('\n')
}

function topTable(rows, field, limit = 20) {
  return `| File | ${field === 'code_lines' ? 'Code lines' : 'Text lines'} | Bytes |\n|---|---:|---:|\n` + rows.slice(0, limit).map(row => `| \`${row.path.replaceAll('|', '\\|')}\` | ${row[field] ?? 'N/A'} | ${row.bytes} |`).join('\n')
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help')) {
    console.log('node tooling/build-codebase-inventory.mjs [--cloc <cloc executable or .pl>] [--check]')
    return
  }
  const clocIndex = args.indexOf('--cloc')
  const cloc = clocIndex < 0 ? 'cloc' : args[clocIndex + 1]
  assert.ok(cloc && !cloc.startsWith('--'), '--cloc requires a path')
  assert.ok(args.every((arg, index) => arg === '--check' || arg === '--cloc' || (clocIndex >= 0 && index === clocIndex + 1)), 'Unknown argument')
  const check = args.includes('--check')
  const listed = [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean))].sort(comparePath)
  const excluded = [], files = []
  for (const name of listed) {
    const reason = exclusion(name)
    if (reason) { if (!name.startsWith(`${OUTPUT}/`)) excluded.push({ path: name, reason }); continue }
    let stat
    try { stat = await fs.lstat(path.join(ROOT, name)) }
    catch (error) { if (error.code === 'ENOENT') { excluded.push({ path: name, reason: 'tracked path absent from working tree' }); continue } throw error }
    if (stat.isSymbolicLink()) {
      const target = await fs.readlink(path.join(ROOT, name))
      files.push({ path: name, category: category(name), kind: 'symlink-not-followed', bytes: stat.size, lines: null, nonblank_lines: null, sha256: createHash('sha256').update(target).digest('hex') })
      continue
    }
    if (!stat.isFile()) { excluded.push({ path: name, reason: 'not a regular file or symlink' }); continue }
    const buffer = await fs.readFile(path.join(ROOT, name))
    files.push({ path: name, category: category(name), bytes: buffer.length, ...textMetrics(buffer), sha256: createHash('sha256').update(buffer).digest('hex') })
  }
  const clocVersion = await sourceCounts(files, cloc)
  const folders = folderRows(await directories(), files)
  const sourceFingerprint = createHash('sha256').update(JSON.stringify({ files, excluded, folders, clocVersion })).digest('hex')
  const previous = await fs.readFile(path.join(ROOT, OUTPUT, 'inventory.json'), 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  const generatedAt = previous?.source_fingerprint === sourceFingerprint ? previous.generated_at : new Date().toISOString()
  const totals = {
    files: files.length, folders: folders.length - 1, bytes: files.reduce((sum, row) => sum + row.bytes, 0),
    text_files: files.filter(row => row.kind === 'text').length,
    text_lines: files.reduce((sum, row) => sum + (row.lines ?? 0), 0),
    source_files: files.filter(row => row.code_lines !== null).length,
    code_lines: files.reduce((sum, row) => sum + (row.code_lines ?? 0), 0),
  }
  const linesRanked = [...files].sort(byLines), sizeRanked = [...files].sort(bySize)
  const sourceRanked = files.filter(row => row.code_lines !== null).sort(byCode)
  const webRanked = sourceRanked.filter(row => row.path.startsWith('apps/web/src/'))
  const routes = files.map(row => routeEntry(row.path)).filter(Boolean).sort((a, b) => comparePath(a.route, b.route) || comparePath(a.path, b.path))
  const inventory = {
    schema_version: 1, generated_at: generatedAt, source_fingerprint: sourceFingerprint, cloc_version: clocVersion,
    scope: 'Current tracked plus non-ignored untracked working-tree files, including versioned research/data; output reports excluded.',
    exclusions: ['Git-ignored files', 'Dependency/build/cache/temp directories', 'Private environment and key files', 'Inventory output directory itself', 'No symlink traversal'],
    definitions: { lines: 'Physical UTF-8 text lines; includes blank/comment lines and a final unterminated line. Binary/non-UTF8/symlink values are null.', code_lines: 'cloc nonblank/non-comment estimates for recognized source extensions only; includes markup/SQL/test/research source, not JSON/CSV/Markdown data.', bytes: 'File content bytes; symbolic links use lstat size and are never followed.' },
    totals, excluded_listed_paths: excluded, folders, routes, files: linesRanked,
  }
  const fields = ['path', 'category', 'lines', 'nonblank_lines', 'code_lines', 'comment_lines', 'blank_lines', 'bytes', 'language', 'kind']
  const report = `# Repository inventory\n\nGenerated: ${generatedAt}. Working-tree source fingerprint: \`${sourceFingerprint}\`.\n\n${totals.files.toLocaleString('en-US')} files; ${totals.folders.toLocaleString('en-US')} folders; ${totals.bytes.toLocaleString('en-US')} bytes; ${totals.source_files} measured source files; ${totals.code_lines.toLocaleString('en-US')} code lines (cloc ${clocVersion}).\n\n## Complete reports\n\n- [Folder tree](folders.md) — every in-scope folder, including empty ones; counts/bytes are recursive.\n- [Folder statistics](folder-summary.csv) — recursive and direct-file counts, lines and bytes.\n- [All files by code lines](files-by-code-lines.csv) — descending cloc code estimates; non-code/binary files remain listed with unknown code counts after source files.\n- [All files by text lines](files-by-lines.csv) — descending physical line count, then descending bytes, then path.\n- [All files by byte size](files-by-size.csv) — descending bytes, then path.\n- [Source files by code lines](source-files-by-code-lines.csv) — descending comment-aware code estimate, then text lines/bytes/path.\n- [Web source by code lines](web-source-by-code-lines.csv) — same ranking, restricted to \`apps/web/src\`.\n- [Web routes](web-routes.csv) — filesystem page, layout and API route entries; not proof of authorization or live availability.\n- [Complete machine-readable inventory](inventory.json) — definitions, file hashes, exact bytes, folder totals and excluded listed paths.\n\n## Scope and counting rules\n\nThe complete Git-visible working tree is counted: tracked files plus non-ignored new files. Existing dirty edits are included. Versioned research, published artifacts, JSON/CSV datasets, lockfiles, docs and binaries are not silently dropped. Git-ignored files, dependencies, caches, build outputs, private environment/key material and this generated report directory are excluded. The output directory is excluded to avoid recursive self-counting; its parent folders remain listed. No symlink is traversed. Any Git-listed exclusion is recorded in \`inventory.json\`; ignored paths are not enumerated.\n\n\`lines\` is a physical UTF-8 text-line count, including blanks/comments and the last line when it lacks a newline. Binary/non-UTF8/symlink counts are blank in CSV and null in JSON, not fake zero LOC. \`code_lines\` comes from cloc's language-aware blank/comment filtering for source extensions, Makefiles and Dockerfiles. It includes tests, SQL, markup and research scripts; it is not a count of executable statements. JSON/CSV/Markdown/configuration text is not reclassified as application code. cloc does not deduplicate identical files. No recognized nonempty source file may be silently skipped. Sizes are exact bytes, not disk allocation or compressed transfer size. Folder totals overlap because parent totals include descendants; do not sum every folder row.\n\nCategories are path-based responsibility labels, not a claim that every file's semantic contents were manually reviewed. This is a filesystem snapshot, not a deployed Vercel/Supabase inventory. Line count identifies review candidates, not defect severity. Do not refactor the largest file automatically.\n\n## Reproduce and check\n\nRun from the repository root with Node, Git, Perl and the same cloc version (no web server or provider calls):\n\n\`\`\`sh\nnode --test tooling/codebase-inventory.test.mjs\nnode tooling/build-codebase-inventory.mjs --cloc /tmp/trieval-cloc-${clocVersion}.pl\nnode tooling/build-codebase-inventory.mjs --cloc /tmp/trieval-cloc-${clocVersion}.pl --check\n\`\`\`\n\nThe current optional cloc tool was downloaded over verified HTTPS from \`https://raw.githubusercontent.com/AlDanial/cloc/v${clocVersion}/cloc\`, outside the checkout. On another machine use that release or an installed cloc ${clocVersion} executable with \`--cloc\`. The timestamp is retained only when the complete source fingerprint is unchanged. \`--check\` is read-only and fails when any output is stale. Regenerate after source, documentation or folder changes. No package/lockfile changes are needed.\n\n## Largest web implementation files\n\n${topTable(webRanked, 'code_lines')}\n\n## Largest text files across the whole repository\n\n${topTable(linesRanked, 'lines')}\n`
  const artifacts = new Map([
    ['README.md', report],
    ['folders.md', `# Complete repository folder tree\n\nSource snapshot: ${generatedAt}. See [scope and definitions](README.md#scope-and-counting-rules).\nEach folder shows recursive included-file count and exact bytes, not disk usage.\nEmpty or ignored-content-only in-scope folders have zero included files.\nGenerated inventory outputs themselves are excluded.\n\n\`\`\`text\n${tree(folders)}\n\`\`\`\n`],
    ['files-by-code-lines.csv', csv(fields, [...files].sort(byCode))],
    ['files-by-lines.csv', csv(fields, linesRanked)], ['files-by-size.csv', csv(fields, sizeRanked)],
    ['source-files-by-code-lines.csv', csv(fields, sourceRanked)], ['web-source-by-code-lines.csv', csv(fields, webRanked)],
    ['folder-summary.csv', csv(['path', 'files', 'direct_files', 'bytes', 'text_lines', 'code_lines'], folders)],
    ['web-routes.csv', csv(['route', 'type', 'path'], routes)], ['inventory.json', JSON.stringify(inventory, null, 2) + '\n'],
  ])
  if (!check) await fs.mkdir(path.join(ROOT, OUTPUT), { recursive: true })
  for (const [name, content] of artifacts) {
    const file = path.join(ROOT, OUTPUT, name)
    if (check) {
      if (await fs.readFile(file, 'utf8') !== content) throw new Error(`Stale inventory: ${name}`)
    }
    else await fs.writeFile(file, content, 'utf8') // Generated mechanical reports, never source or private data.
  }
  console.log(JSON.stringify({ mode: check ? 'checked' : 'generated', ...totals, web_source_files: webRanked.length, routes: routes.length, output: OUTPUT }))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
