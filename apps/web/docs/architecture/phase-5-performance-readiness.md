# Phase 5: production build and performance readiness

The owner selected this next-phase focus. Its finite source checklist is complete:
deferred plotting payloads, independent analytics reads, and repeatable offline
release checks. This is not a deployed-release or browser-performance sign-off.
Migration 50 is now owner-confirmed applied, not independently verified here;
migration 49 and agent work remain paused. Follow-on [workspace write reliability](workspace-write-reliability.md)
closes the active non-agent write/coverage gaps and requires new migration 51
before its callers are deployed. Verification and byte measurements below are
historical Phase 5 evidence, not assertions that the later rollout has happened.

## Implemented boundaries

- All five chart-owning surfaces separate their plot modules from their data
  tables: platform analytics, team analysis, research catalog, comparison groups
  and comparison reviewer drawers. `ui/deferred-chart.tsx` loads the optional
  visual after client mount, reserves its original height, and provides local
  chunk/render failure recovery. Loading and recovery remain accessible; only
  the duplicate visual is hidden from assistive technology. Plot accessibility
  layers are disabled in favor of the unchanged native data tables.
- Each feature retains its data projection, values, score axes, caps, colour
  distinctions, tooltips, empty states and table owner. A chart retry creates a
  fresh lazy identity, not another database read or AI request. No new library or
  hosted service was added. Charts load when rendered, not only on viewport entry.
- Admin analytics resolves ownership before queries. Its five scoped count reads
  run together; reviewer/legacy/name/activity reads run together after report IDs
  exist. Compact output and existing query scopes/sample caps are preserved.
  Any required source failure still returns 503, not a partial success. Already
  started parallel reads are not cancelled when a sibling fails. These are
  independent database reads, not one transactionally isolated snapshot.
- `npm run verify:release` uses Next's production environment-file precedence,
  checks required input presence and obvious privileged-public-key mistakes,
  then runs regressions, TypeScript, lint, source/structure/whitespace checks and
  the production build. It preserves failure status and stops on failed checks.
  Configuration safety checks do not establish valid credentials or live access.

## Measured compiler output

Before/after gzip KiB of compiled route JS, including ancestor layouts and
deduplicating shared assets per route:

| Route | Before | After |
|---|---:|---:|
| `/admin/analytics` | 328.5 | 213.4 |
| `/admin/comparison-groups/[id]` | 338.4 | 223.2 |
| `/admin/experiments` | 330.0 | 216.0 |
| `/user/teams/[id]/analysis` | 320.1 | 212.1 |

`npm run measure:client-bundles` reproduces the current measurement from emitted
assets. Gzip is calculated per asset; CSS, async chunks, prefetch, server output
and network timings are excluded. Chart code remains an eventual download for
populated charts. These are compilation-stage byte measurements, not measured
LCP/INP, total-session byte savings or proof of a completed build.

## Verification and deferred acceptance

`npm run test:phase5` combines the prior 2,125 tests with 48 performance/release
cases. Tests exercise actual source, real React SSR/lazy loading and explicit
hook/SDK scheduling doubles; they do not certify browser/concurrent React
scheduling. TypeScript, lint (zero errors, nine existing warnings), source,
structure and whitespace checks pass. For this workspace's existing isolated
PGlite test installation, retain the documented `PROFILE_SQL_TEST_MODULE` override
from [manual profile verification](manual-profile-transactions.md).

Production compilation and type checking pass, but page-data collection stops
with `supabaseUrl is required`: this cloud workspace has neither required public
Supabase variable nor environment files. Only the names `NEXT_PUBLIC_SUPABASE_URL`
and `NEXT_PUBLIC_SUPABASE_ANON_KEY` were added to the cloud configuration draft;
no values were copied, applied or published. Supply them securely in environment
settings, save and publish, then rerun `npm run verify:release`. This does not
establish a defect in the separately configured Vercel deployment.

No browser, server, live database/provider request, migration, deployment, commit
or PR was performed. No agent, auth/cache, manual profile persistence, existing
migration, dependency pin or lockfile changed in this phase. Scientific metric
policy, live security/provider acceptance, crash-durable LangGraph execution and
browser/release acceptance remain separate; this work does not close them.
