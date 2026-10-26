# Saved submission growth workspaces

The owner approved these features on 27 October 2026 India time and subsequently
rejected the form-heavy implementation. The current direction is a results-first
workspace: no typing or setup questionnaire for competitor discovery or program
recommendations, and direct progress controls for the action plan. This approval
covers these three sections, not surrounding application navigation or evaluation
scoring. Agent execution, LangGraph, report publication and migration 49 stay paused.

## Design correction and existing-pitch compatibility

The owner rejected the decorative discovery presentation. The visual authority
is `design.md` and the supplied `/Users/harsimran/Downloads/TriEval redesign.html`
submission-report board: numbered action rows, compact supporting text, flat white
surfaces, restrained dividers and the existing lime/outline report controls.
Source inspection used the reference's `.plan`, `.act`, `.num`, `.at` and `.am`
styles. It is not a browser comparison or owner acceptance.

The shared `SubmissionDetailPillSelector` replaces the feature-local navigation.
The custom “Your next move” header, sparkle/compass/trophy decorations, letter
avatars, lime highlighted task cards and nested competitor/program cards are
removed. Company/program results are divided rows, and actions use the reference's
numbered layout with functional completion checkboxes.

Existing pitches can use discovery without evaluation reports. The server tries
saved structured/canonical evidence, existing extracted text, parsed document
markdown and saved video transcripts. Older rubric evidence remains a fallback.
When text is absent, the original workspace PDF/image is read after the research
quota claim. PDF text uses the already-installed parser, up to sixty pages and
12,000 retained characters. Scanned PDFs/images can use the existing OpenAI
material capability when its server key is configured. No evaluation is created,
rerun or rescored, and the agent execution code is untouched.

Original-file reads accept only this Supabase project's `pitch-decks` storage
paths. A caller-scoped signed URL is validated before download; redirects are
denied, downloads have a twenty-second timeout and twenty-MB streaming bound.
Arbitrary external URLs are not fetched. Missing/unreadable material produces a
file-specific recovery message rather than an instruction to run an evaluation.

## Experience and owners

`components/submissions/submission-growth-workspace.tsx` renders the existing
judge reports followed by the existing report pill selector for the action plan,
competitors, and competitions/accelerators. Native buttons provide keyboard
operation and selected-state semantics. Panels stay
mounted while hidden so switching tabs retains state. Personal/team `ReportWorkspace`
and the admin results screen key this workspace by actor and canonical version.
Reviewers without growth-write scope retain their report display.

- `submission-action-plan.tsx`: prioritized feedback in numbered rows,
  a completion count, direct Start/Done/Reopen commands and expandable reasoning/
  evidence. No task-entry or update form is required. Current default judge-owned
  feedback seeds the saved plan and merges provenance without overwriting earlier
  status, notes or edits. Existing completed tasks remain accessible.
- `competitor-comparisons.tsx` and `competitor-research-panel.tsx`: display the
  persisted discovered companies directly as flat comparison rows. Users never have
  to type a description, add a competitor, or keep a candidate before seeing the
  comparison. Each card has overlap, a difference to validate, source excerpts,
  optional sourced pricing and a task shortcut. Hide/restore, CSV and explicit
  recovery of old browser notes remain optional. Existing saved notes are retained.
- `startup-opportunities.tsx`: live-discovery program rows, source-backed dates,
  expandable requirements/evidence, application links, optional bookmarks and
  direct application status buttons. Existing application notes/status/snapshots
  survive deadlines and search refreshes. Preparing a task does not submit an
  application or contact an organizer.
- `growth-discovery-state.tsx`: shared discovery progress, skeletons, setup/failure
  states and competitor evidence presentation. Shared buttons, semantic tokens,
  Inter hierarchy and geometry remain the design authorities; no new theme is added.

The report view still accepts an optional action-plan slot. The growth workspace
supplies an empty slot to suppress its old read-only list, then renders the saved
plan in the new tabs. Other report consumers retain their existing behavior.

## Automatic discovery

`growth/use-competitor-research.ts` has its own authenticated version-scoped read and claim boundary.
Neither an evaluation report nor the notes document is a prerequisite. It first loads the latest five persisted
attempts. If none exist, it starts discovery automatically. Completed snapshots are
reused on reopening; failed attempts do not create automatic retry loops. Previous
snapshots without the new business brief get one upgrade attempt. Explicit Refresh
uses the existing database cooldown and quota. Another tab's pending request is
polled through reads, never a second provider request.

The POST body is only `{ requestId, refresh? }`. Client-authored descriptions are
rejected. The server authenticates and independently checks version write scope.
Before a new run it reuses an existing current snapshot when refresh was not
requested. It then resolves readable source material for this version, including older
pitches without any evaluation evidence.

`growth/submission-context.ts` rejects the direct material reader's placeholder
summary and resolves the available saved source. `growth/material-context.ts`
reads the original file only when needed and only after the database claim.
This does not modify the evaluator or require another evaluation job.

After the database claims the request and enforces quotas:

1. The existing Groq model extracts a bounded public business brief from saved
   observations: product, customer, market and known geography. Its instructions
   omit personal/contact details, private metrics and financial numbers. Unknowns
   stay empty. This inferred brief is saved with the result for inspection.
2. Two competitor queries and one program query use the existing fixed Tavily
   endpoint. Each has basic depth, at most six results, a 25-second timeout,
   no provider answer or automatic parameter escalation, and a 1.5 MB response
   bound. Safe public URLs/content are deduplicated. The server does not fetch
   model-supplied URLs directly.
3. One more bounded Groq call selects companies and programs using only retrieved
   sources. Both model calls have no retries and 35-second timeouts. Source text
   and deck observations are treated as untrusted data, never model instructions.
4. `competitor-research.ts` rejects unsupported company domains/source IDs/quotes,
   unsafe URLs, self-matches and duplicate companies. Pricing is an actual source
   quote, never a model-invented number. Up to five companies survive; fewer or
   none is a valid outcome when supporting sources are insufficient.
5. `program-research.ts` accepts up to six programs with matching official-site
   source excerpts and a separate application-deadline quote. The quoted date
   must include the year and match the returned calendar date. Missing years,
   rolling/unknown dates, event-only dates, invalid/expired dates and dates beyond
   the next two calendar months are excluded. Date-only bounds use the existing
   conservative timezone rules. One malformed program does not erase valid peers.
6. The combined result, brief, queries, excerpts, checked time and partial-search
   warnings are persisted before success is returned. Program suggestions stop
   showing after expiry or fourteen days without a source refresh. Saved
   applications remain in their historical shortlist.

The legacy curated catalog and its deterministic matching functions remain for
compatibility/tests. They no longer gate the main program UI behind preferences
or masquerade as live discovery. Results, summaries, relevance and proposed
advantages are AI interpretations with inspectable evidence, not a certified
exhaustive market study or a guarantee of eligibility. Real-provider relevance,
missed competitors and claim accuracy still need live acceptance.

## Supabase and authorization

No new migration is required for this revision. Migration **53** already stores
bounded JSON search results, section documents, revisions, initiating actors and
timestamps. The result contract adds optional `brief` and a default-empty
`opportunities` array so older saved snapshots remain readable. Existing action,
competitor-note and application documents retain their shapes.

Both growth tables require the existing migration-52
`workspace_security_deck(deck,true)` permission: an active submitter or scoped
manager. Assigned reviewers/other cohort members do not gain private growth access.
Authenticated callers have SELECT only; fixed-search-path RPCs check the actor,
canonical parent and expected revision. Unknown save outcomes/conflicts require a
reload. Actor/version/generation guards reject stale callbacks including A–B–A.

Research retains the existing three-minute lease, five-minute per-version cooldown
and ten attempts per initiating account per rolling 24 hours. Database actor and
parent locks serialize claims before provider calls. Expired requests cannot be
resurrected. Execution is bounded request work, not a durable background queue.
Missing provider setup and search failures stay explicit; neither becomes a manual
form fallback or a fabricated empty success.

API routes under `/api/user/versions/[versionId]/growth`:

| Route | Contract |
|---|---|
| `[section]` GET/PATCH | Read/save actions, competitor notes/dismissals, applications with checked revisions |
| `competitors/context` GET | Read existing business text/observations or identify a stored material source; no inference |
| `competitors/research` GET | Read latest five attempts and configuration availability |
| `competitors/research` POST | Reuse or claim discovery, infer/search/ground, persist combined results |

The owner reported applying migration 53 manually after the first source delivery.
No live database or migration ledger was independently inspected in this session.
Its dependency check requires a migration-52 helper; that alone does not certify
all migration-52 policies. Do not replay 52/53 or change migration history to ship
this UI/discovery revision.

## Validation and rollout boundary

Offline checks cover automatic discovery with no client description, saved-result
reuse, no retry loop, obsolete callbacks, server-derived context, claim-before-model
ordering, program date/source validation, legacy snapshots/notes, direct task
completion, application history and form-free semantic markup. The existing SQL
suites continue to exercise real migrations 51/52/53 locally.

Run `pnpm --dir apps/web run test:phase5`, `pnpm run check:web`,
`pnpm run lint:web`, `pnpm --dir apps/web run verify:phase3-source`,
`pnpm run validate:structure`, inventory regeneration/check and `git diff --check`.
Tests use deterministic fixtures and do not establish real provider quality or
browser layout/accessibility acceptance. No browser/dev server, provider-backed
check, live migration or independent deployment is run by these commands.

Server `TAVILY_API_KEY` and `GROQ_API_KEY` bindings remain necessary.
The existing `OPENAI_API_KEY` additionally enables scanned-PDF/image reading;
selectable PDF text and saved text do not require it. The existing
optional `WORKSPACE_ASSISTANT_GROQ_MODEL` override is reused. No dependencies,
accounts or paid services were added. Full release build, provider quality,
production permissions and visual/mobile acceptance remain separate from source
publication.
