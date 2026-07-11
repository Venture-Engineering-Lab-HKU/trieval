#!/usr/bin/env node
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')

const root = path.resolve(__dirname, '..')
const srcRoot = path.join(root, 'src')

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match) continue
    const [, key, rawValue] = match
    if (process.env[key]) continue
    let value = rawValue.trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    process.env[key] = value
  }
}

loadEnvFile(path.join(root, '.env.local'))
process.env.OPIK_WORKSPACE ||= 'hku'
process.env.NODE_ENV ||= 'development'

const originalResolveFilename = Module._resolveFilename
Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  if (request.startsWith('@/')) {
    return originalResolveFilename.call(
      this,
      path.join(srcRoot, request.slice(2)),
      parent,
      isMain,
      options
    )
  }
  return originalResolveFilename.call(this, request, parent, isMain, options)
}

function compileTypeScript(module, filename) {
  const source = fs.readFileSync(filename, 'utf8')
  const output = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  module._compile(output.outputText, filename)
}

require.extensions['.ts'] = compileTypeScript
require.extensions['.tsx'] = compileTypeScript

require(path.join(srcRoot, 'lib/opik-agent-playground/scout-entrypoint.ts'))

if (process.argv.includes('--check')) {
  console.log('Registered runTrievalScoutPlayground for Opik Agent Playground.')
  process.exit(0)
}

console.log('Registered runTrievalScoutPlayground for Opik Agent Playground.')
console.log(`Workspace: ${process.env.OPIK_WORKSPACE}`)
console.log('Project: trieval-scout')

setInterval(() => {}, 60_000)

