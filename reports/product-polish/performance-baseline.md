# TriEval Performance Baseline

Status: Source-level baseline complete for workspace and team entry

Started: 2026-07-21

Browser/network timings: Pending — in-app Browser unavailable

Production bundle analysis: Pending — current production build fails before bundle output

## Purpose

Identify specific request, query, rendering, and loading patterns that can slow the presentation-critical journey. This report does not claim real-user timing without a browser trace or production telemetry.

## Application Entry

### Authentication provider

The client auth provider obtains the session and then fetches the user's profile from Supabase. Page components independently wait for auth state before starting their own data requests.

Source:

- `src/components/layout/auth-provider.tsx:88-141`

### Global navigation

For a signed-in non-admin user, navigation can request:

1. `GET /api/cohorts?status=active`
2. `GET /api/human-assignment-requests?status=pending`

These calls only decide whether to show `Human Review`. The workspace page requests both datasets again as part of its own initial load.

Source:

- `src/components/layout/navigation.tsx:63-94`
- `src/app/user/page.tsx:241-244`

Impact:

- Duplicated client requests and backend authorization/profile checks
- Navigation visibility waits on remote data that could be part of the profile/capability model
- Slow or failed capability requests silently remove the navigation item

Recommended verification:

- Capture request waterfall from cold sign-in to rendered workspace
- Confirm whether Next/browser request deduplication occurs for these client fetches; do not assume it
- Record request duration and payload for both duplicate pairs

## User Workspace

### Client request fan-out

The initial workspace starts six requests:

| Request | Purpose | Initial observation |
|---|---|---|
| `/api/user/submissions` | Personal submissions and versions | Returns submissions plus evaluation summaries |
| `/api/user/review-assignments?limit=6` | Review workload | Paginated query |
| `/api/cohorts?status=active` | Managed teams | Overlaps global navigation; management scope only |
| `/api/user/team-contexts` | Joined and managed teams | Overlaps team/cohort concepts |
| `/api/human-assignment-requests?status=pending` | Human-review requests | Overlaps global navigation |
| `/api/admin/analytics?compact=1` | Managed-team summary/activity | Admin-role endpoint; ordinary users can receive a 403 fallback |

Source: `src/app/user/page.tsx:236-279`

### Render blocking

The page waits for submissions, review assignments, and team contexts before removing the full-page loader. Managed teams, requests, and analytics continue later.

This is better than waiting for all six, but the user still loses the entire workspace shell while three independent sections load.

### Error masking

Every request uses `fetchJson`, which maps non-OK responses, JSON errors, and network failures to empty fallback values. A successful empty account and a failed backend are therefore visually indistinguishable.

Source: `src/app/user/page.tsx:130-137`

### Backend fan-out estimate

A successful team-admin workspace load can generate several dozen Supabase operations across the six endpoints and navigation, including:

- Profile/role reads
- Managed cohort ownership queries
- Cohort directory and member counts
- Member and admin team-context queries
- Submission list plus two evaluation-summary queries
- Assignment list
- Human request list
- Analytics counts, member counts, deck IDs, reports, and recent activity

This is a source estimate, not a measured production count. The browser trace and server telemetry will determine actual concurrency, caching, and latency.

## Team Directory and Access

`/user/teams` calls `/api/cohorts?status=active`. That endpoint obtains the profile, resolves only cohorts managed by the user, loads cohort rows, then separately loads member counts.

Ordinary joined-team memberships are loaded by a different endpoint, `/api/user/team-contexts`, but the team directory does not use it.

Performance implication:

- Multiple endpoints model the same team list differently
- Duplicate team reads are likely across workspace, navigation, submission setup, and team directory
- Fixing the product contract can improve both correctness and speed

Recommended direction:

- Introduce one compact membership-aware team summary response containing team ID, name, description, current role, member count, active template/mode summary, and permitted actions
- Cache it for the authenticated session and invalidate after membership/team updates

## Team Workspace

### Provider request model

The team provider always loads the cohort record. Individual pages then request their own section data:

| Section | Additional requests |
|---|---|
| Analysis | `/api/admin/analytics?cohort_id=…` |
| Submissions | `/api/decks?cohort_id=…` and members/invitations |
| People | Members and invitations in parallel |
| Setup | Cohort plus settings-panel requests |

The provider caches loaded flags only for the lifetime of the mounted team layout, which is useful when navigation stays within the layout.

Source: `src/app/user/teams/[id]/_components/team-workspace-provider.tsx:91-203`

### Default Analysis cost

The default route imports Recharts and loads a broad analytics endpoint. The compact analytics branch exists for the user workspace but the team Analysis route requests the full response.

The full endpoint can query:

- Three count tables
- Two member-role counts
- Cohort deck IDs
- Up to 200 evaluation reports
- Reviewer evaluation details
- Up to 1,000 legacy evaluation rows
- Deck metadata
- Recent activity

Source: `src/app/api/admin/analytics/route.ts:114-420`

Recommended direction:

- Make the default Team Overview use a compact member-safe summary
- Lazy-load detailed analytics only when requested
- Move aggregate-heavy operations into purpose-built SQL/RPC or precomputed summaries after timings confirm the bottleneck
- Do not fetch legacy detail when the current view only needs counts and recent activity

## New Evaluation

### Initial configuration requests

The form independently loads:

1. `/api/user/team-contexts`
2. `/api/user/evaluation-profiles`

Entering evaluation setup then loads reviewers for the selected team or template.

These are logically separate and currently run in parallel, which is appropriate. They should produce independent section states rather than a hidden failure fallback.

### Multi-material creation

Selected shelf items are processed inside a sequential `for` loop. Each item can include:

- Direct storage upload
- Optional audio upload
- Submission API creation
- Optional video-analysis request

Only after every item is created are evaluation starts dispatched with `Promise.allSettled`.

Source:

- Sequential creation: `src/app/user/new-submission/page.tsx:271-405`
- Parallel evaluation starts: `src/app/user/new-submission/page.tsx:463-482`

Recommended direction:

- Add bounded concurrency rather than unlimited parallel upload
- Show an item-level queue with `waiting`, `uploading`, `creating`, `ready`, and `failed`
- Allow successful items to proceed without hiding partial failures
- Avoid starting duplicate video analysis without a durable job status

### Evaluation progress polling

The page polls the active evaluation job every 2.5 seconds and silently continues after polling errors.

Recommended direction:

- Pause polling while the page is hidden
- Apply backoff after repeated failures
- Preserve the last successful progress state
- Stop from one centralized terminal-state check
- Evaluate server-sent events or database realtime only after reliability and hosting constraints are known

## Global Cache Cleanup

`ServiceWorkerCleanup` removes all Cache Storage entries on every mount. When a service-worker registration exists, it also updates, unregisters, clears caches, and reloads once.

Source: `src/components/layout/service-worker-cleanup.tsx:8-55`

This is the first performance change candidate because the cause is explicit and global. Before removal, confirm why the cleanup was introduced and whether any currently deployed worker still serves incompatible assets.

## Measurement Plan

When Browser access is available, capture the same journey at 1440×900, 768×1024, and 390×844:

1. Cold landing load
2. Sign in to usable workspace
3. Workspace to team directory
4. Team directory to team overview
5. Overview to submissions
6. Open new evaluation
7. Add one PDF and one image
8. Start evaluation and observe progress for 30 seconds
9. Open a completed report

For each step record:

- Navigation start to visible feedback
- TTFB, FCP, LCP, INP, and CLS where supported
- Request count, transferred bytes, and slowest requests
- Duplicate URLs and requests that return errors
- Main-thread long tasks
- Largest client chunks
- Layout shifts during loading

## First Performance Change Candidates

These are candidates, not yet approved implementation tasks:

1. Replace global cache deletion with a versioned one-time migration
2. Consolidate workspace/navigation capability data
3. Replace the six-request workspace fan-out with a compact summary contract or cached server aggregation
4. Replace full-page loading with stable page/section shells
5. Make Team Overview lightweight and defer detailed analytics/Recharts
6. Add bounded parallelism and per-item progress to multi-material submission
7. Centralize evaluation job observation and polling behavior
