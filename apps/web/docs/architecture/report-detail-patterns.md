# Report/detail reading patterns

This ninth Phase 3 slice completes the bounded reading-page migration below,
not whole-site restructuring or production acceptance. Creation/setup/progress
forms, orchestration and server authorization remain with their existing owners.
No browser or live services were used.

The subsequent [review/comparison-pattern slice](review-workflow-patterns.md)
migrates the separate comparison reader and review interiors. Its map records
newer verification totals; the scope and totals below describe this ninth slice.

## Routes and consumers

| Route | Reading pattern | Preserved boundary |
|---|---|---|
| `/user/submissions/[id]` | Wide PageFrame, shared reading header, interior report/version states | Personal authentication/redirect, local drafts, commands and job lifecycle |
| `/user/team-submissions/[deckId]` | Same frame/header/reader | Standalone role list, selected-material reviewer scope and export |
| `/user/teams/[id]/submissions/[deckId]` | Same frame; scoped header, summary and reader | Broader role list, route cohort and provider-derived `can_manage` |
| `/admin/decks/[id]/results` | Same frame, admin header/recovery states and reader | Super-admin gate, historical report set, assignment predicates, admin commands/export |
| `/admin/gemini-pdf-lab` | Inherited shared report-reader changes only | Diagnostic framing, provider/execution configuration and lab policy unchanged |

All 44 page entries and 79 API handlers remain. Comparison-group detail has a
separate reader and is **not** included. Shared submission modal/drawer surfaces
and close controls also reach existing creation/progress/comparison consumers;
their content, callbacks and dismissal policies are retained.

## Ownership

Source paths are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `components/submissions/report-page-header.tsx` | PageHeader adapter, back link, one h1, metadata/actions and status tones; no access/command policy |
| `components/submissions/submission-reading-header.tsx` | Shared personal/standalone action view; caller-provided labels, identities and callbacks |
| `components/submissions/team-submission-headers.tsx` | Intentional standalone/scoped differences, management predicates and summaries |
| `components/submissions/team-submission-detail-screen.tsx` | Access/loading/unavailable root states and common wide frame |
| `components/submissions/team-submission-workspace.tsx` | Existing forms/tasks and selected report/source/version/raw-data composition |
| `components/admin/results/{admin-results-header,admin-results-screen,raw-data-modal}.tsx` | Admin actions/recovery and unchanged raw-data contract |
| `components/evaluation/evaluation-results-view.tsx` | Report/rubric selection, scores, evidence/text and comparison disclosure/matrix |
| `components/evaluation/judge-profile-dialog.tsx` | Controlled native Dialog, profile-display fallbacks and description list |
| `components/submissions/submission-detail.tsx` | Compatible workspace/modal/drawer/pill/footer exports using shared primitives |
| `components/submissions/submission-report-workspace.tsx` | Compatible report/evidence exports, version rail, source preview and personal/standalone raw-data view |
| `components/ui/badge.tsx` | Existing outline variant now uses global border/card/text tokens; API/dimensions unchanged |

Report helpers stay in `lib/evaluation/reports`; team transport/controller stay
in `lib/workspace/submissions`, admin transport/controller/export stay in
`lib/evaluation/admin-results`. Personal commands remain local: this is **not**
an extraction or merger of its job/upload workflow. No provider, API, database,
storage, dependency, lockfile or cloud setup configuration changed.

## Reading and interaction changes

- Four detail pages adopt the named wide frame, common heading hierarchy,
  semantic surfaces/status colors and existing radius tokens. Both team contexts
  use the wide loading skeleton. Unavailable root reads are not labeled successful
  empty states or asserted 404s.
- Desktop/mobile action copies become one wrapping group. Personal/standalone
  raw data/export and scoped manager removal are available on smaller screens
  too: an intentional affordance change, not a broader grant. Personal status
  remains formatted; standalone/admin status labels remain raw.
- Report/rubric/version choices use named groups and common `aria-pressed`
  buttons, not ARIA tabs requiring a new arrow-key model. Identity callbacks,
  controlled/internal choice, first-report fallback and rubric fallback/reset
  are unchanged.
- Rubrics follow container width instead of a fixed five-card calculation and
  viewport-width carousel. Feedback/evidence stack before expanding; sidebar
  layouts start later to account for the rail. Long names wrap. Report mode and
  rubric counts no longer disappear from the small-screen metric strip.
- Comparison uses native details/summary at all widths, omitted when all reports
  lack rubrics. Its matrix has a caption, row/column headers and a named focusable
  local scrolling region. First-rubric union and **raw**, not normalized,
  averages/spread remain: mixed 10/100 scales are an existing interpretation risk.
- Judge profile uses the common native Dialog lifecycle. Role, vote/decision and
  zero-year omission remain. Source/version/raw-data overlays keep dismissal
  policy, including locked progress. Raw payloads retain distinct serializers.
- Source preview keeps CORS fetch with omitted credentials, provider URL builders,
  PDF/image/direct-video handling and original-source fallback. Failed blob fetch
  announces that fallback. An abort guard after blob consumption prevents a
  closed/replaced preview creating a leaked URL; ready URLs are revoked on
  cleanup. Media canvases remain intentionally dark; surrounding surfaces theme.

## Preserved application contracts

No client role list was widened or merged. Scoped header management remains
`can_manage`-gated; human-only versions show disabled awaiting-review rather
than AI run. Starting/evaluating/removing guards remain. Scoped raw/export and
standalone removal stay absent. The **legacy scoped drawer removal callback is
still supplied for non-managers**, independently of its header gate: unchanged
DELETE checks remain authoritative. Resolving that discrepancy needs a separate
resource-policy decision, not an inferred permission change during styling.

Personal/team upload paths/types/fields, three-judge validation, mode/depth/notes,
same-job retry, 2.5-second polling, terminal refreshes and CSV bytes remain.
Admin generate/resume/re-evaluate payloads, assignment counts/failures (including
human entries), provider fallback, profiles, 3-second polling, delayed refresh,
historical assembly and CSV remain. Header callbacks invoke those owners only.

## Offline verification

Run from `apps/web` with installed dependencies:

```sh
node --test scripts/report-detail-patterns.test.mjs scripts/team-workspace-patterns.test.mjs scripts/layout-foundation.test.mjs scripts/admin-results.test.mjs scripts/comparison-workflow.test.mjs scripts/report-read-adapters.test.mjs scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:report-detail` adds 54 checks for actual React static headings/semantics,
distinct actions/manager/status/busy predicates, selection/profile callbacks and
fallbacks, empty/zero/unknown results, raw mixed-scale matrix values, native
dialog markup, version selection/removal, clipboard bytes and preview fetch/
cleanup/error/late-response behavior. Installed Tailwind/animation CSS compiles
the actual container grids; source scans check adoption and explicit role lists.

Handoff: **449 tests across nine suites plus 11 assistant checks = 460 offline
tests**, no failures/skips. TypeScript, CSS, structure, tracked/new-file whitespace
and local import/cycle checks pass. Lint has zero errors and the same 11 existing
warnings; assistant checks keep their existing Node module-type warning.
Inventory: **400 TS/TSX modules**, no unresolved literal local imports, runtime
cycles, numbered source copies or empty source directories. A one-off pre-slice
source comparison checks personal commands/hooks and local form/task declarations,
URL builders, raw payload and report-selection/summary calculations.

Onboarding/runtime guidance was used to reuse offline dependencies; no environment
reconfiguration, browser, dev server, services, build or deployment was performed.
SSR and hook doubles do not certify browser layout/focus/inert/modal/iframe
behavior, concurrent React lifecycle or live RLS.

## Remaining production acceptance

- Review-request/review/comparison interiors were subsequently migrated in the
  [tenth slice](review-workflow-patterns.md). Wizard/creation/setup forms, settings
  controls and other legacy panels still need pattern work; see the
  [all-route coverage map](layout-route-coverage.md). This is not site completion.
- Admin ignored non-root SDK errors, partial hydration and failure ambiguity remain.
  Framing cannot make an unavailable historical read complete. Detail read/job
  lifecycles and auth/actor races need separate reliability acceptance.
- Clipboard denial/unavailability lacks dedicated feedback. Partial upload/metadata
  writes, delayed refresh cleanup, exceptional export cleanup and durable job/
  idempotency limitations remain in the [team-detail](submission-detail-responsibilities.md)
  and [admin-results](admin-results-responsibilities.md) maps.
- Historical scoring/evidence, mixed-scale interpretation, source URL/provider
  safety and live access/data provenance need separate acceptance; no normalization
  or security certification is implied.
- Keyboard/screen-reader/mobile layout, modal stacking, embedded media and
  competition build/deployment acceptance remain unverified until authorized.
