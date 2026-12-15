var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/worker.ts
import { DurableObject } from "cloudflare:workers";
var PORT = 8080;
var INACTIVITY_TIMEOUT_MS = 30 * 60 * 1e3;
var STARTUP_TIMEOUT_MS = 120 * 1e3;
var INSTANCE_NAME = "trieval";
var INSTANCE_TYPE = "basic";
function appEnvironment(env) {
  const values = {};
  for (const [name, value] of Object.entries(env)) {
    if (typeof value === "string") values[name] = value;
  }
  return values;
}
__name(appEnvironment, "appEnvironment");
async function environmentHash(values) {
  const text = JSON.stringify(Object.keys(values).sort().map((name) => [name, values[name]]));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(environmentHash, "environmentHash");
var TrievalApp = class extends DurableObject {
  static {
    __name(this, "TrievalApp");
  }
  starting;
  constructor(ctx, env) {
    super(ctx, env);
    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
    }
  }
  async fetch(request) {
    this.starting ??= this.ensureStarted().finally(() => {
      this.starting = void 0;
    });
    await this.starting;
    const publicUrl = new URL(request.url);
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    forwarded.headers.set("x-forwarded-host", publicUrl.host);
    forwarded.headers.set("x-forwarded-proto", publicUrl.protocol.replace(":", ""));
    return this.ctx.container.getTcpPort(PORT).fetch(forwarded);
  }
  async ensureStarted() {
    const container = this.ctx.container;
    if (!container) throw new Error("No container is configured for this Durable Object");
    const image = container.images.base;
    const env = appEnvironment(this.env);
    const hash = await environmentHash(env);
    if (container.running) {
      const info = await container.inspect();
      const outdated = info && info.image && (info.image !== image || info.labels.env !== hash);
      if (outdated) {
        await container.destroy("New image or secrets");
      }
    }
    if (!container.running) {
      container.start({ image, instance: INSTANCE_TYPE, env, enableInternet: true, labels: { env: hash } });
    }
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    const port = container.getTcpPort(PORT);
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      try {
        const response = await port.fetch("http://container/robots.txt", { signal: AbortSignal.timeout(2e3) });
        await response.body?.cancel();
        return;
      } catch {
      }
      await scheduler.wait(250);
    }
    throw new Error(`Trieval did not start within ${STARTUP_TIMEOUT_MS / 1e3} seconds`);
  }
};
var worker_default = {
  async fetch(request, env) {
    const app = env.TRIEVAL_APP.get(env.TRIEVAL_APP.idFromName(INSTANCE_NAME));
    return app.fetch(request);
  }
};
export {
  TrievalApp,
  worker_default as default
};
//# sourceMappingURL=worker.js.map
