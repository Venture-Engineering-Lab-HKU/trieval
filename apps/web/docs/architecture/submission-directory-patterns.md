# Submission-directory and shortlist patterns

This seventeenth Phase 3 slice follows
[admin team management](team-management-patterns.md). It separates the admin
submission and shortlist directories from their views, and migrates the shared
submission card/section/empty adapters used by the personal list and dashboard.
The personal data/command owners are not migrated by inheritance. The onboarding/
setup and cloud-runtime skills guided reuse of the installed offline toolchain;
no environment configuration changed. No browser, dev server, build, deployment
or live API/database/provider was used.

The subsequent [personal-directory slice](personal-directory-patterns.md)
migrates the own-submission and accessible per-version directory owners. The
personal/dashboard boundaries below record this admin slice's handoff; the
dashboard remains separate work.

## Responsibility map

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/admin/submissions/page.tsx` | Super-admin gate, cohort/generation-keyed read lifecycle, original deck-first search/status/mode filtering, grouped pagination/statistics and bulk export command |
| `components/submissions/admin-submission-directory-screen.tsx` | Common page/section/stats, associated pane-sized filters, submission list, pagination, truthful export scope and distinct loading/unavailable/empty/no-match presentation |
| `app/admin/shortlist/page.tsx` | Original super-admin/admin client gate, raw quota/track state, automatic control-edit reads, generation-keyed recompute/retry, selected-count projection and original CSV command |
| `components/admin/shortlist/shortlist-directory-screen.tsx` | Associated quota/track fields, shared states/stats, current-output export barrier and semantic ranked table; no ranking or transport |
| `lib/workspace/submissions/directory-contracts.ts` | Directory display/filter/read contracts and shortlist response shape, not permissions or ranking policy |
| `lib/workspace/submissions/directory-model.ts` | Original admin grouping, branch ordering/latest selection and score text; no reads or effects |
| `lib/workspace/submissions/directory-read.ts` | Same deck query, score-summary adapter, join normalization and shortlist GET; consumed-field validation and cross-cohort rejection, not new ranking/scoring rules |
| `components/submissions/submissions-overview.tsx` | Compatibility shell/hero/stats, common section/empty patterns, neutral wrapping linked submission card and retained `EntrepreneurSubmissionCard` alias |
| `components/teams/cohort-selector.tsx` | Unchanged shared filter owner with its own active-cohort/session read; remains a transitive read dependency of the admin view |
| `lib/evaluation/admin-evaluation-results.ts` | Unchanged agent/legacy score-summary transport; folding remains in `lib/evaluation/reports/summary-read.ts` |
| `app/api/shortlist/route.ts` | Unchanged server authorization, completed-deck selection, legacy evaluation reads, panel votes, tiers, quota selection and ranking |
| `app/api/exports/evaluations/route.ts` | Unchanged server authorization/ownership and agent-plus-legacy evaluation CSV |
| `app/user/submissions/page.tsx`, `app/user/page.tsx` | Unchanged personal list/dashboard reads, access, commands and composition; inherit shared card/section/empty presentation only |

All 44 page entries and 79 API handler files remain. No dependency, database,
schema, provider, job, evaluation algorithm or write API changed.

## Preserved behavior

- Admin directory access stays `useRequireRole(['super_admin'])`. The SDK query
  selects the same deck/material/branch/team/cohort fields, orders by creation
  descending and adds only the original optional `cohort_id` equality predicate.
  Joined arrays still use their first item; score summaries retain agent/legacy
  precedence, precision and scale behavior.
- Submission grouping is team ID first, then branch-root deck ID, then own deck
  ID. Branch order (default one) sorts before its timestamp. The last sorted
  branch supplies title, status, score, updated time and results destination;
  grouping is not changed to newest-timestamp selection.
- Search still trims and lowercases input across team name, cohort name, deck ID
  and formatted version name. Status/mode filters still operate on individual
  decks **before** grouping. Missing review mode is AI. A filter can therefore
  expose an older matching branch and link to its result. Summary counts remain
  based on the complete returned scope, not the filtered list.
- Pagination keeps its 20-row default, 10/20/50 options, bounds, displayed range
  and resets on search/status/mode/scope/size/read success.
- Bulk export still GETs `/api/exports/evaluations` without directory filters,
  downloads the server blob as `bulk-evaluations-YYYY-MM-DD.csv`, revokes the URL,
  supplies the same success/failure feedback and unlocks in finally. It remains
  independent of the directory read; the view explicitly describes its scope.
- Shortlist keeps `useRequireRole(['super_admin', 'admin'])` on the client. Reads
  still start on authorization and **every raw quota/track edit**, without a new
  debounce/apply policy. Recompute runs the same current read again. Request quota
  remains `Math.max(1, Number(quotaInput) || 30)`; optional track is trimmed and
  URL-encoded. This is a generated recommendation, not a persisted selection write.
- The server still chooses the latest `before` deck when available, otherwise the
  latest completed deck, with exact track matching. It reads legacy evaluations,
  deduplicates panel votes (Y wins a Y/N conflict), caps vote counts at three,
  assigns 3Y/2Y/1Y tiers, fills quota tier-first and retains score/name tie rules.
  This slice neither duplicates nor rewrites that algorithm in the client.
- Shortlist CSV still exports all returned rows, not only selected ones. Its 12
  headers, raw numeric cells, Y/N selection, unqualified/tier labels, quote
  escaping, date filename and object-URL lifecycle are unchanged.

Pre-edit snapshots and TypeScript AST comparisons verified identical bulk/shortlist
export bodies, filtering, grouped statistics/pagination initializers and pure
grouping/score function bodies. Read query/normalization expressions retain the
same tokens and selection fields apart from the local SDK argument rename and
formatting. The two APIs, personal list/dashboard routes, score-summary adapter
and shared cohort selector were compared unchanged as six whole files.

## Deliberate read and presentation changes

- Generation and input/scope keys prevent an obsolete read success/failure from
  replacing newer output. A scope/control edit masks old rows, scores/counts and
  shortlist export immediately, including before the replacement effect starts.
  Overlapping same-scope retry/recompute commits only its newest result.
- Cleanup invalidates pending reads and prevents saved read callbacks from
  starting fresh requests after cleanup. HTTP/network/JSON/consumed-shape failures
  display unavailable with read-only retry, not confirmed zero/empty or stale-ready
  output. Search, quota, track and filters survive recovery. This does not abort
  the underlying request or establish actor-bound concurrency safety.
- Shortlist rows, totals and rendered numeric fields must have usable shapes.
  Extra server metadata and valid empty responses are retained without reranking
  or reconciling totals. Admin consumed identity/display fields are checked and
  wrong-cohort rows rejected; legacy status strings, nullable joins and absent
  scores keep their fallbacks. This is display validation, not database-schema or
  ranking-policy certification.
- The common reading width, sections/headings, label/value stats, associated
  fields/native selects, semantic tokens and pane-width layouts replace local
  hard-coded colors and fixed minimum columns. Navigation uses one anchor via
  Button/asChild. Pagination is a named navigation region.
- Submission cards use wrapping titles/track/version/context, unique associated
  link names/descriptions and status/score/date definition lists. Shortlist keeps
  its eight visible columns with caption, column/row headers and a named
  keyboard-focusable horizontal-scroll region. Selection has readable Y/N labels
  and semantic success styling, without changing the underlying selected value.
- Loading/unavailable counts are named as such. Successful scoped emptiness is
  distinct from no matches after local filters. Shortlist export is disabled for
  loading/unavailable/empty output, and the command sees only the current ready
  data; it can no longer silently export an old control context.

## Offline verification

`scripts/submission-directory-patterns.test.mjs` contains **102 tests** covering
real React static-render associations/links/tables/facts, raw callbacks, read
states and export barriers; pure grouping and score compatibility; exact query
and URL fixtures; malformed/failed reads, pagination, automatic refresh,
overlapping reads, cleanup and unchanged CSV/blob commands; and actual Tailwind
container/token compilation. Command fixtures use an explicit hook scheduler,
not a browser or concurrent React renderer. Transport and download behavior is
mocked; permission checks are source-traced, not certified against live RLS.

```sh
node --test scripts/submission-directory-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

The package shortcut is `test:submission-directories`. All **17 domain/pattern
suites passed 1,298/1,298**, plus **11/11 assistant guardrails** (**1,309 total**,
no failures, skips or cancellations). TypeScript, root structure and whitespace
checks passed. ESLint has zero errors and nine existing warnings outside this
slice. The current-source audit includes untracked files and covers **437 TS/TSX
modules, 44 page entries and 79 API handler files**, with no unresolved literal
local imports, runtime cycles, numbered copies, empty source folders or trailing
whitespace. The assistant runner retains its existing Node module-type warning.

## Remaining production boundaries

- Client shortlist permits admin while its API uses `superAdminOnly()`. Admins
  can therefore reach a screen whose read returns forbidden. This slice shows
  failure honestly but does not choose a new permission policy.
- Score-summary SDK reads still discard returned query-error fields. One or both
  failed evaluation sources can look like missing or partial scores even with a
  ready directory. A server/read-contract change is required to expose completeness.
- Shortlist remains **legacy-evaluation-only**, while directory summaries and
  bulk export include agent reports. Its panel/capped-vote and preferred-before
  selection rules also differ from branch/result projections. These outputs must
  not be described as equivalent without a separate policy/source reconciliation.
- The deck directory is one unpaginated SDK read followed by client pagination
  and unchunked score-ID lookups. Server row caps, large histories and query size
  can yield incomplete coverage. The cohort selector still lacks explicit failed
  read/retry presentation; only active cohort choices are listed.
- Quota still has no integer/finite/maximum policy or server hardening; every edit
  triggers a read. Generation guards ignore late output, not network work. Keys
  bind controls/cohort, not actor identity; live actor-switch and RLS acceptance
  remain required. No automatic write retry or read cancellation was introduced.
- CSV quote escaping does not neutralize spreadsheet formulas. Original formula
  strings are explicitly preserved/tested, not endorsed as safe. Download URL
  cleanup after a thrown click and shortlist download failure feedback also remain
  original; those need a separately scoped export hardening change.
- Personal list/dashboard controller error/stale-data behavior, the standalone
  team-submission directory, dashboard interiors, analytics/research/labs,
  assistant playground and dormant team surfaces still have separate work. The
  next bounded slice is personal submission/team-submission directory ownership
  and read recovery, without changing evaluation or invitation policy.
- Static checks do not prove measured overflow, native focus/keyboard behavior,
  dark/light visual acceptance, accessibility conformance or live authorization.
  No whole-application production or competition-readiness claim is made.
