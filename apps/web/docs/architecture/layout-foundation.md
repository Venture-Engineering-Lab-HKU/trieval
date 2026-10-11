# Shared navigation, layout and interaction foundation

Historical implementation record, not owner-approved visual direction. The
owner rejected the resulting design, including the replacement global sidebar.
[design.md](../../../../design.md) governs future preservation and approval;
the visual changes described below must not be inferred to have been accepted.

This is the seventh structure/contract-preserving implementation slice. It adds
one application shell and navigation model, shared page framing/header/state
primitives, defined design tokens, and an owned native-dialog lifecycle. It does
not complete the website-wide page-pattern migration or certify production or
competition readiness.

The subsequent [team-workspace pattern slice](team-workspace-patterns.md) adopts
seven page entries, interior states/field primitives and the team creation dialog.
Its map records the newer verification totals and remaining legacy controls;
the counts below are the foundation slice's original handoff, not current totals.
The later [report/detail reading-pattern slice](report-detail-patterns.md)
adopts four detail interiors, inherited lab-reader changes and the judge-profile
dialog; its handoff records that slice's combined verification totals.
The subsequent [review/comparison-pattern slice](review-workflow-patterns.md)
adopts four more interiors and native review/result/PDF dialogs; it records the
current verification totals and remaining workflow/runtime limits.

The [44-route coverage map](layout-route-coverage.md) records every page entry,
its contextual destination, mobile-footer eligibility and remaining interior
pattern work. All 44 page entries and 79 API handler files remain. No URL, route
gate, server authorization, schema, scoring, provider routing, evaluation job or
storage contract was changed by this foundation slice.

## Responsibility owners

Paths in this table are relative to `apps/web/src`.

| Owner | Responsibility | Not responsible for |
|---|---|---|
| `app/globals.css` | Web token definitions, shell geometry, shared layout classes, focus/reduced-motion rules | Business status mapping, access rules or a second package-level theme |
| `lib/workspace/navigation/model.ts` | Destinations, groups, active-path aliases, actor visibility, contextual footer/creation policy | Server authorization or inferred role upgrades |
| `lib/workspace/navigation/client.ts` | Injected parallel capability reads and sign-out boundary | SDK initialization or view rendering |
| `lib/workspace/navigation/browser-client.ts` | Existing authenticated HTTP and Supabase sign-out binding | Business database queries or a new session system |
| `components/layout/use-navigation.ts` | Auth/route composition, capability state/retry, stale-actor protection, drawer transitions, prefetch/sign-out commands | Presentation or feature persistence |
| `components/layout/navigation.tsx` | Rail, drawer, header and mobile-navigation views from the same model | SDK calls, independent link registries or authorization |
| `components/layout/app-shell.tsx` | Single root `main`, skip link, shell offsets; existing auth/toast/service-worker composition | Feature-page headings or duplicated providers |
| `components/layout/page-frame.tsx` | Named widths, gutters and compatibility width adapters | A second `main` or feature state |
| `components/layout/page-header.tsx` | Page heading, description, contextual actions and optional supporting content | Statistics calculation or data loading |
| `components/layout/page-state.tsx` | Distinct caller-supplied empty/no-matches/unavailable/error/forbidden states | Converting a failed read to an empty result |
| `components/ui/dialog.tsx`, `dialog-lifecycle.ts` | Named native modality, cancellation/backdrop policy, balanced scroll locks and focus restoration | Mutation completion, unsaved-change policy or job cancellation |

Existing public feature shells and hero exports remain compatibility adapters:
settings, analytics, admin operations, team management and submissions delegate
to `PageFrame`/`PageHeader`. `UserPageHeader` also delegates; its statistics remain
feature-owned. Old callers do not need import-path or prop changes. No duplicate
application or package-level design-system implementation was introduced.

## Navigation and access compatibility

The platform-navigation predicate remains exactly the former UI predicate:
`role` is `super_admin` or `admin`, or `roles` contains `super_admin`. It does not
substitute `isAdminTier` (which includes `team_admin`), interpret `active_role` as
a new grant, or widen a role gate. Navigation depends on a known user and profile.
Missing profiles get no protected destinations; account sign-out stays reachable
and profile errors offer the existing refresh command. This is UI visibility,
not proof of resource authorization.

Personal destinations are grouped as Work and Configure. Administration has
Operations, Assessment, Configuration, Research and Diagnostics. All former
primary URLs remain reachable. New submission is a contextual action rather
than a separate primary destination. Labs remain admin destinations; their
production API guards have not been changed or certified.

Review requests still depend on managed active cohorts **or** pending requests,
read concurrently from the existing endpoints:

- `/api/cohorts?status=active`
- `/api/human-assignment-requests?status=pending`

Positive evidence from one successful response survives a non-OK/invalid-JSON/
malformed-envelope response from the other. The documented array fields are
validated without changing valid wire contracts. Failures are now reported as
navigation unavailability with a retry, not described as an access denial or
fabricated empty capability.
A rejected request remains a rejected client operation. Controller cleanup and
actor-keyed evidence prevent a previous user's response from exposing a link to
the next user. These reads do not grant server capabilities.

Path matching is boundary-aware. Legacy team-submission URLs select Submissions;
cohort-scoped `/user/teams/[id]/...` URLs select Teams. Admin deck results,
assignment and upload URLs select Submissions. The admin root is a redirect, not
a new dashboard. Public landing/login/signup keep no global navigation. The
assistant playground remains under Templates, not a new primary navigation item.
The earlier auth-prefix behavior is retained.

## Geometry and token contract

| Foundation | Defined behavior |
|---|---|
| Global navigation | 240px fixed rail at 1280px and above; drawer below 1280px, including small-screen administration |
| Mobile personal navigation | Workspace, Submissions, My reviews and More below 768px; none for platform actors/public/unknown contexts |
| Contextual work | Creation, template editing/playground and review detail omit the second fixed global footer; drawer/account controls remain |
| Gutters | 16px below 640px, 24px from 640px, 32px from 1280px |
| Header | 64px below 640px; 72px above; public shell has no header offset |
| Named width caps | Form 480px, reading 880px, standard 1280px, editor 1440px, wide 1600px; `full` has no cap |
| Mobile footer reservation | 76px plus safe-area inset, only when the actual shell renders mobile navigation |
| Typography | Defined local system sans/mono stacks; no undefined Geist/Wise variable or font download |
| Shared controls/panels | 12px control radius, 24px panel radius; semantic foreground/surface/status/focus tokens |
| Feedback/interaction | Visible opaque focus ring for migrated buttons/inputs, global focus outline, reduced-motion override, explicit caller-owned state |

Legacy recognized width props map to named caps; unknown overrides remain
supported while their callers migrate. This is an intentional width/visual change,
not exact markup parity with the old shells. Typography defaults to normal-weight
body text; headings still express hierarchy. The existing brand palette remains.
The light theme is the supported foundation; retained `.dark` values and legacy
dark variants are not a certified dark mode. The toaster defaults to light and
has a named DOM layer, without introducing a theme provider.

AppShell is the only intrinsic `main` in web source. Nested page/shell `main` tags
became non-landmark wrappers without changing their data or action content. Auth
form surfaces now own their page `h1`; the desktop marketing title is an `h2`.
The loader announces its real loading label once.

Profile/playground heights use shell content-height tokens instead of hardcoded
header/footer deductions. Review detail retains its own save/submit footer with
safe-area spacing in this foundation handoff; the later review slice replaces
that local sticky footer with a wrapping form action group. Wizard columns stack
until 1536px and use shrinkable tracks.
Reviewer assignment also stacks until 1536px, with pane-local container queries
for its reviewer cards and action row. Comparison metadata columns and their
stacked labels switch together at 1536px: at 1280px, after the rail/padding/fixed
columns/gaps, the former name track would have only 42px. These are source/CSS
budget checks, not a browser measurement of every page's intrinsic content.

## Dialog adoption and constraints

Owners conditionally mount `Dialog`. It calls native `showModal()` instead of
rendering an `open` attribute that would create a non-modal dialog. Modern-browser
native modality supplies the top layer, background inertness and focus containment.
The lifecycle helper balances body scroll locks, including nested owners, closes
on cleanup and restores a still-connected focus target. Show failures release the
acquired lock and are not silently reported as success.

Escape is prevented and routed through the owner's close command only when
dismissible. Backdrop dismissal is opt-in and uses outside-dialog coordinates,
not clicks on internal padding. Busy evaluation progress preserves `canClose`
for both Escape and its close affordance. The helper does not invent a cancellation
request or change mutation/job behavior.

Migrated consumers:

- Global navigation drawer.
- Shared submission modal and version drawer, including personal/team/admin
  version, setup, progress, raw-data, source-material and re-evaluation surfaces.
- Profile create/delete/judge-selection dialogs through `ProfileModal`, with
  unique title/description IDs.
- Comparison add-PDF/export/judge-panel dialogs through the existing `ModalShell`.
- Subsequently, the personal team-creation dialog through its team-feature owner.

Existing inner feature styling is retained. Native centering now owns placement;
legacy submission `alignClassName` is retained on the content adapter, not a
promise of the former bottom-sheet placement.

Do not migrate a body-ported popup blindly: native background inertness can make
a Radix/select portal outside the dialog unreachable. Migrated consumers were
traced for that dependency; they do not currently use such a select portal.
Future portal consumers must use a dialog-owned portal container and regression
coverage. Native top-layer dialogs also sit above ordinary DOM toasts regardless
of toast z-index; dialog-critical feedback must remain inline. No browser focus,
portal, screen-reader or responsive acceptance is claimed from offline doubles.

## Offline verification at this slice's handoff

Run from `apps/web` using the existing installed dependencies:

```sh
node --test scripts/layout-foundation.test.mjs
node --test scripts/layout-foundation.test.mjs scripts/admin-results.test.mjs scripts/comparison-workflow.test.mjs scripts/report-read-adapters.test.mjs scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:layout` exposes the new suite. It covers every page's shell mapping, all six
role categories/mixed roles, unknown profiles, capability failures/retry/actor
changes, drawer route/media cleanup, real static navigation/header/state markup,
the root-only landmark AST scan, dialog cleanup/cancellation guards and unique
IDs. It also compiles the real stylesheet with installed Tailwind/animation CSS,
including the assignment container-query utilities, and checks declared flat
text/status color-pair contrast and absence of business SDKs in presentational
owners. The route matrix itself is checked against source and navigation policy.

The profile-editor dialog assertion was updated to test native `dialog` naming
instead of an explicit `role` on a generic wrapper. Historical exact-render parity
reports in earlier slice documents describe their original handoffs; deliberate
shared-shell/token/dialog markup changes are not claimed to retain that markup.

Verified handoff results:

- Foundation suite: 54 passed. All seven restructuring/foundation suites: 321
  passed. Existing assistant guardrails: 11 passed separately, for **332 offline
  tests** in total, with no failures or skipped tests.
- TypeScript and actual Tailwind/animation CSS compilation passed. Full web lint:
  zero errors and the same 11 pre-existing warnings. The assistant suite retains
  its pre-existing Node module-type warning.
- Root structure and tracked/new-file whitespace checks passed. The source
  import scan includes all 383 current TS/TSX modules, including untracked files:
  no unresolved literal local imports, runtime import cycles, numbered source
  copies or empty source directories. All 44 pages and 79 handler files remain.
- Route-matrix rows match the filesystem and actor/contextual navigation policy;
  the intrinsic-main AST scan finds exactly the root shell owner.

Tests use injected HTTP/SDK boundaries, actual React static rendering,
deterministic hook doubles and explicit fake dialog objects. They do not execute React's
concurrent scheduler or real browser focus/inert/layout behavior. No browser,
development server, live provider/database/storage, build or deployment is used.
No credential, dependency, lockfile or cloud setup configuration is changed.

## Remaining migration and production work

- The route matrix distinguishes shared framing from legacy interiors. Team
  workspaces and four report/detail reading interiors are adopted in the linked
  slices. Human-review requests, comparison-group detail, wizard/creation/setup
  forms, settings controls and admin team-management interiors still remain.
- Inner loading skeletons, other feature panels/status pills/charts, manual form controls,
  filter toolbars and field help/error association still contain local visual
  conventions. Shared primitives are available; all consumers are not converted.
- Comparison creation/historical deck drawer, Drive/review-request dialogs and
  Scout overlays still have feature-owned overlay behavior. The shared source
  preview and evaluation judge profile now use the common native-dialog owner;
  browser stacking, focus and embedded-media acceptance remain unverified.
- Table/carousel scrolling and viewport-based nested grids still need domain-by-
  domain containment checks. Existing nested link/button markup in some feature
  actions also remains; global navigation itself uses semantic links/buttons.
- Generic page states do not repair historical partial reads, ignored SDK errors
  or misleading empty states in other features. Team-workspace reads now have
  explicit failure/partial-result/cache ownership; the earlier domain slices
  document remaining risks outside that owner.
- AuthProvider's asynchronous profile lifecycle and the SDK's returned sign-out
  error handling remain unchanged. Navigation's capability-response guard does
  not repair unrelated auth/profile loading races or certify sign-out success.
- Real access/RLS, storage availability, provider selection/quality, build/hosting
  behavior and durable job completion remain unverified. Job/retry semantics,
  immutable execution snapshots, diagnostic production guards, report provenance,
  export security and policy/schema/storage changes require separate scope.

Continue with page-by-page/domain-by-domain pattern adoption using the coverage
map and the existing domain boundaries. Phase 3 is still in progress; this is an
implemented shared foundation, not whole-site consistency or release acceptance.
