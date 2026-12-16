# Releases and deployment

The monorepo has two independent delivery paths:

- GitHub Releases contains versioned Trieval Desktop installers.
- Vercel deploys the Next.js application from `apps/web`.

Neither path packages research data, participant source documents, or private
desktop credentials.

## Desktop installer releases

The desktop version must match in `apps/desktop/package.json`,
`apps/desktop/src-tauri/tauri.conf.json`, and
`apps/desktop/src-tauri/Cargo.toml`. The current version is released by running:

```bash
make release-desktop
```

That command refuses a dirty worktree, validates all three version declarations,
creates an annotated `desktop-v<version>` tag, and pushes only that tag. The
`desktop-release.yml` workflow then builds an Apple Silicon DMG and publishes it
to GitHub Releases. Ordinary release builds never include
`TriEval.shared.env` or any other private credential.

For a local macOS package without creating a release:

```bash
make desktop-installer
```

The current public build is not Apple Developer ID signed or notarized. Configure
the Apple certificate, signing password, team identity, and notarization secrets
in GitHub before describing the installer as trusted by Gatekeeper. Do not place
those values in the repository.

## Vercel project

Import `Harsimran-19/trieval` in Vercel and set the project Root Directory to
`apps/web`. The file `apps/web/vercel.json` identifies the project as Next.js.
Vercel project linkage is stored in ignored `.vercel` state rather than Git.

Link an existing Vercel project once, pull its development environment if needed,
and deploy production:

```bash
make vercel-link
make vercel-env
make deploy-web
```

The production project must define at least the Supabase variables used by the
active deployment:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Provider and OCR variables are feature-dependent. The authoritative full list is
in `apps/web/docs/CURRENT_SYSTEM_TECHNICAL_DOCUMENTATION.md` and examples are in
`apps/web/.env.example`. Never commit `.env.local` or `.vercel`.

## Temporary Cloudflare hosting

Since the repository moved to the `Venture-Engineering-Lab-HKU` organization,
Vercel's Hobby plan cannot deploy it. Until that is resolved, the same
`apps/web` server runs on Cloudflare Containers (Workers Paid plan), built by
Cloudflare's Workers Builds from GitHub. The setup, secrets handling and costs
are in `infra/cloudflare/README.md`. It does not change the Vercel project.

## Make targets

Run `make help` for the current command list. The important gates are:

- `make check` validates application code, Rust tests, repository structure, and
  the research catalog/inventory.
- `make build` builds both web and desktop frontends.
- `make desktop-installer` creates a local macOS app and DMG.
- `make release-desktop` creates the release tag that publishes GitHub assets.
- `make deploy-web` performs an explicit Vercel production deployment.
- `make cloudflare-secrets` uploads `apps/web/.env.local` as secrets of the
  temporary Cloudflare copy of the web app.
