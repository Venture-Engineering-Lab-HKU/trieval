# Existing-version and re-evaluation patterns

This twelfth Phase 3 slice consolidates the form presentation in four detail
contexts: personal submission, standalone team submission, team-scoped submission
and admin results. It follows the [creation/setup slice](creation-workflow-patterns.md).
It is not whole-site production acceptance. No browser, dev server, build,
deployment or live API/database/storage/provider was used.

## Scope and responsibility

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `components/submissions/submission-action-dialog.tsx` | Common native-dialog framing, one associated heading/description, close-button clearance and pane/container scope; no IO or busy-dismissal policy |
| `components/submissions/submission-version-form.tsx` | Labeled version name and notes, single PDF/image browse control, original filename/type/size, wrapping actions and caller-owned optional content; no upload, trimming or validation |
| `SubmissionFreshJudgesField` in the version form module | Native checkbox, label and description association; visibility, carry-over and reset remain caller policy |
| `components/submissions/team-submission-panels.tsx` | Compatible `AddVersionPanel`, shared personal/team setup and terminal-aware progress; caller supplies data, settings and callbacks |
| `components/submissions/submission-judge-card.tsx` | Existing common card, now with caller-selected expertise limit and investment-copy visibility; creation defaults remain three tags with investment copy |
| `components/submissions/submission-creation-progress.tsx` | Existing tracked-job/event presentation with configurable completion text; no polling or batch-completion inference |
| `components/submissions/submission-detail.tsx` | Existing dialog adapter with optional heading/help IDs and shared wrapping footer; other adapters retain compatible defaults |
| `app/user/submissions/[id]/page.tsx` | Personal auth/read/selection, upload/version command, preferred custom reviewers, evaluation/retry, polling, resets and export; local form implementations removed |
| `lib/workspace/submissions/client/use-team-submission-detail.ts` | Existing shared team controller, scoped reads, version/evaluation/retry/removal, resets and export; explicit reviewer read states and retry added |
| `lib/workspace/submissions/team-submission-client.ts` | Existing authenticated command and storage contracts; reviewer reads now require an array envelope rather than silently treating malformed data as empty |
| `components/submissions/team-submission-workspace.tsx` | Team workspace composition and existing management guards; forwards reviewer read state/retry to shared setup |
| `app/user/{team-submissions/[deckId],teams/[id]/submissions/[deckId]}/page.tsx` | Unchanged separate role/context gates and team-ID-keyed scoped composition |
| `components/admin/results/{add-version-modal,re-evaluation-modal}.tsx` | Compatible admin adapters: shared version form, but profile-based re-evaluation remains a distinct view |
| `lib/evaluation/admin-results/{use-admin-results,client}.ts` | Unchanged admin reads, profile fallback/current-report comparison, commands, storage, navigation and delayed refresh |
| `app/admin/decks/[id]/results/page.tsx`, `components/admin/results/admin-results-screen.tsx` | Unchanged super-admin route gate and screen composition |

Shared presentation does not become a generalized evaluation command engine.
Personal/team reviewer selection and admin profile selection remain distinct.

## Preserved contracts

| Policy | Personal detail | Standalone/team-scoped detail | Admin results |
|---|---|---|---|
| Version upload prefix | `customer-versions` | `user-team-versions` | `admin-versions` |
| Version POST | `/api/user/submissions/:id/versions` | `/api/user/team-submissions/:id/versions` | Existing team-submission versions endpoint |
| Requested version mode | `ai` | `ai` | Existing deck mode, falling back to `ai` |
| Successful version handoff | Select new version, open setup | Reload/select new version, open setup | Navigate to new admin results; no automatic setup |
| Fresh-judge option during version creation | None | Only if an earlier version has a report | None |
| Fresh-judge reset after version creation | Reset to false | Retain stored value | Not part of this form |
| Evaluation configuration | Random/manual reviewer IDs and depth | Random/manual reviewer IDs and depth | Profile/provider, depth and same-judge policy |
| Automatic custom preference | Cohort-scoped custom reviewers first, up to three | No automatic preference | Existing profile policy |

- All 44 page entries, 79 API handlers and existing URLs remain. Personal detail
  retains its auth redirect. Standalone and scoped team role gates are not
  unified; scoped management still depends on the existing cohort capability.
  Admin results remain super-admin-only, not the broader admin intake gate.
  Shared views do not grant server permissions.
- Versions still require a trimmed nonempty label and a selected PDF/image at
  the command owner. The single-file picker does not add video, multiple-file
  or actual drop handling. Name/notes drafts are forwarded unchanged; owners
  retain trimming, null notes, safe filenames, bucket and content-type paths.
  No new native-required field policy or upload rollback is introduced.
- Personal/team evaluation retains `mode: 'standard'`, `evaluation_depth`,
  random/manual, manual IDs or empty IDs, raw `avoid_previous_judges` and trimmed
  notes or null. Their distinct `/api/user/versions/:id/evaluate` and
  `/api/user/team-versions/:id/evaluate` endpoints remain. Neither acquires the
  creation route's `evaluation_profile_id` field. Manual start still requires
  exactly three IDs; deselection remains possible and a fourth toggle is blocked.
- Setup shows fresh judges only for random selection when the selected version
  or a previous version has a report. Hiding the checkbox does not clear its
  stored value or change command serialization. Personal cards retain their
  custom badge; team cards do not gain it. Both retain two expertise tags and
  omit investment-strategy copy; creation cards retain their original defaults.
- Admin re-evaluation retains current-report profile selection/fallback, raw
  profile-ID comparison, provider, `use_same_judges`, `visual_analysis: false`,
  depth and profile ID. It does not gain a manual reviewer selector. Success
  closes and schedules the existing reload; failure retains setup.
- Existing cancellation and editable-field behavior remain during version/start
  commands: only the primary action is disabled by its current busy guard.
  Closing does not abort upload or evaluation. Running progress remains
  non-dismissible with no close button. Completed/partial permits View report;
  failed permits explicit retry/close, retaining the retry lock. Partial is not
  relabeled as full success. Polling remains 2.5 seconds and mutation retry is
  never automatic.
- Version selection, report/history reads, deletion confirmation, removal policy,
  export payloads, job polling and terminal refresh owners remain unchanged.

## Deliberate presentation and read changes

- Version forms use the shared native-dialog frame, associated visible labels
  and hints, common browse control and responsive action group. Header copy and
  placeholders remain adapter-specific where required. A caller slot contains
  the team-only carry-over setting rather than embedding its policy in the form.
- Personal/team setup uses common named pressed-button selection groups, labeled
  judge notes, shared reviewer cards and a native fresh-judge checkbox. Columns
  respond to available dialog/pane width. The old nested reviewer scroll area is
  removed; the modal remains the scrolling owner. Semantic theme tokens replace
  local colors/radii without changing score interpretation.
- Existing-version progress reuses the ordered tracked-job/event view. Unsupported
  minute estimates are removed; no new duration guarantee is added. Admin setup
  gains the same dialog/field hierarchy while retaining its distinct profile UI.
- Personal/team reviewer reads distinguish loading, a successful empty array and
  failure/malformed required envelopes. Manual setup exposes read-only retry and
  cleanup ignores obsolete successes and failures. Personal cohort preference
  is retained; team viewers still issue no reviewer request, including after a
  retry callback. This is not a new evaluation-start gate or full DTO validator.

## Offline verification

`node --test scripts/version-workflow-patterns.test.mjs` has **82 passing tests**.
These use real React static rendering, an explicit command/effect scheduler and
Tailwind container/state compilation. They cover associated headings/help/fields,
native checkbox callbacks, file metadata/acceptance, busy/cancel policies,
manual-count/toggle guards, custom card differences, profile callbacks, all five
progress states, separate storage paths and command bodies, failure draft/busy
recovery, distinct fresh-judge resets, reviewer loading/empty/failure/retry,
encoded scopes, custom preference and obsolete read completion.

The eleven earlier domain/pattern suites retain **594 passes**, plus **11**
assistant guardrails: **687 total**. TypeScript no-emit, root structure,
all-source literal import resolution, runtime import cycles, numbered-copy,
empty-source-folder and whitespace checks pass. ESLint has zero errors and the
same ten pre-existing warnings. The source audit includes untracked modules:
**408 TS/TSX modules, 44 pages and 79 API handlers**.

Pre-edit/current-source comparisons confirm byte-identical personal/team mutation,
reset, polling/load and export functions; team client command functions; admin
client/controller/screen; and standalone, scoped and admin route gates. Reviewer
read effects/validation and form composition are the intentional changes. This
is a slice-level comparison, not a claim that earlier worktree edits never
changed those owners.

Fixtures substitute auth, HTTP and storage. They do not certify server access,
RLS, provider output, actual processing, React concurrency, browser focus/inert,
visual wrapping, persistence atomicity or deployment.

## Remaining production boundaries

- Upload can succeed before version persistence fails, leaving a file. No
  rollback/idempotency or command cancellation was added. Repeated submission,
  closed-dialog completion and admin count-based version naming require separate
  behavior/persistence work, not presentation unification.
- Job/submission/profile reads do not become generation-protected merely because
  reviewer reads are. Existing job readers can update state before a later
  cancellation check. This slice does not claim whole-system race safety.
- The exactly-three manual guard does not validate IDs against the currently
  available reviewer pool or add a loading-time start gate. A read retry is not
  authorization. Team policy, server validation, public storage/file limits and
  real evaluation/provider behavior still need separate verification.
- The remaining settings/administration/playground interiors and other route
  states are tracked in [all-route coverage](layout-route-coverage.md). Keyboard,
  focus, contrast, narrow-pane interaction and end-to-end competition readiness
  remain unverified under the no-browser/no-live-service constraint.
