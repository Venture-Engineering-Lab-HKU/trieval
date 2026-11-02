# Dashboard workspace ownership and patterns

## Scout reply correction — 1 November 2026

`components/assistant/assistant-message-content.tsx` now owns formatted assistant
text inside the shared Scout bubble. `react-markdown` renders paragraphs,
emphasis and lists; parsed text transforms link the existing dashboard routes and
repair an empty destination only when its label is a known route. User messages
and code examples stay literal. HTML/images and unsafe destinations are excluded.
The drawer, composer, runtime, prompts, authorization and approval flow are
unchanged. Twelve rendering regressions include the owner's supplied reply and
run in `test:dashboard` and `test:phase3`. See the latest production closeout for
packaging and release evidence. Earlier slice status below is historical.

This nineteenth Phase 3 slice follows the
[personal submission directories](personal-directory-patterns.md) and covers
`/user`. It separates dashboard composition, six independent reads, projections
and presentation. It does not change server permissions, scoring, evaluation
jobs, creation/review commands or assistant capabilities.

The onboarding/setup and cloud-runtime skills guided reuse of the installed
offline toolchain. No environment configuration changed. Runtime observations
were current, but network enforcement remained unknown and no configured secrets,
runtime variables or outbound identities were reported: not live-service readiness
evidence. No browser, dev server, build, deployment, live API/database or provider
was used.

## Responsibility map

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/user/page.tsx` | Original auth-loading/login redirect, original admin-tier analytics predicate, projection composition, source availability metadata and activation-bound Scout visibility/remount |
| `lib/workspace/dashboard/dashboard-contracts.ts` | Distinct source/display contracts, discriminated read states, source keys/labels and initial loading/not-requested states; personal submission contract reused |
| `lib/workspace/dashboard/dashboard-model.ts` | Original statistics, first-join/name/date/mode/action fallbacks and assistant context projection; ready-only dashboard data projection |
| `lib/workspace/dashboard/dashboard-read.ts` | Same five additional authenticated GETs, envelopes and consumed-shape checks; own submission reader reused rather than duplicated |
| `lib/workspace/dashboard/client/use-dashboard-read.ts` | Actor/admin-tier activation masking, per-source generations, independent settlement/recovery, cleanup and analytics request suppression |
| `components/layout/dashboard/dashboard-workspace-screen.tsx` | Common frame/header/statistics, section composition, per-source loading/unavailable/retry, successful empty states, partial team context and operations; no auth, effects or IO |
| `components/layout/dashboard/dashboard-cards.tsx` | Named shortcut/work links, unique associations, wrapping text, theme tokens and pane-sized rows; only `useId`, no permission decisions |
| `components/submissions/submissions-overview.tsx` | Unchanged submission card/section/empty adapters; dashboard now uses the neutral `SubmissionCard` name |
| `components/assistant/surfaces/dashboard/dashboard-scout-panel.tsx` | Unchanged conversation/input/session and help-surface request owner; route supplies visible state and activation key |
| `app/api/user/dashboard-assistant/route.ts`, `lib/assistant` | Unchanged authorization, history/context shaping, dashboard agent/prompts/provider/fallback, tool and approval contracts |
| `lib/api-client.ts`, `components/layout/auth-provider.tsx` | Unchanged session/header/cache and auth/profile owners; local dashboard masking replaces neither |

All 44 page entries and 79 API handler files remain. No dependency, lockfile,
schema, server handler, shared adapter, provider or evaluation owner changed.
The package adds only `test:dashboard`.

## Six sources and their distinct scope

All requests start independently once auth hydration supplies an actor. Analytics
retains exactly `profile && (isAdminTier(profile.role) || profile.roles.some(isAdminTier))`.
This includes team administrators and does not introduce an `active_role` gate.
It is not an authorization grant.

| Source | Original GET and envelope | Server scope and retained presentation |
|---|---|---|
| Own submissions | `/api/user/submissions`, `{ data: [] }` | `requireAuth`, own submitter filtering, existing grouping/score enrichment; four returned groups previewed, all listed branches counted |
| Assigned reviews | `/api/user/review-assignments?limit=6`, `{ data: [] }` | `requireAuth`, human assignments for actor, newest assigned first, maximum six; four previewed and non-completed returned records counted |
| Managed teams | `/api/cohorts?status=active`, `{ cohorts: [] }` | Existing active-profile check and managed-cohort IDs; super-admin can receive all active cohorts; no `scope=accessible` added; three previewed |
| Team contexts | `/api/user/team-contexts`, `{ teams: [] }` | `requireAuth`; union of active joined, administered and owned contexts, not only ordinary members; three previewed when no available managed rows |
| Pending review requests | `/api/human-assignment-requests?status=pending`, `{ data: [] }` | Existing active-profile/normalized-role policy: managed cohorts or own requests; super-admin global; count and original `/user/human-review` link |
| Recent team activity | `/api/admin/analytics?compact=1`, object with `recentActivity` | Existing admin-role/ownership scope, compact analytics, completed decks ordered by creation time, API limit five/UI four; omitted for non-admin-tier profile |

These sources are not interchangeable role lists. Client visibility or a
successful read does not establish permission to open every destination. No read
moves to a provider, new API, direct database query or mutation path.

## Preserved successful behavior

- Submission/branch order, title/track, last listed branch label, status formatter,
  locale date, two-decimal score including zero and “Not scored” remain. Links
  stay `/user/submissions/{submission_id}`; no team-context label is newly added.
- Statistics still sum branch lengths and count non-null scores, not completed
  status. “Reports ready” retains that score-count meaning, not completeness.
  Open reviews counts every non-completed returned status, including failed and
  legacy values. Managed people remains summed member counts, not distinct people.
- Reviews keep first joined deck/team name and “Assigned submission” fallback,
  panel/date/action fallbacks and `/user/reviews/{assignment_id}` targets.
- Managed teams retain member/mode facts and `/user/teams/{cohort_id}` targets.
  Available managed rows suppress membership preview; membership cards still
  target `/user/new-submission`. Recent activity retains order, version/date/raw
  status and `/user/team-submissions/{deck_id}` links.
- Request navigation stays conditional on a ready nonempty list. Shortcut routes,
  New submission, Ask Scout, login replacement and existing mobile hiding of
  shortcuts/operations/secondary directory actions remain.
- Assistant `counts`, `recentSubmissions`, `assignedReviews`, and `teams` retain
  names, values, preview limits and manager/member labels for ready data. These
  labels are hints, not capabilities. Endpoint/history/help surface, disabled
  attachments, `allowedTools: []`, prompts/approvals/providers remain unchanged.

Ten TypeScript AST comparisons against pre-edit source passed: five helper bodies,
statistics, assistant projection, analytics predicate, submission display/navigation
props and all review/team/activity row props. React keys move to semantic list
items. Fourteen whole files were compared unchanged: six data APIs, assistant
panel/endpoint, runtime state/runner, auth helper/provider, shared transport and
submission adapter. Fresh slice snapshots preserve prior authorized dirty-worktree
changes; these are not comparisons to an assumed clean checkout.

## Deliberate lifecycle and presentation changes

- Sources settle independently, removing the two `Promise.all` settlement groups
  and dashboard-wide reload/skeleton. One pending or failed source no longer
  delays unrelated reads; the signed-in frame/navigation remain available.
- Network/HTTP/JSON/envelope/consumed-row failures become unavailable, not empty.
  A malformed row fails its entire source rather than being silently dropped.
  Empty arrays, nullable joins, legacy mode/status fallbacks and extra metadata
  remain supported. Submissions reuse the personal directory's validated reader.
- Named source-only retry hides only that source's old output and sends the same
  URL through `authFetch` with `{ cache: 'no-store' }`. Other ready sources remain.
  Initial/global cache policy stays. No automatic retry or write retry is added.
- A render-updated actor/admin-tier activation masks prior rows/errors/counts
  before replacement effects. Per-source generations reject obsolete/overlapping
  results. Cleanup/sign-out/auth hydration invalidate callbacks; same-actor
  reactivation, including A-to-B-to-A, cannot revive old data. Same-ID user object
  changes do not restart reads.
- Statistics show Loading/Unavailable rather than false zero. Empty team context
  requires both team reads ready and empty. Available membership rows remain
  visible while management loads/fails; manager preference resumes on ready rows.
- Non-requested analytics explains its admin context rather than implying no
  activity. “Open reviews (latest 6)” and the preview description reveal the
  existing limited read. Empty activity now explicitly means completed activity.
- Additive `readAvailability.sources` and a placeholder-count note supplement
  Scout's existing context fields. This is not a prompt change or guaranteed model
  behavior. Activation-bound visibility/key remounts the panel on actor/admin-tier
  changes or auth pause rather than displaying previous messages.
- Common wide frame/header/statistics/sections replace local layout owners. Theme
  tokens, wrapping title/status, unique accessible link associations, visible
  focus, hidden decorative icons and semantic lists replace legacy card/row
  styles. Pane queries and zero-minimum tracks replace fixed 360px minimums.
  Button/asChild actions are single anchors, not nested interactive elements.

## Offline verification

`scripts/dashboard-workspace-patterns.test.mjs` contains **211 tests**: actual
static React hierarchy/associations/navigation/read states, source retry callbacks,
preserved projections/order/precision/fallbacks, exact reader contracts, malformed
consumed fields, independent delays/failures, source-specific and concurrent/
overlapping recovery, auth/actor/admin-tier/cleanup/reactivation, additive Scout
context and actual Scout help request shape with mocked HTTP. Six tests use the
real authenticated cache client with mocked session/HTTP and expose bypass without
replacement. Actual Tailwind compilation checks pane sizes, bounded tracks and
theme/focus tokens. Hook-command fixtures are deterministic doubles, not React's
concurrent renderer or native-browser acceptance. No real assistant/provider runs.

```sh
# apps/web
node --test scripts/dashboard-workspace-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
# repository root
node tooling/validate-structure.mjs
git diff --check
```

All **19 domain/pattern suites passed 1,658/1,658**, plus **11/11 assistant
guardrails** (**1,669 total**, no failures, skips or cancellations). TypeScript,
root structure and whitespace checks passed. ESLint has zero errors and nine
existing warnings outside this slice. The current-source audit includes untracked
files: **450 TS/TSX modules, 44 page entries and 79 API handler files**, no unresolved
literal local imports, runtime cycles, numbered copies, empty source folders or
trailing whitespace. The assistant runner retains its Node module-type warning.
No environment save/startup/install was needed for these offline checks.

## Remaining production boundaries

- Ready means transport/consumed-shape success, not backend completeness. Own
  score queries can ignore error fields; latest status/last listed branch/latest
  score can represent different versions. Managed-ID/member-count failures and
  compact analytics count/report/activity query failures can still become ready-
  looking empty/zero output without completeness flags. This lifecycle cannot
  detect those successful response fallbacks.
- Submission/team/context/request lists remain unpaginated and can hit row caps.
  Review counts cover only the latest six, not the full open queue. Member totals
  can double-count people across teams. Activity is completed-deck creation time,
  not review completion time or a full feed.
- Team contexts include administered/owned teams. Retained Member/assistant member
  labels and manager-preferred previews are not capability resolution. APIs differ
  in inactive-account handling, role normalization, cohort lookup and service-role/
  RLS paths. Analytics and Scout have different server role allowlists; Ask Scout
  does not guarantee its POST succeeds for every authenticated role. No live
  permission unification or RLS proof.
- Local activation covers actor ID and Boolean analytics gate, not complete
  role/permission revision, token acquisition or auth-provider profile lifecycle.
  Same-tier permission changes do not automatically reload. A stale profile
  supplied by auth remains a separate risk. Requests are ignored, not aborted;
  deadlines, offline detection and backend cancellation remain unimplemented.
- Retry bypasses but does not replace an older shared cache entry. A later default
  read within its TTL can still receive it. Global async session/cache races and
  mutation invalidation remain; actor-safe global caching is not claimed.
- Scout remount masks prior local presentation but does not abort in-flight
  provider work or certify backend session isolation. Native focus/Escape/backdrop
  behavior, fixed palette/width and provider failures remain with the unchanged
  panel. Availability metadata is client-supplied context, not authoritative data
  or a guaranteed answer-quality guardrail.
- Platform analytics/research/labs, assistant playground/overlays, dormant team
  surfaces, write reliability and prior slice limits remain separate. Next bounded
  work at this handoff was platform analytics read/presentation ownership, tracing
  time/cohort/query semantics before changing those boundaries. The subsequent
  [platform-analytics slice](platform-analytics-patterns.md) records that ownership
  work, explicit SDK failures and chart-data tables. It retains and discloses the
  original metric-scope/schema issues; dashboard/API contracts above are unchanged.
- The subsequent [Phase 3 closeout](phase-3-closeout.md) finishes research/lab,
  assistant sandbox/overlay and dormant-team structural adoption. Scout now uses
  the shared native drawer and common theme/control patterns; the fixed-palette/
  fixed-width unchanged-panel limitation above is superseded. Provider work,
  session isolation, availability metadata and real browser acceptance are still
  outside this source/offline closeout. The dashboard/API boundaries remain.
- No measured overflow, native keyboard/focus, dark/light visual acceptance,
  accessibility conformance, deployment or live authorization is established.
  Whole-application production or competition readiness is not claimed.
