import path from 'path'
import { fileURLToPath } from 'url'
import type { NextConfig } from 'next'

const configDir = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  // Prevent Next from inferring a parent workspace root when multiple lockfiles exist.
  outputFileTracingRoot: configDir,
  // Keep heavyweight Node-only SDKs out of the dev bundle graph.
  serverExternalPackages: ['@google/genai', 'groq-sdk', 'openai', 'pdf-parse', 'pdf-parse-fork', 'pdfjs-dist'],
  // Exclude heavy packages from file tracing to prevent network timeouts during build.
  // Do not exclude @google/genai: Gemini video evaluation imports it at runtime in
  // production serverless functions, so it must be present in the traced output.
  outputFileTracingExcludes: {
    '*': [
      'node_modules/groq-sdk/**',
      'node_modules/openai/**',
      'node_modules/pdf-parse/**',
      'node_modules/pdf-parse-fork/**',
      'node_modules/pdfjs-dist/**',
    ],
  },
  // COOP/COEP headers required for ffmpeg.wasm (SharedArrayBuffer)
  // NOTE: Do not use `next dev --turbopack` — it breaks ffmpeg.wasm WASM loading.
  async headers() {
    return [
      {
        source: '/admin/upload-video',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
      {
        source: '/admin/new-submission',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
      {
        source: '/entrepreneur/new-request',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
      {
        source: '/team-admin/new-submission',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
    ]
  },
}

export default nextConfig
