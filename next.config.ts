import path from 'path'
import { fileURLToPath } from 'url'
import type { NextConfig } from 'next'

const configDir = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  // Prevent Next from inferring a parent workspace root when multiple lockfiles exist.
  outputFileTracingRoot: configDir,
  turbopack: {
    root: configDir,
  },
  experimental: {
    // The app only uses the App Router. In production builds, Next can still
    // pre-warm the Pages Router _document module; with an empty pages manifest
    // that preload rejects during page-data collection.
    appDocumentPreloading: false,
  },
  // Keep heavyweight Node-only SDKs out of the dev bundle graph.
  serverExternalPackages: ['@google/genai', 'groq-sdk', 'openai', 'opik', 'pdf-parse', 'pdf-parse-fork', 'pdfjs-dist'],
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
        source: '/user/new-submission',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
    ]
  },
  async redirects() {
    return [
      { source: '/api/entrepreneur/analytics', destination: '/api/user/analytics', permanent: false },
      { source: '/api/entrepreneur/branches/:path*', destination: '/api/user/branches/:path*', permanent: false },
      { source: '/api/entrepreneur/decks/:path*', destination: '/api/user/decks/:path*', permanent: false },
      { source: '/api/entrepreneur/evaluation-jobs/:path*', destination: '/api/user/evaluation-jobs/:path*', permanent: false },
      { source: '/api/entrepreneur/evaluation-settings', destination: '/api/user/evaluation-settings', permanent: false },
      { source: '/api/entrepreneur/reviewers', destination: '/api/user/reviewers', permanent: false },
      { source: '/api/entrepreneur/submissions/:path*', destination: '/api/user/submissions/:path*', permanent: false },
      { source: '/api/entrepreneur/team-contexts', destination: '/api/user/team-contexts', permanent: false },
      { source: '/api/entrepreneur/versions/:path*', destination: '/api/user/versions/:path*', permanent: false },
      { source: '/api/evaluator/assignments/:path*', destination: '/api/user/review-assignments/:path*', permanent: false },
      { source: '/api/team-admin/submissions/:path*', destination: '/api/user/team-submissions/:path*', permanent: false },
      { source: '/api/team-admin/versions/:path*', destination: '/api/user/team-versions/:path*', permanent: false },
      { source: '/entrepreneur', destination: '/user', permanent: false },
      { source: '/entrepreneur/new-request', destination: '/user/new-submission', permanent: false },
      { source: '/entrepreneur/submissions/:path*', destination: '/user/submissions/:path*', permanent: false },
      { source: '/entrepreneur/analytics', destination: '/user', permanent: false },
      { source: '/entrepreneur/settings', destination: '/user/settings', permanent: false },
      { source: '/evaluator', destination: '/user/reviews', permanent: false },
      { source: '/evaluator/assignments/:path*', destination: '/user/reviews/:path*', permanent: false },
      { source: '/team-admin', destination: '/user/teams', permanent: false },
      { source: '/team-admin/members', destination: '/user/teams', permanent: false },
      { source: '/team-admin/human-assignments', destination: '/user/human-review', permanent: false },
      { source: '/team-admin/settings', destination: '/user/settings', permanent: false },
      { source: '/team-admin/new-submission', destination: '/user/new-submission', permanent: false },
      { source: '/team-admin/submissions/:path*', destination: '/user/team-submissions/:path*', permanent: false },
      { source: '/team-admin/teams/:path*', destination: '/user/teams/:path*', permanent: false },
      { source: '/team-admin/:path*', destination: '/user/teams', permanent: false },
      { source: '/analytics', destination: '/admin/analytics', permanent: false },
      { source: '/decks/:id/assign', destination: '/admin/decks/:id/assign', permanent: false },
      { source: '/decks/:id/results', destination: '/admin/decks/:id/results', permanent: false },
      { source: '/settings/evaluation', destination: '/admin/settings/evaluation', permanent: false },
      { source: '/shortlist', destination: '/admin/shortlist', permanent: false },
      { source: '/submissions', destination: '/admin/submissions', permanent: false },
      { source: '/upload', destination: '/admin/upload', permanent: false },
    ]
  },
}

export default nextConfig
