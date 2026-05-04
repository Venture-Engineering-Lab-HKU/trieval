import path from 'path'
import { fileURLToPath } from 'url'
import type { NextConfig } from 'next'

const configDir = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  // Prevent Next from inferring a parent workspace root when multiple lockfiles exist.
  outputFileTracingRoot: configDir,
  // Keep heavyweight Node-only SDKs out of the dev bundle graph.
  serverExternalPackages: ['@google/genai', 'groq-sdk', 'openai', 'pdf-parse', 'pdf-parse-fork'],
}

export default nextConfig
