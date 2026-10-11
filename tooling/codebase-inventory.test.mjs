import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { textMetrics, exclusion, isSource, category, csvCell, byLines, bySize, byCode, routeEntry } from './build-codebase-inventory.mjs'

test('physical line counts include comments/blanks and an unterminated final line', () => {
  assert.deepEqual(textMetrics(Buffer.from('one\n\n// comment\nlast')), { kind: 'text', lines: 4, nonblank_lines: 3 })
  assert.equal(textMetrics(Buffer.from('one\r\ntwo\r\n')).lines, 2)
  assert.equal(textMetrics(Buffer.from('one\rtwo\r')).lines, 2)
  assert.equal(textMetrics(Buffer.from('')).lines, 0)
  assert.equal(textMetrics(Buffer.from('\n')).lines, 1)
  assert.equal(textMetrics(Buffer.from('你好\n')).lines, 1)
})
test('binary/non-UTF8 inputs do not pretend to have zero code lines', () => {
  assert.equal(textMetrics(Buffer.from([1, 0, 2])).lines, null)
  assert.equal(textMetrics(Buffer.from([255, 254])).kind, 'binary-or-non-utf8')
})
test('credential/generated exclusions also contain tracked dependency symlinks', () => {
  for (const name of ['.env', 'apps/web/.env.local', 'secret.env', 'key.pem', 'data/raw/source/node_modules', 'apps/web/.next/cache/file', 'docs/architecture/repository-inventory/inventory.json']) assert.ok(exclusion(name), name)
  for (const name of ['apps/desktop/.env.example', 'docs/reference/test.env.example', 'data/processed/run.json', 'apps/web/src/app/page.tsx']) assert.equal(exclusion(name), null, name)
})
test('source code counting never labels JSON/CSV/Markdown/lockfiles as executable source', () => {
  for (const name of ['app.tsx', 'migration.sql', 'report.html', 'run.py', 'Makefile', 'Dockerfile']) assert.equal(isSource(name), true)
  for (const name of ['dataset.json', 'export.csv', 'README.md', 'pnpm-lock.yaml', 'settings.toml']) assert.equal(isSource(name), false)
})
test('rankings are descending, deterministic and put unknown line counts last', () => {
  const rows = [{ path: 'c', lines: null, bytes: 100, code_lines: null }, { path: 'b', lines: 5, bytes: 10, code_lines: 2 }, { path: 'a', lines: 5, bytes: 10, code_lines: 4 }]
  assert.deepEqual([...rows].sort(byLines).map(row => row.path), ['a', 'b', 'c'])
  assert.deepEqual([...rows].sort(bySize).map(row => row.path), ['c', 'a', 'b'])
  assert.deepEqual([...rows].sort(byCode).map(row => row.path), ['a', 'b', 'c'])
})
test('CSV reports preserve numbers/unknowns and protect formula-like path strings', () => {
  assert.equal(csvCell(42), '42'); assert.equal(csvCell(null), '')
  assert.equal(csvCell('folder/a,"b.ts'), '"folder/a,""b.ts"')
  assert.equal(csvCell('=unsafe.ts'), '"\'=unsafe.ts"')
  assert.equal(csvCell('\tunsafe'), '"\'\tunsafe"')
})
test('responsibility labels distinguish UI, server routes, migrations and research data', () => {
  assert.equal(category('apps/web/src/components/ui/button.tsx'), 'shared UI primitive')
  assert.equal(category('apps/web/src/app/api/user/decks/route.ts'), 'web API handler')
  assert.equal(category('infra/supabase/migrations/52.sql'), 'ordered database migration')
  assert.equal(category('data/processed/results.json'), 'versioned data/processed')
})
test('route inventory retains dynamic segments but removes non-URL route groups', () => {
  assert.deepEqual(routeEntry('apps/web/src/app/(protected)/user/[id]/page.tsx'), { route: '/user/[id]', type: 'page', path: 'apps/web/src/app/(protected)/user/[id]/page.tsx' })
  assert.equal(routeEntry('apps/web/src/app/page.tsx').route, '/')
  assert.equal(routeEntry('apps/web/src/app/api/user/route.ts').type, 'API handler')
  assert.equal(routeEntry('apps/web/src/lib/auth.ts'), null)
})
test('CLI rejects unknown flags before attempting any inventory operation', () => {
  assert.throws(() => execFileSync(process.execPath, [new URL('./build-codebase-inventory.mjs', import.meta.url).pathname, '--unknown'], { stdio: 'pipe' }), error => error.status === 1 && error.stderr.toString().includes('Unknown argument'))
})
test('CLI rejects a missing cloc path instead of treating the next flag as its executable', () => {
  assert.throws(() => execFileSync(process.execPath, [new URL('./build-codebase-inventory.mjs', import.meta.url).pathname, '--cloc', '--check'], { stdio: 'pipe' }), error => error.status === 1 && error.stderr.toString().includes('--cloc requires a path'))
})
