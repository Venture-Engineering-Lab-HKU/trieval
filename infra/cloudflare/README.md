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
further hour costs about $0.01. Workers Builds includes 6,000 build minutes a
month on that plan; a build takes about 10. Pricing:
https://developers.cloudflare.com/containers/platform/pricing/

## Configuration and secrets

- Settings stay in the repository: `wrangler.jsonc` (Worker, container, and the
  public `NEXT_PUBLIC_` values that Next.js builds into browser code) and the
  constants at the top of `src/worker.ts` (instance size, idle timeout).
- Secrets come from `apps/web/.env.local`, the file the local app already uses.
  `make cloudflare-secrets` (`deploy.mjs --secrets-only`) uploads them as
  secrets of the `trieval` Worker; it is a quick upload, with no Docker or
  build. The Worker passes them to the app as environment variables, and
  changed secrets restart the container on its next request.
- Never uploaded: `NEXT_PUBLIC_` values (already in the image), `NODE_ENV`,
  `PORT`, `HOSTNAME`, and `EVALUATION_LAB_ENABLED`, which would open a lab
  route that runs paid models without sign-in.
- A secret removed from the file stays on Cloudflare until deleted there
  (`npx wrangler@4 secret delete NAME` in this folder, or the dashboard).

## Deploy with Workers Builds (Cloudflare builds from GitHub)

Cloudflare builds the image on its own machines (4 vCPU, 8 GB) and redeploys
on every push to the production branch. Nothing heavy runs locally. Needs a
Cloudflare account on the Workers Paid plan.

1. Cloudflare dashboard, **Workers & Pages**, **Create application**, then
   import a repository from **GitHub**. Install the Cloudflare Workers & Pages
   GitHub app on `Venture-Engineering-Lab-HKU` if asked (an organization owner
   may have to approve it), and pick `trieval`.
2. Settings for the new project:
   - Project (Worker) name: `trieval` (must match `name` in `wrangler.jsonc`)
   - Production branch: `main`
   - Build command: leave empty
   - Deploy command: `npx wrangler@4 deploy`
   - Root directory (under advanced settings): `infra/cloudflare`
   - Builds for non-production branches: off (saves build minutes; previews
     do not update containers anyway)
   - Optional build watch paths: `apps/web/*` and `infra/cloudflare/*`, so
     research-only commits do not rebuild
3. Save and deploy. The first build takes about 10 minutes; later ones reuse
   cached layers. The Worker's URL is `https://trieval.<subdomain>.workers.dev`.
4. Upload the keys once, from a machine with `apps/web/.env.local`:

   ```bash
   make cloudflare-login     # once: opens the browser to sign in to Cloudflare
   make cloudflare-secrets   # quick upload, no Docker
   ```

Give the container a few minutes after the first deploy before expecting
pages to load. A running container is replaced on its next request after a
deploy, which stops any scoring still running in it.

## Deploy from a local machine instead

`make deploy-cloudflare` builds the image with local Docker and deploys with
the secrets in one step. Cloudflare runs `linux/amd64` images, so on an Apple
Silicon Mac Docker builds under emulation: the first build can take 10 to 20
minutes and uses the machine heavily. The first upload is about 350 MB.

## Check and remove

```bash
make cloudflare-logs      # live logs from the Worker and the app
```

The Cloudflare dashboard shows the Worker under Workers & Pages and the
container under Containers. To remove it, delete the `trieval` Worker there
(or run `npx wrangler@4 delete` in this folder); that also deletes its
container.
