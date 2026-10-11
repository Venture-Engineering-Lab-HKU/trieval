import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// Includes tracked AND untracked current source. Read-only/offline; does not
// certify dynamic imports, live access policies, runtime layout or deployment.
const webRoot = fileURLToPath(new URL('../', import.meta.url))
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const allFiles = execFileSync('rg', ['--files', 'src'], { cwd: webRoot, encoding: 'utf8' }).trim().split('\n')
const files = allFiles.filter(file => /\.tsx?$/.test(file)), all = new Set(allFiles)
const unresolved = [], edges = new Map(), nativeButtons = [], fakeDialogs = [], localPalettes = []
function resolve(file, specifier) {
  const base = specifier.startsWith('@/') ? 'src/' + specifier.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier))
  return [base, base + '.ts', base + '.tsx', base + '.css', base + '.json', base + '/index.ts', base + '/index.tsx'].find(candidate => all.has(candidate))
}
for (const file of files) {
  const text = readFileSync(path.join(webRoot, file), 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const targets = []
  function add(specifier, typeOnly) {
    if (!(specifier.startsWith('@/') || specifier.startsWith('.'))) return
    const target = resolve(file, specifier)
    if (!target) unresolved.push({ file, import: specifier })
    else if (!typeOnly && /\.tsx?$/.test(target)) targets.push(target)
  }
  function walk(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      const clause = node.importClause, named = clause?.namedBindings
      const typeOnly = node.isTypeOnly || clause?.isTypeOnly || (named && ts.isNamedImports(named) && !clause.name && named.elements.length > 0 && named.elements.every(item => item.isTypeOnly)) || (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause) && node.exportClause.elements.length > 0 && node.exportClause.elements.every(item => item.isTypeOnly))
      add(node.moduleSpecifier.text, typeOnly)
    }
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(source) === 'require') && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) add(node.arguments[0].text, false)
    ts.forEachChild(node, walk)
  }
  walk(source); edges.set(file, targets)
  if (file.endsWith('.tsx') && !file.includes('/components/ui/')) {
    if (/<button\b/.test(text)) nativeButtons.push(file)
    if (/role="dialog"/.test(text)) fakeDialogs.push(file)
    if (/(?:bg|text|border)-\[#[a-fA-F0-9]{6}\]/.test(text)) localPalettes.push(file)
  }
}
const cycles = [], visited = new Set(), active = new Set(), stack = []
function visit(file) {
  if (active.has(file)) { cycles.push(stack.slice(stack.indexOf(file)).concat(file)); return }
  if (visited.has(file)) return
  active.add(file); stack.push(file)
  for (const target of edges.get(file) ?? []) visit(target)
  stack.pop(); active.delete(file); visited.add(file)
}
for (const file of files) visit(file)
const numberedCopies = allFiles.filter(file => /(?: [0-9]+|(?:copy|Copy)(?: [0-9]+)?)\.(?:ts|tsx|js|jsx)$/.test(file))
const emptySourceDirs = readdirSync(path.join(webRoot, 'src'), { recursive: true, withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => path.join(entry.parentPath, entry.name)).filter(directory => readdirSync(directory).length === 0)
const changedFiles = [...new Set(['diff', 'untracked'].flatMap(kind => execFileSync('git', kind === 'diff' ? ['diff', '--name-only'] : ['ls-files', '--others', '--exclude-standard'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n')))].filter(Boolean)
const trailingWhitespace = []
for (const file of changedFiles) {
  const full = path.join(repoRoot, file)
  if (!existsSync(full) || !statSync(full).isFile()) continue
  for (const [index, line] of readFileSync(full, 'utf8').split('\n').entries()) if (/[\t ]+$/.test(line)) trailingWhitespace.push({ file, line: index + 1 })
}
const report = { modules: files.length, pages: files.filter(file => file.endsWith('/page.tsx')).length, apiHandlers: files.filter(file => file.includes('/app/api/') && file.endsWith('/route.ts')).length, changedFilesIncludingUntracked: changedFiles.length,
  unresolvedLiteralLocalImports: unresolved, runtimeImportCycles: cycles, nativeButtonsOutsideUi: nativeButtons, fakeDialogs, sixDigitUtilityPalettesOutsideUi: localPalettes, numberedCopies, emptySourceDirs, trailingWhitespace }
console.log(JSON.stringify(report, null, 2))
if ([unresolved, cycles, nativeButtons, fakeDialogs, localPalettes, numberedCopies, emptySourceDirs, trailingWhitespace].some(items => items.length)) process.exitCode = 1
