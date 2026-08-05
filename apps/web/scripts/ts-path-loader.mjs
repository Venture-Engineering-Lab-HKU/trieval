import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function resolveSourceFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
    path.join(basePath, 'index.js'),
    path.join(basePath, 'index.mjs'),
  ]

  return candidates.find((candidate) => {
    try {
      return fs.statSync(candidate).isFile()
    } catch {
      return false
    }
  }) || null
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const resolved = resolveSourceFile(path.join(ROOT, 'src', specifier.slice(2)))
    if (!resolved) throw new Error(`Could not resolve TypeScript alias: ${specifier}`)
    return { url: pathToFileURL(resolved).href, shortCircuit: true }
  }

  try {
    return await nextResolve(specifier, context)
  } catch (error) {
    if (
      context.parentURL?.startsWith('file:') &&
      (specifier.startsWith('./') || specifier.startsWith('../'))
    ) {
      const parentDirectory = path.dirname(fileURLToPath(context.parentURL))
      const resolved = resolveSourceFile(path.resolve(parentDirectory, specifier))
      if (resolved) return { url: pathToFileURL(resolved).href, shortCircuit: true }
    }

    if (
      !specifier.startsWith('node:') &&
      !specifier.startsWith('./') &&
      !specifier.startsWith('../') &&
      !specifier.startsWith('/')
    ) {
      return nextResolve(specifier, {
        ...context,
        parentURL: pathToFileURL(path.join(ROOT, 'package.json')).href,
      })
    }
    throw error
  }
}
