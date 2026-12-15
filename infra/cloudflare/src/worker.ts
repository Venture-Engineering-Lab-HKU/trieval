// Cloudflare entry point for Trieval. Every request goes to one Durable
// Object, which keeps one container running the unchanged Next.js server
// (see ../Dockerfile) and passes the request to it.

import { DurableObject } from 'cloudflare:workers'

// The port `next start` listens on inside the container (see ../Dockerfile).
const PORT = 8080
// How long the container keeps running after the last request. Scoring runs in
// the background after the upload request has answered, so this must outlast
// the longest evaluation; 30 minutes leaves a wide margin.
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000
// How long to wait for a cold container to start answering.
const STARTUP_TIMEOUT_MS = 120 * 1000
// Every request shares this one container.
const INSTANCE_NAME = 'trieval'
// 1/4 vCPU and 1 GiB of memory. Use 'standard-1' (1/2 vCPU, 4 GiB) if pages
// feel slow or large decks run out of memory.
const INSTANCE_TYPE = 'basic'

interface Env {
  TRIEVAL_APP: DurableObjectNamespace<TrievalApp>
  // The Worker's secrets (apps/web/.env.local values), passed to the app.
  [name: string]: unknown
}

/** The Worker's string values (its secrets and vars), which become the app's environment. */
function appEnvironment(env: Env): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [name, value] of Object.entries(env)) {
    if (typeof value === 'string') values[name] = value
  }
  return values
}

/** A short fingerprint of the environment, so new secrets restart the app. */
async function environmentHash(values: Record<string, string>): Promise<string> {
  const text = JSON.stringify(Object.keys(values).sort().map(name => [name, values[name]]))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export class TrievalApp extends DurableObject<Env> {
  private starting: Promise<void> | undefined

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const container = ctx.container
    if (container?.running) {
      // After a restart of this object, keep the running container's timeout.
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS))
    }
  }

  async fetch(request: Request): Promise<Response> {
    this.starting ??= this.ensureStarted().finally(() => {
      this.starting = undefined
    })
    await this.starting

    const publicUrl = new URL(request.url)
    const url = new URL(request.url)
    url.protocol = 'http:'
    url.host = 'container'
    const forwarded = new Request(url, request)
    forwarded.headers.delete('host')
    // Next.js checks Server Action requests against the public host.
    forwarded.headers.set('x-forwarded-host', publicUrl.host)
    forwarded.headers.set('x-forwarded-proto', publicUrl.protocol.replace(':', ''))
    return this.ctx.container!.getTcpPort(PORT).fetch(forwarded)
  }

  private async ensureStarted(): Promise<void> {
    const container = this.ctx.container
    if (!container) throw new Error('No container is configured for this Durable Object')

    const image = container.images.base
    const env = appEnvironment(this.env)
    const hash = await environmentHash(env)
    if (container.running) {
      const info = await container.inspect()
      // An empty image means the container is still starting.
      const outdated = info && info.image && (info.image !== image || info.labels.env !== hash)
      if (outdated) {
        // A new deploy or new secrets since this container started: restart it with them.
        await container.destroy('New image or secrets')
      }
    }
    if (!container.running) {
      container.start({ image, instance: INSTANCE_TYPE, env, enableInternet: true, labels: { env: hash } })
    }
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)

    // `running` only means startup was requested: wait until the server answers.
    const port = container.getTcpPort(PORT)
    const deadline = Date.now() + STARTUP_TIMEOUT_MS
    while (Date.now() < deadline) {
      try {
        const response = await port.fetch('http://container/robots.txt', { signal: AbortSignal.timeout(2000) })
        await response.body?.cancel()
        return
      } catch {
        // Not listening yet.
      }
      await scheduler.wait(250)
    }
    throw new Error(`Trieval did not start within ${STARTUP_TIMEOUT_MS / 1000} seconds`)
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const app = env.TRIEVAL_APP.get(env.TRIEVAL_APP.idFromName(INSTANCE_NAME))
    return app.fetch(request)
  },
} satisfies ExportedHandler<Env>
