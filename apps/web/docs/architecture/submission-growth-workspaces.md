# Saved submission growth workspaces

The owner approved the action-plan, automatic competitor-discovery and saved
competition/accelerator plan in this chat on 27 October 2026 India time. Changes
are confined to these sections of personal/team/admin submission reports and
their existing shared dialogs. The application shell, theme, evaluation scores,
job runner, report publication, LangGraph and migration 49 are unchanged.

## Delivery state

Implemented in source with offline model, controller, API, React markup and
PostgreSQL tests. Migration **53** is prepared and depends on **52**. Neither 52
nor 53 was applied in this session. Migrations 50/51 retain their previously
owner-confirmed status. Full build, deployment, browser/mobile accessibility,
real-provider research quality and live JWT/RLS acceptance remain separate gates.
The current shell exposes no Supabase URL/anon values, SQL connection or Tavily/
Groq keys. No credential was requested, research-provider call made, server started or
hosting service activated for implementation validation.

## Owners and integration

- `components/submissions/submission-growth-workspace.tsx` owns the three section
  controllers and the common add-to-action-plan command. Personal/team
  `ReportWorkspace` and `admin/results/admin-results-screen.tsx` key it by account
  and canonical deck/version ID. Context and pending drafts cannot follow a
  selection/account change. Existing report reads and selected-judge callbacks
  are passed through unchanged.
- `components/evaluation/evaluation-results-view.tsx` accepts an optional saved
  action-plan composition. Consumers without a growth workspace keep the existing
  read-only summary. Legacy/custom reports can have manual tasks but do not gain
  invented built-in evaluation recommendations.
- `lib/workspace/submissions/growth/contracts.ts` owns bounded section schemas,
  safe public source URLs, search records, snapshots and state types.
- `growth/use-growth-section.ts` uses the shared actor-aware `authFetch` transport;
  each section loads independently with explicit unavailable states, a command
  latch, generation guards and optimistic revisions. Unknown acknowledgements
  and conflicts require reload; open form drafts are retained.
- `growth/server.ts` and the version-scoped API routes own validation,
  authenticated permission checks, read parsing and RPC acknowledgements.

API routes under `/api/user/versions/[versionId]/growth`:

| Route | Contract |
|---|---|
| `[section]` GET/PATCH | Read/save `actions`, `competitors` or `opportunities` with a checked revision |
| `competitors/context` GET | Suggest editable context from existing completed-job structured deck evidence; no new inference |
| `competitors/research` GET | Read the latest five research attempts and provider-configuration availability |
| `competitors/research` POST | Claim, run and finish one bounded research request; return its persisted result |

## Persistence and permission boundary

`53_submission_growth_workspaces.sql` creates:

- `submission_growth_sections`: one bounded JSON document per deck and section,
  revision, update timestamp and updating actor;
- `submission_competitor_searches`: request ID, deck, initiating actor, business
  context, start/finish timestamps, status, source-backed result and failure text.

The API validates full document shapes and source URLs before save and before
display. SQL additionally constrains section names, JSON kinds, sizes, revisions,
research statuses and lifecycle combinations. Both tables enable RLS. Reads and
commands require the existing migration-52 `workspace_security_deck(deck,true)`:
the active submitter or an authorized manager for that submission. Merely being
an assigned reviewer or another cohort member does not expose private growth
notes. Authorized reviewers retain their existing report display without the
private growth controls. Managers share the same saved document as the submitter;
there is no per-browser copy masquerading as shared storage.

Authenticated callers have table SELECT only. Fixed-search-path RPCs check the
current caller and canonical parent, serialize saves by locking the deck, enforce
expected revisions, and return acknowledged updated records. Direct DML cannot
bypass revisions or move data between versions. Canonical version deletion
cascades to its growth sections/research; other versions are unaffected. This is
ordinary editable workspace information, not canonical scientific evaluation
evidence or a new approval/checkpoint ledger.

## Action plan

`growth/actions.ts` projects every grounded weak or unavailable criterion from
saved default judge-owned reports. Explicit nulls remain candidates even when
another criterion has a numeric score. Missing material is ordered first; no
unknown score is changed to zero. Criteria, category, references and originating
judge-report IDs remain traceable. Duplicate criteria merge judge provenance.

Current feedback is saved when the workspace becomes available. Reopening or
re-evaluating adds new grounded actions/report references without overwriting
edited titles, notes, owner names, target dates, completion criteria or status.
The first five active tasks are visible with expansion and status filtering.
Users can add manual actions, update progress, complete/dismiss tasks, and follow
submission/source links. Owners are free-text responsibility labels, not new team
membership or notification grants. Completed/dismissed history stays saved.

Competitor validation and opportunity preparation use stable action IDs to avoid
duplicate promotion. Each command uses the same saved action controller and
retains the original evaluation reports and scores.

## Competitor discovery and comparisons

The user reviews an editable public business summary and requests research.
Opening a report only reads saved results; it never starts a web search.

1. Three bounded search queries cover the product, customer, competing vendors
   and indirect alternatives. Existing optional Tavily integration is the chosen
   search service; no new account or paid plan is enabled by the code. The
   [official search API](https://docs.tavily.com/documentation/api-reference/endpoint/search)
   was checked for the fixed endpoint and raw-content options.
2. Requests use a fixed provider URL, basic depth, at most six results per query,
   25-second timeouts, bounded response bytes, no automatic parameter escalation,
   and no provider-generated answer. The application server never fetches arbitrary
   user/model URLs. Safe public sources are deduplicated and content is bounded.
3. The existing configured Groq model setting produces a typed shortlist from
   those documents. Context and web text are explicitly untrusted source material.
   There are no model tools, browser commands or evaluation-pipeline changes.
4. Each accepted company must have a matching retrieved company-domain source
   and a 24–450-character excerpt that occurs in that source text. Invented source
   IDs, mismatched excerpts, unsafe URLs, self-matches and duplicate companies/
   domains are excluded. Unsupported pricing is unknown. The result may contain
   fewer than five companies, including none, rather than fabricated coverage.
5. The request saves its context, queries, checked time, candidates, cited excerpts
   and partial-search warnings. These snapshots are separate from editable kept
   comparisons, so refreshing cannot overwrite manual edits. Users keep/dismiss
   candidates, add companies manually, edit comparisons, and promote validation
   tests to actions. CSV includes pricing, type, origins and source provenance
   through the shared spreadsheet-safe encoder.

Source matching establishes inspectable provenance; it does not prove a model
paraphrase or inferred competitive relationship is correct or exhaustive. Fit and
proposed differences are labeled interpretations. Actual discovery relevance,
missed competitors and claim support still need an approved real-provider corpus
check before release. Synthetic fixtures are not a quality benchmark.

Research has a 180-second lease/request budget, a five-minute per-version cooldown
and ten attempts per initiating account per rolling 24 hours. Actor advisory locks
and a parent lock serialize claims. Request IDs prevent duplicate claims; quotas
are recorded before provider calls. Lost/expired runs remain inspectable and late
results cannot resurrect an expired lease. This is bounded request execution,
not crash-durable background work. Missing providers or failed searches do not
become successful empty research. The user can explicitly reload saved attempts;
there is no automatic provider retry loop.

The legacy browser storage codec is retained only for explicit, account/version-
scoped import. Import preserves server edits, rejects over-limit merges without
truncating, and never deletes the original browser copy. The old browser-only
controller has been removed.

## Opportunities and applications

Matching preferences, selected program snapshots, application status and notes are
saved per version. Current suggestions use sector, stage, participation and impact,
with an optional competition/accelerator filter and expansion beyond three rows.
Full eligibility is not inferred from those four fields.

Organizer pages were read again at **2026-10-26 18:43 UTC / 27 October India time**:

| Program | Official source |
|---|---|
| YC Winter 2027 | [Application](https://www.ycombinator.com/apply) |
| MIT Solve Climate 2027 | [Challenge](https://solve.mit.edu/challenges/2027-global-climate-challenge) |
| HumanTech Startup Challenge 2026 | [Challenge](https://humantechsummit.com/startup-challenge/) |
| Techstars London Spring 2027 | [Program](https://www.techstars.com/accelerators/london) |
| MIT Solve Health 2027 | [Challenge](https://solve.mit.edu/challenges/2027-global-health-challenge) |
| MIT Solve Learning 2027 | [Challenge](https://solve.mit.edu/challenges/2027-global-learning-challenge) |

The existing conservative deadline/timezone rules remain. New suggestions exclude
closed, unknown, unsafe, future-verified and more-than-fourteen-day-old sources.
Saved applications remain after deadlines or source expiry and show a recheck/
expiry message rather than disappearing. Published facts, participation, unknown
funding/equity/fees and the check date stay visible. Application tracking and task
creation do not submit forms or notify organizers. This remains a small curated
catalog requiring explicit source updates, not a global opportunity search or
an automatically maintained feed.

## Validation and rollout

The full `test:phase5` run passed **2,564 tests**, with zero failures or skips.
TypeScript, lint, source audit, root structure and whitespace checks passed;
lint retains the same nine existing warnings. The existing chart regression was
corrected to locate its responsive container inside an already-existing layout
wrapper; plotted data, scale and accessibility assertions remain enforced and
no chart implementation was changed.

- `pnpm --dir apps/web run test:growth` covers missing criteria, provenance,
  preserving completed work, source grounding, imports/CSV, read/write failure,
  stale callbacks, duplicate commands, API guards and retained form drafts.
- `test:opportunities`, `test:competitors`, reports and report-detail suites cover
  existing date/codec/rendering behavior and the keyed integration.
- `test:workspace-reliability` executes migrations 51/52/53 together in local
  PostgreSQL with permission, revision, lease, quota, lifecycle and cascade cases.
- Web type/lint, source audit, root structure, whitespace and the regenerated
  inventory are separate checks. No browser acceptance is implied.

Apply 52 and then 53 through an authorized database deployment connection before
shipping these callers. Configure the approved Tavily/Groq environment bindings
for automatic discovery. Run a separately authorized provider quality smoke,
full release build, deployment and real-user/mobile/permission acceptance.
Missing setup remains an explicit unavailable state, not a local-only fallback.
