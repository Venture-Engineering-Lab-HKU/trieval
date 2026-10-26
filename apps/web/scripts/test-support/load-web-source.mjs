import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const webRoot = fileURLToPath(new URL('../../', import.meta.url))
const sourceRoot = path.join(webRoot, 'src')
const requirePackage = createRequire(path.join(webRoot, 'package.json'))

// Transpile in memory for Node/React static-render tests. No server, emitted files,
// dependency installation, environment provisioning, or network access is needed.
// Type checking remains the separate tsc gate; this helper does not replace it.
export function loadWebSource(relativePath, overrides = {}) {
  const cache = new Map()
  function sourcePath(base) {
    const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]
    const resolved = candidates.find((candidate) => existsSync(candidate) && /\.tsx?$/.test(candidate))
    if (!resolved || !resolved.startsWith(`${sourceRoot}${path.sep}`)) throw new Error(`Not a web source module: ${base}`)
    return resolved
  }
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports
    const sourceModule = { exports: {} }
    cache.set(file, sourceModule)
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    })
    const requireSource = (specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier]
      // Offline component tests may import controllers without exercising them.
      // Require an explicit transport fixture before any authenticated request.
      if (specifier === '@/lib/api-client' && !Object.hasOwn(overrides, '@/lib/supabase')) return { authFetch: async () => { throw new Error('This offline test needs an authFetch or Supabase session fixture') } }
      if (specifier.startsWith('@/')) return load(sourcePath(path.join(sourceRoot, specifier.slice(2))))
      if (specifier.startsWith('.')) return load(sourcePath(path.resolve(path.dirname(file), specifier)))
      return requirePackage(specifier)
    }
    const evaluate = new Function('require', 'module', 'exports', '__filename', '__dirname', outputText)
    evaluate(requireSource, sourceModule, sourceModule.exports, file, path.dirname(file))
    return sourceModule.exports
  }
  return load(sourcePath(path.resolve(sourceRoot, relativePath)))
}
