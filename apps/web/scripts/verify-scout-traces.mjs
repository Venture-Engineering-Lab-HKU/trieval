import assert from 'node:assert/strict'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = fileURLToPath(new URL('../', import.meta.url))
const routes = {
  'dashboard-assistant': ['groq-sdk'],
  'evaluation-profile-assistant': ['groq-sdk', 'pdf-parse-fork'],
  'versions/[versionId]/growth/competitors/research': ['groq-sdk', 'pdf-parse-fork', 'openai'],
  'versions/[versionId]/intelligence/[kind]': ['pdf-parse-fork', 'openai'],
}

// Inspect the actual production output, not just the configuration. This runs
// after local and Vercel builds without importing providers or making requests.
for (const [route, packages] of Object.entries(routes)) {
  const traceFile = path.join(webRoot, '.next/server/app/api/user', route, 'route.js.nft.json')
  const trace = JSON.parse(readFileSync(traceFile, 'utf8'))
  const files = new Set(trace.files.map(file => path.resolve(path.dirname(traceFile), file)))
  for (const name of packages) {
    const packagePath = path.join(webRoot, 'node_modules', name)
    const realPackagePath = realpathSync(packagePath)
    if (lstatSync(packagePath).isSymbolicLink()) {
      assert.ok(files.has(packagePath), `${route}: missing runtime package link for ${name}`)
    }
    assert.ok(files.has(path.join(realPackagePath, 'package.json')), `${route}: missing ${name}/package.json`)
    assert.ok(['index.js', 'index.mjs'].some(file => files.has(path.join(realPackagePath, file))), `${route}: missing ${name} runtime entry`)
    for (const file of files) {
      if (file.startsWith(realPackagePath + path.sep)) assert.ok(existsSync(file), `${route}: missing traced file ${file}`)
    }
    console.log(`[scout-build] /api/user/${route}: ${name} runtime files verified`)
  }
}
