# Temporary Cloudflare hosting

Vercel's Hobby plan cannot deploy Trieval since the repository moved to the
private `Venture-Engineering-Lab-HKU` organization. This folder runs the same
web app (`apps/web`) on Cloudflare until that is sorted out. The Vercel setup
is unchanged.

## How it works

- `Dockerfile` builds `apps/web` into one image that runs `next start`, the
  same Node server as `pnpm start`. Nothing in the app changes: slide images
  (`@napi-rs/canvas`), PDF reading and background scoring (`after()`) work as
  they do locally.
- `src/worker.ts` is the Cloudflare entry point. It sends every request to one
  Durable Object, which keeps one container running and passes requests to it.
  The container stops 30 minutes after the last request and starts again on
  the next one (a cold start takes a few seconds, longer just after a deploy).
- Plain Cloudflare Workers (OpenNext or vinext) cannot run Trieval as it is:
  background work stops 30 seconds after a response while scoring a deck can
  take minutes, the free plan allows 10 ms of CPU per request, and the native
  slide renderer cannot run there.

## Cost

Containers need the Workers Paid plan: $5 a month, including 25 GiB-hours of
memory and 375 vCPU-minutes. The app uses the `basic` instance (1 GiB, 1/4
vCPU), so the included memory covers about 25 hours of uptime a month; each
further hour costs about $0.01. Pricing:
https://developers.cloudflare.com/containers/platform/pricing/

## Configuration and secrets

- Settings stay in the repository: `wrangler.jsonc` (Worker and container) and
  the constants at the top of `src/worker.ts` (instance size, idle timeout).
- Secrets come from `apps/web/.env.local`, the file the local app already uses.
  `make deploy-cloudflare` (`deploy.mjs`) uploads every value in it as a
  Cloudflare secret with the deploy, and the Worker passes them to the app as
  environment variables. Changed secrets restart the container on its next
  request. A secret removed from the file stays on Cloudflare until deleted
  there (`npx wrangler@4 secret delete NAME` in this folder).
- Next.js builds the `NEXT_PUBLIC_` values into browser code, so the deploy
  first copies only those lines to `apps/web/.env.production.local` (ignored by
  Git) for the image build. No other value enters the image.

## Deploy

Needs Node 22, Docker Desktop running, and a Cloudflare account on the Workers
Paid plan. From the repository root:

```bash
make cloudflare-login     # once: opens the browser to sign in to Cloudflare
make deploy-cloudflare    # builds the image, uploads it and the secrets, deploys
```

Cloudflare runs `linux/amd64` images, so on an Apple Silicon Mac Docker
builds under emulation: the first build can take 10 to 20 minutes (turn on
"Use Rosetta for x86_64/amd64 emulation" in Docker Desktop's settings to speed
it up). Later builds reuse cached layers. The first upload is about 350 MB. Wrangler
prints the URL (`https://trieval.<your-subdomain>.workers.dev`). Give the
container a few minutes after the first deploy before expecting pages to load.

Run `make deploy-cloudflare` again after merging changes to redeploy. A
running container is replaced on its next request after a deploy, which stops
any scoring still running in it.

## Check and remove

```bash
make cloudflare-logs      # live logs from the Worker and the app
```

The Cloudflare dashboard shows the Worker under Workers & Pages and the
container under Containers. To remove it, delete the `trieval` Worker there
(or run `npx wrangler@4 delete` in this folder); that also deletes its
container.
