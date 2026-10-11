# Trieval documentation

This is the repository-level documentation entry point. Product-specific design
history remains beside the application it describes, while these guides explain
how the monorepo fits together.

## Product and system guides

- [`../design.md`](../design.md) — earlier web design, required preservation
  philosophy and explicit owner approval before visual changes or restoration.
- [`../apps/web/docs/architecture/README.md`](../apps/web/docs/architecture/README.md)
  — current web implementation contracts, styling and feature responsibility maps.
- [`architecture/repository-inventory/README.md`](architecture/repository-inventory/README.md)
  — complete folder tree, per-file line/byte rankings and current web routes.

- [`product/web-application.md`](product/web-application.md) — hosted product,
  roles, routes, evaluation pipeline, persistence, configuration, and operations.
- [`product/desktop-application.md`](product/desktop-application.md) — local-first
  experiment runner, native execution, SQLite, provider boundaries, blind-review
  protocol, exports, and packaging.
- [`research/README.md`](research/README.md) — experiment history, complete report
  locations, datasets, literature, artifact inventory, and interpretation rules.
- [`architecture/monorepo.md`](architecture/monorepo.md) — repository boundaries
  and dependency direction.
- [`decisions/0001-trieval-monorepo.md`](decisions/0001-trieval-monorepo.md) — the
  accepted monorepo and Trieval naming decision.
- [`operations/releases-and-deployment.md`](operations/releases-and-deployment.md)
  — desktop installers, GitHub Releases, Vercel deployment, and Make targets.

## Detailed application documentation

The web application's historical plans, technical documentation, runbooks, and
test checklists live in [`../apps/web/docs`](../apps/web/docs). The desktop
application's implementation-level documentation lives in
[`../apps/desktop`](../apps/desktop), especially `architecture.md`,
`design.md`, and `plan.md`.

Archived notes recovered from the older VC Deck workspace are retained under
[`archive/legacy-vcdeck`](archive/legacy-vcdeck). They are provenance, not the
current product specification.
