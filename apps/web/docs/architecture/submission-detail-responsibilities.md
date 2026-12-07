# Submission-detail responsibility boundaries

This describes the first implemented responsibility/duplication slice of the
website structure proposal. It does not mark the whole restructuring phase
complete. It preserves current HTTP/data/access behavior and does not change
evaluation providers, scoring, scheduling, database schema or storage policies.
The later [report/detail pattern slice](report-detail-patterns.md) supersedes
the initial layout/loading/markup-parity descriptions below, not these command,
role, selection, storage or export contracts.

## Scope and composition

Both existing URLs remain:

- `/user/team-submissions/[deckId]`
- `/user/teams/[id]/submissions/[deckId]`

Their page files now compose the shared screen and supply route-specific context.
The standalone adapter retains `user`, `team_admin`, `admin`, `super_admin` as its
client role list. The nested adapter retains `user`, `entrepreneur`, `evaluator`,
`team_admin`, `admin`, `super_admin`; it obtains `can_manage` from the existing
TeamWorkspaceProvider. These client gates are not server authorization proof.

```text
Route adapter: params + existing role/context gate
  → TeamSubmissionDetailScreen: loading/unavailable framing and context composition
    → useTeamSubmissionDetail: task state, selection, commands and progress lifecycle
      → TeamSubmissionClient: existing authenticated HTTP/storage contracts
      → Pure selection/summary/export helpers
    → Context-specific headers + one shared version/report/task workspace
      → Existing report renderer and shared task panels
```

## File ownership

All source paths below are relative to `apps/web/src`.

| Module | Responsibility |
|---|---|
| `app/user/team-submissions/[deckId]/page.tsx` | Standalone params and original client role gate |
| `app/user/teams/[id]/submissions/[deckId]/page.tsx` | Nested params, original role gate and provider-derived management context |
| `components/submissions/team-submission-detail-screen.tsx` | Loading/auth/unavailable framing and shared wide layout; no duplicated domain workflow |
| `components/submissions/team-submission-headers.tsx` | Two intentional header/action compositions, including their existing audience-specific controls |
| `components/submissions/team-submission-workspace.tsx` | One version/report/source/drawer/overlay composition shared by both routes |
| `components/submissions/team-submission-panels.tsx` | Shared add-version, evaluation-setup and progress presentation; no request/storage imports |
| `lib/workspace/submissions/client/use-team-submission-detail.ts` | Draft/selection/panel state, commands, notifications, existing job polling and refresh lifecycle |
| `lib/workspace/submissions/team-submission-client.ts` | Dependency-injected request/storage operations with existing URLs, fields and error behavior |
| `lib/workspace/submissions/team-submission-detail.ts` | Context/DTO types, reviewer scope, refresh selection, report selection, summary arithmetic and terminal-state helpers |
| `lib/workspace/submissions/contracts.ts` | Existing material-version and report DTOs, independent of React presentation |
| `lib/workspace/submissions/submission-export.ts` | Existing personal/standalone-team CSV schema and filename serialization |
| `lib/workspace/materials.ts` | Material helpers including the extracted, unchanged `safeFilePart` |

`submission-report-workspace.tsx` retains compatibility exports for
`BranchPayload`, `EvaluationReport` and `safeFilePart`. Other consumers are not
forced into a simultaneous migration. The personal submission-detail page now
uses the same CSV serializer; the administrative export is different and has
not been forced into this schema.

## Preserved differences and invariants

| Concern | Standalone | Nested team |
|---|---|---|
| Back destination | Cross-team submissions | Route team's submissions |
| Reviewer scope | Selected material's cohort, otherwise existing unscoped endpoint | Route cohort, fetched only when `can_manage` |
| Refresh selection | Keeps an existing selected ID even if missing; display retains original first-version fallback | Keeps selected ID only if present, otherwise last version |
| Loading | Common wide skeleton (later reading-pattern slice) | Common wide skeleton |
| Header actions | New version/evaluation, source/versions, report raw-data/export | Source/versions; management header actions and report export gated by `can_manage` |
| Version drawer removal | No removal callback | Existing removal callback, independently of header management gating |

The last row is an existing UI inconsistency, not a new permission rule. The
DELETE endpoint's checks remain authoritative and unchanged. Deciding whether
the drawer should expose different actions needs an explicit resource-policy
decision; this extraction does not guess it. The standalone refresh fallback,
generic unavailable/error screen and existing progress wording likewise remain
compatibility behavior, not claims that every target state has been implemented.

Both routes preserve storage bucket/path conventions, PDF/image acceptance,
version metadata fields, fixed standard evaluation mode, fast/detailed choice,
exactly-three manual selection validation, fresh-judge and note fields, local
accepted-job events, the 2.5-second polling interval, terminal statuses, existing
retry command and server errors. Same-job retry is not converted into a new run.
Upload success followed by metadata failure does not automatically delete the
source file. No new background worker or retry-history protocol was added.

The standalone detail content wrapper is now a `div` instead of an additional
`main`; AppShell already owns the application main landmark. Existing styling
and context-specific header content were retained at this slice's handoff. The
subsequent [shared foundation](layout-foundation.md) now owns shell tokens,
common header adapters and submission modal/drawer lifecycle. The subsequent
reading-pattern slice adopts detail interiors while retaining feature-owned
forms, commands and the explicit legacy drawer-policy difference.

## Offline verification

Run from `apps/web`:

```sh
node --test scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:submissions` provides the first command through the package scripts when
the configured package manager is available. The test helper transpiles source
in memory using the existing TypeScript dependency. API/storage operations use
injected fixtures. UI tests use React static markup rendering and a stubbed
screen controller, not a browser, dev server, deployment or live database/model.
The helper is test infrastructure and is never imported by application source.

The suite covers 31 request/storage/selection/export/presentation/boundary
checks. It does not exercise React effect scheduling, browser focus/interaction,
deployed RLS, real uploads, AI output quality or hosting lifecycle. Those are not
inferred from these checks. The existing 11 assistant guardrail tests are a
separate regression gate.

The environment's pnpm launcher attempted a self-bootstrap and failed before
checks because its home-directory store was unavailable. Equivalent installed
Node/TypeScript/lint commands were used; no dependencies, lockfiles or credentials
were changed. Root structure validation and diff/copy/empty-folder checks remain
part of handoff.

### Verified handoff results

| Check | Result |
|---|---|
| Submission contract/static-render/boundary suite | 31 passed, 0 failed/skipped |
| Existing assistant guardrails | 11 passed, 0 failed/skipped |
| TypeScript, no emit/incremental writes | Passed |
| Full website lint | 0 errors; same 11 pre-existing warnings |
| Root structure validator | Passed |
| Local import/runtime-cycle scan including new source files | No unresolved literal local imports or runtime cycles |
| Route/API entry accounting | All 44 page entries and 79 handler files retained |
| Diff/new-file whitespace, numbered copies, empty source folders | Passed; no copy files or empty source folders |
| Browser/live/provider/database/build verification | Not performed; no runtime-readiness claim |

## Remaining responsibility work

The [profile-editor boundary](profile-editor-responsibilities.md),
[team-settings sections](team-settings-responsibilities.md), and
[current/legacy report adapters](report-read-responsibilities.md) are now
implemented as subsequent slices. Report DTOs now belong to the evaluation domain,
with compatible exports from the submission contract owner. The
[comparison workflow](comparison-workflow-responsibilities.md) now owns comparison
queue/run/report and CSV/view responsibilities, backed by its own fixtures. The
[admin-results and summary slice](admin-results-responsibilities.md) now owns admin
result lifecycle/transport and comparison summary queries/folds. The subsequent
[shared foundation](layout-foundation.md) implements navigation, framing, tokens
and migrated dialog lifecycle. [Route interiors](layout-route-coverage.md),
remaining interaction patterns and domain migrations are still incomplete.

Operational changes remain separate: durable jobs, attempt-preserving retries,
fully immutable execution snapshots, diagnostic API production guards, changed
resource access, new mutation endpoints and storage/schema migration.
