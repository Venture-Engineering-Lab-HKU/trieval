# Personal submission-directory ownership and patterns

The subsequent [dashboard-workspace slice](dashboard-workspace-patterns.md)
now separates `/user` composition and six independent reads. Dashboard limits
below describe this slice's handoff; its original assistant panel remains owned
separately, and backend completeness/auth/cache limits remain unresolved.

This eighteenth Phase 3 slice follows
[admin submission/shortlist directories](submission-directory-patterns.md).
It covers `/user/submissions` and the accessible deck/version directory at
`/user/team-submissions`. It does not merge their different sources or change
detail/evaluation/creation commands. Onboarding/setup and cloud-runtime skills
guided reuse of the installed offline toolchain; no environment configuration
changed. No browser, dev server, build, deployment or live API/database/provider
was used.

## Responsibility map

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/user/submissions/page.tsx` | Original auth-loading/login redirect boundary, personal reader selection, grouped statistics and view composition |
| `app/user/team-submissions/page.tsx` | Auth-hydration/sign-in presentation, accessible reader selection, original query/status state, filters/counts and generic read-failure toast |
| `lib/workspace/submissions/client/use-personal-directory-read.ts` | Shared actor/generation-keyed read lifecycle, immediate presentation masking, cleanup, unavailable state and explicit fresh retry; no role grants, grouping or mutations |
| `lib/workspace/submissions/personal-directory-contracts.ts` | Separate grouped-submission and individual-deck display contracts; nullable legacy deck/version/join fields remain representable |
| `lib/workspace/submissions/personal-directory-read.ts` | Same authenticated GET sources, consumed-shape checks, accessible first-join normalization and retry-only cache bypass |
| `lib/workspace/submissions/personal-directory-model.ts` | Original grouped counts, accessible search/status/counts, mode/title/team-name fallbacks and semantic status tones |
| `components/submissions/personal/personal-submission-directory-screen.tsx` | Common own-submission header/stats/section, semantic list, explicit read states and existing grouped card props/navigation |
| `components/submissions/personal/accessible-submission-directory-screen.tsx` | Honest accessible scope, labeled pane-sized filters, original local controls, status-based counts and distinct read/empty/no-match presentation |
| `components/submissions/personal/accessible-deck-card.tsx` | Individual version facts, wrapping title/context, named contextual report link and semantic status styling; no invented grouped/latest-version claim |
| `app/api/user/submissions/route.ts` | Unchanged authenticated own-submitter read, server grouping/branch ordering/latest status and score selection; unchanged creation POST |
| `app/api/decks/route.ts` | Unchanged active-profile, role/ownership/membership scope, deck ordering and agent/legacy score enrichment; unchanged admin creation POST |
| `lib/api-client.ts`, `components/layout/auth-provider.tsx` | Unchanged session/header/shared cache and auth/profile owners; directory lifecycle is not a replacement for either |

The dashboard, shared submission adapters and three personal/standalone/scoped
detail routes are unchanged. All 44 page entries and 79 API handler files remain;
no dependency, schema, server permission, scoring, provider or job owner changed.

## Sources and retained behavior

- `/user/submissions` still GETs `/api/user/submissions`. That API selects only
  `submitted_by_user_id = auth.user.id`, groups by submission/team ID and returns
  branches ordered by branch order then creation time. The client preserves the
  returned submission/branch order; it does not regroup or sort by a new policy.
- The personal card still links to `/user/submissions/{submission_id}`. Its
  latest listed branch name, title/track/context, status formatter, locale date,
  two-decimal score and “Not scored” fallback are unchanged. Grouped statistics
  count rows, sum branch lengths and count non-null latest scores, including zero.
  “Reports ready” retains this existing score-count meaning, not a completeness
  guarantee.
- Personal auth loading still shows “Opening submissions”; a missing user still
  returns no directory and replaces the route with `/auth/login`. No new role or
  active-profile gate is added to this client or its API.
- `/user/team-submissions` still GETs `/api/decks` without cohort/pagination
  parameters. For a non-super-admin, that endpoint returns managed/member-cohort
  decks **or** own submissions; a super-admin can receive the global scope allowed
  by the server. It is not a team-only or own-submitter-only list.
- Accessible rows remain individual decks/versions, in server order. Search
  trims/lowercases input across joined pitch name, cohort name, flattened pitch
  name, legacy version, branch name and deck ID. Status remains exact equality
  combined with search; filtering stays local and statistics remain unfiltered.
- Accessible title fallback remains flattened pitch name, joined pitch name,
  branch name, legacy version, then “Untitled submission.” Review modes retain
  Human/AI + Human/AI fallback. Status retains raw capitalization and the same
  completed/review/failure/neutral categories. Scores keep one decimal, zero is
  visible and null/undefined displays a dash. Date remains the locale creation date.
- Report targets retain the same conditional: a cohort ID links to
  `/user/teams/{cohort_id}/submissions/{deck_id}`; otherwise the standalone target
  is `/user/team-submissions/{deck_id}`. No new evaluation/report permission is
  inferred from a link or successful directory read.
- The accessible read still shows the original generic failure toast, now only
  for a current failed read. Personal failures remain inline and retain valid
  server error strings. No write, delete, export, automatic retry or provider call
  was added.

TypeScript AST comparisons against pre-edit snapshots verified the original
statistics/filter/mode/name bodies (format-normalized), personal card display/
navigation props and conditional accessible report target. The personal card key
is moved unchanged to its semantic list item. Nine whole files were compared
unchanged: both APIs, auth provider, shared transport, three detail routes,
dashboard and shared submission adapters.

## Deliberate read and presentation changes

- Both sources now use one owned read lifecycle, keyed by authenticated actor ID
  and request generation. New actor/auth-loading presentation masks old rows,
  errors and counts before effects start. Obsolete success/failure cannot overwrite
  a newer actor or overlapping retry. Cleanup invalidates completion and prevents
  saved read callbacks from starting after cleanup or in a different actor scope.
- Sign-out/auth hydration forgets previous ready/error data. Re-enabling the same
  actor cannot briefly expose the previous activation's rows. Same-ID user-object
  changes no longer restart reads merely because the object identity changed.
- The accessible route now waits for auth hydration before reading. It previously
  attempted `/api/decks` anonymously and could end in a misleading empty list.
  Anonymous users get an explicit sign-in prompt and link, not a newly invented
  automatic redirect. There is still no client role allowlist or server grant.
- HTTP/network/JSON/envelope/consumed-row failures become unavailable with retry,
  not a successful empty result, crash from `.toFixed()`/branch access, or stale
  ready list. Valid empty arrays, nullable joins, legacy status/mode strings and
  extra metadata remain supported. Accessible bare-array and `{ data: [] }`
  envelopes both retain first-array join normalization. Malformed rows are rejected
  as a failed read, not silently dropped from a partly successful directory.
- Initial reads retain the original shared cache policy. Explicit retry sends
  the same URL through `authFetch` with `{ cache: 'no-store' }`; it can fetch again
  after a malformed successful response. Search/status inputs survive recovery.
  Bypassing the cache does not replace its old entry or change global invalidation.
- Signed-in loading now uses a common page/section/interior state with named
  Loading/Unavailable counts, rather than replacing the whole view with its old
  loader/skeleton. Failure hides prior rows/counts; scoped successful emptiness
  and locally filtered no matches are distinct.
- Shared reading width, sections/headings, associated fields/native select,
  semantic colors and pane-based columns replace fixed widths and local palettes.
  Cards use wrapping names/context and definition-list facts, unique link
  associations, decorative hidden icons and explicit focus styling. Creation and
  sign-in actions use a single anchor via Button/asChild. The personal list now
  has an h2 before its h3 card headings.
- “All teams” becomes “Accessible materials”; its description includes own
  submissions. Its total label becomes “Versions,” and “Report ready” becomes
  “Completed,” accurately reflecting the existing deck/status counts. A deck
  without a cohort ID displays Independent, rather than “Unknown team”; an
  assigned cohort with missing joined name keeps that unknown-name fallback.
- A dedicated individual-deck card preserves its different entity/precision/
  target rules. It does not reuse a grouped card by inventing a one-version total
  or claiming the listed deck is the latest branch of its submission.

## Offline verification

`scripts/personal-directory-patterns.test.mjs` contains **149 tests**: actual React
static associations/headings/links/read states, all status/mode facts, raw control
callbacks, preserved models and score/count distinctions, exact reader contracts,
malformed/failed envelopes and joins, auth hydration/anonymous/actor changes,
overlapping retries, cleanup and same-actor reactivation, original destinations
and Tailwind pane/token compilation. Two tests exercise the actual authenticated
cache client with mocked HTTP/session: a malformed success is cached, explicit
retry bypasses it, and the retained global cache policy is exposed rather than
silently changed.

Command fixtures use an explicit hook scheduler, not React's concurrent renderer
or a browser. Session/HTTP behavior is mocked. Permissions are traced and source-
preserved, not certified against live RLS.

```sh
node --test scripts/personal-directory-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

The package shortcut is `test:personal-directories`. All **18 domain/pattern
suites passed 1,447/1,447**, plus **11/11 assistant guardrails** (**1,458 total**,
no failures, skips or cancellations). TypeScript, root structure and whitespace
checks passed. ESLint has zero errors and nine existing warnings outside this
slice. The current-source audit includes untracked files and covers **444 TS/TSX
modules, 44 page entries and 79 API handler files**, with no unresolved literal
local imports, runtime cycles, numbered copies, empty source folders or trailing
whitespace. The assistant runner retains its existing Node module-type warning.

## Remaining production boundaries

- The two APIs retain different authorization/scope policies: own submissions use
  authenticated submitter filtering; decks additionally require an active profile
  and apply role/management/membership scope. Client auth waiting is not policy
  unification or server authorization proof. Detail routes retain their distinct
  guards; visibility in a directory does not guarantee every report opens.
- Both APIs still use one unpaginated directory read here. `/api/decks` supports
  limit/offset, but this client does not supply them. Row caps, large histories
  and unchunked summary lookups can make the returned scope incomplete; no total
  completeness signal or server-backed pagination was added.
- Both score-summary sources still ignore returned query-error fields. A failed
  score source can look like missing/partial scores even with a ready list.
  Personal latest status, last listed branch and latest score can come from
  different versions by existing server policy. None is reconciled here.
- Read generations bind local presentation to actor ID, not the transport's token
  acquisition, auth-provider profile lifecycle, RLS transaction or permission
  revision. Same-actor role/token changes do not automatically force this list
  to reread. Existing requests are ignored, not aborted; cancellation/timeouts
  and real actor-switch acceptance remain separate work.
- Retry bypasses but does not replace the shared cached entry. A default reload
  within its TTL may still receive the old malformed entry until expiry or session
  invalidation. The global cache's asynchronous session/in-flight races are
  unchanged. This slice does not claim actor-safe global caching.
- User query/status state remains local across actor changes but no old rows or
  counts are exposed as current. Clearing those preferences on sign-out would be
  a separate explicit UX policy, not an authorization control.
- Dashboard custom cards/operations/assistant surface and independent read/error
  aggregation remain unconverted. Analytics/research/labs, assistant playground,
  dormant team surfaces, write reliability and earlier slice-specific limits
  remain separate work. Next bounded pattern work is dashboard composition and
  independent source/read recovery, preserving its capability/assistant contracts.
- No measured overflow, native keyboard/focus, dark/light visual acceptance,
  accessibility conformance, deployment or live authorization is established.
  Whole-application production or competition readiness is not claimed.
