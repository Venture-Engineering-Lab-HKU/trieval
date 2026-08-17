# Direct Vercel deployment runbook

This is the verified deployment procedure for the Trieval web application.
It deploys directly from the local workspace and does not require a Git push or
Git-based Vercel deployment.

## Project and production alias

- Vercel project: `trieval`
- Team: `shawn-wangs-projects-5927ad9b`
- Project ID: `prj_ZuJisHfoFdrLVAIQSO1nEDNDzHSq`
- Production alias: `https://trieval-drab.vercel.app`
- Correct deployment root: `apps/web`

The repository contains both root-level and app-level `.vercel` link state. The
working deployment path is the `apps/web` link. Run Vercel commands from
`apps/web`, not from the repository root.

## Required pre-deployment checks

From the repository root:

```bash
pnpm run check:web
pnpm --dir apps/web exec eslint src
pnpm run build:web
```

The full package lint command may scan stale generated files under
`apps/web/.vercel/output`. Source-only lint avoids treating generated bundles as
application source:

```bash
pnpm --dir apps/web exec eslint src
```

Do not continue if the TypeScript check or production build fails. Existing
source lint warnings may be reported, but source lint must have zero errors.

## Verified deployment sequence

First confirm the Vercel login and linked project:

```bash
cd apps/web
pnpm exec vercel whoami
```

Build a self-contained production artifact. `--standalone` is important for
this pnpm monorepo because it packages traced dependencies into the Vercel
Build Output instead of leaving paths that only exist in the local workspace:

```bash
pnpm exec vercel build --prod --standalone
```

Only after that command succeeds, upload the prebuilt artifact to production:

```bash
pnpm exec vercel deploy --prebuilt --prod --yes
```

This sequence performs the application build locally, then uploads the exact
validated artifact. It avoids an unverified remote build and avoids Git.

## Post-deployment verification

Use the deployment URL printed by the upload command:

```bash
pnpm exec vercel inspect <deployment-url>
pnpm exec vercel curl / --deployment <deployment-url>
```

The expected result is:

- Deployment status: `Ready`
- Target: `production`
- The deployment is aliased to `https://trieval-drab.vercel.app`
- The protected-aware request to `/` returns HTTP `200`

The Vercel dashboard or runtime logs should then be checked for new 5xx errors.

## Deployment that was verified on 2026-08-16

The following direct deployment was successful:

- Deployment ID: `dpl_5r77w74bZzPpTyucJh6F4eeLeZjF`
- Commit metadata: `95256f2d4ea1b2bdd423dfa90d21d30f48264d0e`
- Target: production
- Status: `READY`
- Production alias: `https://trieval-drab.vercel.app`
- Runtime check: `GET /` returned `200`

The upload included the current local submission-group changes. Vercel marked
the upload as `gitDirty: 1` because those changes were intentionally deployed
without committing or pushing them first.

## Paths to avoid

Do not run the following from the repository root for this project:

```bash
pnpm exec vercel build --prod
```

The root `package.json` is the workspace package and does not directly declare
Next.js. Vercel may therefore report:

```text
No Next.js version detected
```

Do not deploy a normal `.vercel/output` artifact generated without
`--standalone`. In this workspace it can reference pnpm-traced dependency files
outside the self-contained upload and fail with an error such as:

```text
File does not exist: apps/web/node_modules/.pnpm/.../context.js
```

That failure occurs before production is updated, but it wastes a deployment
attempt and should be avoided.

Do not use `vercel deploy --prod` from an unverified directory. The root and
app-level links have different build settings, and using the wrong one can
create an error deployment or build the wrong project root.

## Environment and secrets

The Vercel project must contain the production environment variables required by
the web app, including the Supabase URL, publishable/anon key, service-role key,
and the worker control secret where applicable. Never commit `.env.local`,
`.vercel`, or provider credentials.

The local production build loads `apps/web/.env.local`; this is useful for
validation but is not uploaded as source. Vercel runtime values come from the
Vercel project environment configuration.

## Worker relationship

Deploying the web app does not deploy or restart the Linux worker. The worker is
a separate service under `services/agent-worker` and must be restarted or
redeployed separately when its source changes.

In particular, the worker must contain the 202 handling that defers a parent
orchestration job while representation preparation is pending. A successful
Vercel deployment alone cannot update that worker behavior.
