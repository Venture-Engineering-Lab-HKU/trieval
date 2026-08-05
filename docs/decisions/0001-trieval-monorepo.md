# ADR 0001: Establish the Trieval monorepo

- Status: Accepted
- Date: 2026-08-05

## Decision

Use one repository named `trieval` for product code, services, shared contracts,
infrastructure definitions, research pipelines, and data manifests. Keep the web
and desktop applications independently deployable.

Preserve the existing web repository history as the monorepo history. Import the
previously unversioned desktop source as a clearly identified snapshot. Perform
the migration in a parallel staging repository and retain the original folders
until validation and explicit cutover.

Use `Trieval` for the entity and human-facing name, and `trieval` for repository,
package, and filesystem slugs.

## Consequences

- Product changes can coordinate contract updates in one review.
- The desktop app does not inherit Supabase or web-only product scope.
- Research scripts require explicit dependencies and portable data roots.
- Large or sensitive datasets remain outside Git even when stored locally under
  the repository's ignored `data` lifecycle folders.
- Deployed identifiers containing `vcdeck` remain temporarily supported until a
  separately validated operational cutover.
