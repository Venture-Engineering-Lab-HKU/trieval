# Creation and evaluation-setup patterns

This eleventh Phase 3 slice covers five bounded creation surfaces, not every
version/re-evaluation dialog or whole-site production acceptance. No browser,
dev server, build, deployment or live API/database/storage/provider was used.

## Scope and responsibility

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/user/new-submission/page.tsx` | Personal auth/redirect, team/profile scope, policy lock, sequential source creation, self-review, evaluation/retry and return navigation |
| `app/admin/new-submission/page.tsx` | Admin role gate, optional active cohort, policy lock, sequential source creation, human acknowledgement, evaluation/retry and admin return navigation |
| `app/admin/upload/page.tsx` | Direct PDF/image queue, naming, exact-name team lookup/create, version count, storage/deck persistence, per-row failure and intake navigation |
| `app/admin/upload-video/page.tsx` | URL/file source, name validation, browser audio preparation, upload DTO, video creation, background analysis and assignment navigation |
| `components/admin/comparison/create-comparison-group-modal.tsx` | Native creation dialog, labeled group/queue inputs, named track/panel/judge selection and unchanged controller callbacks |
| `lib/workspace/comparison/{use-comparison-groups,client,queue,export}.ts` | Existing group, PDF intake, panel, partial-write, list refresh and export contracts; unchanged by this slice |
| `components/submissions/submission-wizard.tsx` | Common page/section hierarchy, explanatory disclosure, phase count, stats, option cards, browse action and help surface; no data IO or command policy |
| `components/submissions/submission-judge-card.tsx` | Judge identity/copy/tags, caller-supplied selected/disabled state and toggle; personal-only custom badge remains opt-in |
| `components/submissions/submission-creation-progress.tsx` | Only the tracked job's status and ordered events; no aggregate batch status or polling |
| `components/submissions/pitch-input-shelf.tsx` | Current creation material input, audio/Drive preparation, naming and example preview; common controls and native preview dialog adopted |
| `components/submissions/submission-source-selectors.tsx` | Original compatibility-only `PitchSourceSelector`, `VideoSourceSelector`, `VideoSource` exports, re-exported through the previous wizard path; original implementation retained |
| `components/teams/cohort-selector.tsx` | Existing cohort read/selection now uses `NativeSelect`; optional ID, accessible label and description association, without new selection/access rules |

The four intake routes share presentation, not one generalized command engine.
Personal team/profile/self-review policy is not admin policy. Document intake's
direct SDK/version ownership is not video intake or comparison PDF ownership.

## Preserved contracts

- All 44 page entries, 79 API handlers and URLs remain. Personal creation waits
  for auth/team contexts and redirects absent users to `/auth/login`. The three
  admin intake routes retain `useRequireRole(['super_admin', 'admin'])`.
  Comparison creation remains inside the existing super-admin-only list route.
  Shared views do not authorize requests or expand team-admin access.
- Personal creation still supports PDF/image/video files, direct video URLs,
  examples and ready imported Drive PDFs/images. Admin new-submission does not
  enable the Drive shelf. Document intake accepts PDF/image; comparison creation
  accepts PDF only. Hidden file-input accept strings, multi-file behavior and
  the shelf's actual drop callback remain unchanged.
- Personal/admin new-submission retain separate `customer-submissions` and
  `admin-submissions` storage paths, `Initial version` versus `Initial pitch`,
  cohort-or-null, requested mode, null request notes and source-specific DTOs.
  Shelf video files still send `source: 'file'` to the personal video endpoint;
  dedicated admin video intake still sends `source: 'upload'` to `/api/decks/video`.
  Optional audio-upload failure remains non-fatal and sends null audio fields.
- Team query preference, manageable/entrepreneur filtering, single-team
  auto-selection, team mode locks, independent profile fallback and custom judge
  ID prefixes remain. Personal team custom judges still receive first preference;
  admin creation does not inherit that behavior. Personal locked-human creation
  creates self-review assignments and opens the first review; admin human intake
  shows its acknowledgement instead. No new rollback/assignment behavior.
- Evaluation retains `mode: 'standard'`, `evaluation_depth`, random/manual,
  manual IDs or empty IDs, `avoid_previous_judges: false`, trimmed `user_notes`
  or null and the existing exactly-three manual start guard. Only personal
  evaluation sends `evaluation_profile_id`, null for team scope. The original
  personal max-three and admin max-ten toggle guards are not silently unified;
  both current pickers retain their disabled-at-three UI policy.
- Multiple evaluations still use `Promise.allSettled`, warn on partial start,
  and track only the first successful job. Polling remains 2.5 seconds and stops
  on completed/partial/failed. Retry remains the explicit authenticated job
  retry POST; no automatic mutation retry. Completed **or partial** still means
  report-ready for that tracked job, not successful completion of every item.
- Direct document intake retains existing-only queue deduplication, inferred
  names, exact-name team lookup/create, per-batch team cache, count-based version
  metadata, storage paths, direct deck insert, trimmed admin notes and PDF-only
  background text extraction. Its per-row failure continues the batch. Single
  created item in a one-item queue opens assignment; batch navigation and the
  primary-role-only `isSuperAdmin` distinction remain unchanged.
- Dedicated video intake retains native required name, native URL type, route
  validation, original MIME/extension acceptance, browser extraction, source
  switching without clearing the inactive value, media paths, background analysis
  and assignment navigation. This slice does not certify media/provider limits.
- Comparison creation retains fixed/flexible/all, any nonempty fixed panel
  (not exactly three), selected-track filtering, workload text, select/clear and
  the existing mode-change ID reset. Changing track does not silently clear IDs.
  Group creation still uses its existing provider default and does not add the
  list's cohort filter to the POST. Sequential partial-write and zero-added group
  handling stay in the unchanged controller. Closing still does **not** cancel a
  running creation command; fields/queue callbacks keep their existing busy policy.
- Original source/preview URLs, file naming, example duplicate suppression,
  background oEmbed/audio/Drive operations and Drive bulk concurrency remain.
  The Drive folder browser itself is not migrated or runtime-certified here.

## Deliberate interaction changes

- Wizard pages use the common wide frame, one visible page heading, section
  heading hierarchy, semantic tokens/radii and pane/container-width columns.
  Full explanatory steps remain available through a native disclosure at all
  widths, rather than duplicated/hidden mobile headings and copy. Explanatory
  steps are not marked `aria-current`: four explanatory stages can describe a
  three-phase wizard. Personal numbered phase status retains its existing count.
- Team/profile/notes/name/URL/queue controls use visible associated `Field`
  labels, shared inputs/textarea/native selects and per-source error association.
  Existing required versus optional policy is retained; comparison/queue inputs
  do not acquire a new native submission validation policy.
- Source, mode and reviewer choices use named native button groups with pressed
  states and complete descriptions. Reviewer cards and ordered job event views
  have one presentation owner. Existing creation/start/retry callbacks remain
  with the routes/controllers. Local sticky footers with mismatched negative
  margins become normal wrapping action groups. Names wrap instead of truncating.
- Personal/admin reviewer reads distinguish loading, validated empty and
  unavailable/malformed required envelopes. Read-only retry is explicit; effect
  cleanup ignores obsolete reviewer responses. Personal profile-read failure and
  admin cohort-read failure announce their already-existing fallback, without
  changing creation payloads or allowing a new role. This is not an all-read
  lifecycle rewrite or a new start-evaluation gate.
- Comparison creation and shelf example previews share native-dialog lifecycle
  for focus entry/restore and Escape. Preview retains outside-backdrop dismissal;
  comparison retains its close/cancel policy. No alternate overlay lifecycle.
- Admin batch-completion copy now states that the **first** report is ready and
  directs users to Submissions for all evaluations. Unsupported minute estimates
  and the unenforced dedicated-video “max 2 GB” UI claim are removed; no new
  media limit or timing promise is invented.

## Offline verification

`node --test scripts/creation-workflow-patterns.test.mjs` has **84 passing tests**:
real React static-render semantics, exact command/state fixtures and Tailwind
container/state compilation. Coverage includes label/heading/pressed state,
dialog callbacks, retained browse/drop policies, source-specific payloads and
paths, authorization gates, storage/audio errors, manual/random/profile/team
branches, human routing, partial/all-failed start, deliberate retry, direct
document SDK metadata/partial rows, separate video DTO and shelf preparation.

The ten prior domain/pattern suites retain **510 passes**, and assistant
guardrails retain **11**: **605 total**. TypeScript no-emit, root structure,
all-source literal imports/re-exports/dynamic imports, runtime import cycles,
numbered-copy/empty-source-folder and whitespace checks pass. ESLint has zero
errors and the same ten pre-existing warnings. The current source audit includes
**406 TS/TSX modules, 44 pages and 79 API handlers**, including untracked modules.

Pre-edit/current-source comparisons confirm unchanged route mutation handlers,
shelf preparation/removal/URL/Drive/example handlers, compatibility selectors,
comparison controller/client/queue/export/list composition and the four inspected
submission/video/self-assignment API owners. This is a slice-level preservation
check, not a claim that earlier worktree changes never modified those APIs.

Fixtures explicitly substitute auth, HTTP, storage, SDK and audio extraction.
They do not prove RLS, transactions, provider scoring, real file processing,
React concurrency, browser focus/inert behavior, visual wrapping or deployment.

## Remaining production boundaries

- At this slice, existing-version/re-evaluation dialogs remained feature-owned.
  The subsequent [version/setup migration](version-workflow-patterns.md) records
  their shared forms and distinct preserved policies; it is not browser or
  whole-system production acceptance.
- Sequential new-submission writes can leave earlier records/files when a later
  item fails. A whole-form retry can create duplicates; there is no added rollback
  or idempotency. Document creation still uses non-atomic count-based version
  ordering, exact-name lookup/create and can reprocess successful queue rows if
  invoked again. Comparison can leave an empty created group after zero PDF
  successes. These require a separate behavioral/persistence fix, not styling.
- Shelf audio completion and removed/replaced-item callbacks still depend on
  item refs and existing effects. The busy notification still runs inside a
  state updater. Dedicated video preparation can resolve for an older selected
  file. These fixtures do not certify concurrent/browser media safety.
- Profile/team/cohort and job-poll lifecycle handling is not uniformly generation
  protected. Direct document default-cohort hydration still has its existing
  pre-authorization effect/error handling. Reviewer cleanup does not repair
  those separate owners. No claim of whole-system cancellation correctness.
- Manual panels require three IDs through the existing guard, but this slice
  does not add server-validity/available-pool checks or a loading-time start gate.
  Auto-selection and team/profile window enforcement remain server/command policy.
  Direct document intake still requests AI; no new team-policy reconciliation.
- URL/provider detection, external imports, ffmpeg assets, signed/public storage
  access, file limits and provider authorization need their own validation.
  Original URLs/previews are retained, not sanitized or newly trusted here.
- Keyboard/focus, contrast, all narrow-pane states, source embeds and complete
  interactive runtime journeys remain unverified because browser/live-service
  access was prohibited. This slice is not production/competition sign-off.
