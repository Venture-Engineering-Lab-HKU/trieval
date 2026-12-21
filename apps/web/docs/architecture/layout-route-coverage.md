# Layout foundation: all-route coverage

The table accounts for all **45 `src/app/**/page.tsx` entries** after the shared
foundation, team-workspace, report/detail, review/comparison, creation/setup,
existing-version, settings-form, administration-form, reviewer-administration,
admin team-management, admin-directory, personal-directory, dashboard-workspace
and platform-analytics pattern slices, plus the research/lab/assistant and
whole-source [Phase 3 closeout](phase-3-closeout.md).
A route without its initial slash maps to
`src/app/<route>/page.tsx`, with `/`
mapping to `src/app/page.tsx`. The navigation suite compares these rows with the
actual filesystem and navigation model; it also scans all TSX files for nested
`main` landmarks. The 79 API handler files are retained, not redesigned here.

Every page is under the root AppShell. This establishes shared navigation and a
single main landmark, **not** completed interior design/accessibility acceptance.
See [owners, tokens, interaction rules and verification](layout-foundation.md).
The [team-workspace pattern map](team-workspace-patterns.md) records the subsequent
seven-page migration, read-state changes and remaining settings/detail limits.
The [report/detail reading map](report-detail-patterns.md) records four detail
route interiors and inherited lab-reader changes, with remaining form,
partial-read and production-acceptance boundaries.
The [review/comparison map](review-workflow-patterns.md) records the next four
interiors, independent review read states, native dialogs, preserved commands
and remaining creation/setup and runtime limits.
The [creation/setup map](creation-workflow-patterns.md) records four intake routes,
comparison creation, shared wizard/source patterns, preserved commands and the
write/media reliability boundaries at that slice.
The [existing-version/re-evaluation map](version-workflow-patterns.md) records the
four detail contexts, shared version/setup/progress forms, distinct command/reset
policies and reviewer read recovery, with remaining production boundaries.
The [settings-form map](settings-form-patterns.md) records account/system forms,
shared team workflow setup, common rubric/prompt controls and configuration read
recovery, without enabling dormant team tabs or changing save contracts.
The [administration-form map](admin-form-patterns.md) records reviewer assignment,
the platform user directory, team metadata, shared admin/team adapters and read
recovery, with explicit non-atomic write and remaining interior limits.
The [reviewer-administration map](reviewer-admin-patterns.md) records judge
authoring and admin human-review queues, the shared personal/admin assignment
form, independent deck/evaluator recovery and deck-keyed assignment reads.
The [admin team-management map](team-management-patterns.md) records the team
directory and embedded membership manager, per-role candidate recovery, keyed
roster reads, retained archive/add/remove commands and server-policy limits.
The [submission-directory map](submission-directory-patterns.md) records admin
submission/shortlist views, keyed read recovery, shared personal/dashboard card
inheritance, preserved grouping/export commands and source/permission limits.
The [personal-directory map](personal-directory-patterns.md) records distinct
own-submission/accessible-version sources, shared actor-keyed read recovery,
cache-bypassing explicit retries, preserved report links and server-policy limits.
The [dashboard-workspace map](dashboard-workspace-patterns.md) records six
independent source/read owners, actor/admin-tier activation, per-source recovery,
shared pane-sized composition and preserved assistant contracts with availability
context. It does not certify backend count/completeness or assistant overlay UX.
The [platform-analytics map](platform-analytics-patterns.md) records separate SDK
query/model/lifecycle/view owners, actor/selection masking, independent team-option
recovery and native chart-data counterparts. Original time/cohort/scale contracts
remain; repository-schema and metric-scope discrepancies are explicitly disclosed.
The [Phase 3 closeout](phase-3-closeout.md) records the four completed remaining
groups: research catalog/detail, assistant sandbox/native drawers, labs/dormant
team forms and the whole-source consistency gate. Structural coverage is closed;
its separate production blocker register and browser acceptance are not complete.

Context assumes a known platform actor for `/admin` and a known personal actor
for `/user`. Actual shell visibility is actor-driven, not an authorization grant
derived from a URL: a platform actor on a user URL still has admin navigation;
unknown profiles have no protected links. Footer “Yes” means eligible **below
768px only**. Public and admin contexts never have that personal footer.
Review-request highlighting assumes positive capability evidence; the link can
be absent/unavailable without changing that route's existing access rules.

Menu (17 December 2026): five items per role. Admin: Submissions, Teams
(`/user/teams`, the competition workspace; `/admin/teams` pages stay active
under it), Users, Judges, Settings. Personal: Workspace, Submissions, Teams,
My reviews, Settings (Templates live under Settings), plus Review requests only
with capability evidence. Lab pages (Active “—”) keep their URLs and access
rules; they join the menu only when `showLabs` is on in
`src/lib/workspace/navigation/config.ts`.

Interior patterns:

- **Shared**: existing shell/hero adapters now use PageFrame/PageHeader; content,
  forms, tables, panels and some loading/overlay states remain feature-owned.
- **Editor**: common viewport frame, persistent workbench header, pane-sized
  library/forms and shared controls/dialogs; Scout uses native drawers. Playground
  has separate required-read/sandbox activation and local-only approved patches.
- **Wizard**: common page/section hierarchy, pane-sized columns, labeled intake
  fields, named selection and wrapping actions; distinct route command owners
  retained. Existing-version/re-evaluation detail forms use the separate shared
  Version pattern without merging their commands.
- **Report**: common detail frame/header, reading/selection/comparison/source
  patterns adopted; Version forms below are shared, while commands and other
  feature-owned forms/read limitations remain.
- **Version**: shared labeled version dialog and personal/team setup/progress;
  admin profile-based re-evaluation remains distinct. Read-only reviewer recovery
  does not change uploads, resets, permissions or mutation retry policy.
- **Settings**: labeled account/system/team-workflow forms, common sections and
  pane-width controls; explicit required-read recovery and independent optional
  reads. Distinct SDK/profile/workflow/system save owners are retained.
- **Admin form**: shared assignment/directory/metadata presentation, pane-sized
  reviewer selection, labeled directory table/fields and explicit read recovery;
  judge-library/editor and human-review queue/form patterns are also adopted.
  Original role, SDK and PUT/PATCH/POST write owners remain separate; approval
  feedback and read changes are documented in their slice maps.
- **Comparison**: common wide reading frame/header, chart-data disclosures and
  native result/PDF dialogs; existing panel/run/history/scoring contracts retained.
- **Review**: common queue/editor/reading frames, labeled controls, native decision
  and assignment form, explicit read errors and stale-response protection; route
  mutation/access owners retained.
- **Team**: shared cohort frame/header/secondary navigation, panels, status/metric
  patterns and explicit read states adopted; original management guards retained.
  Admin directory and embedded people patterns now have associated search, shared
  table/list controls and independent read recovery. Workflow setup uses the
  Settings pattern; dormant rubric/instruction forms use shared controls and
  labelled/selected-state patterns without enabling their tabs or changing save
  owners. Scoped submission adopts the
  Report reading pattern, retaining its team-ID-keyed read context.
- **Directory**: common submission sections/cards, labeled pane-sized filters,
  pagination and semantic shortlist table; explicit read recovery and current-
  output export barriers. Original grouping, ranking and CSV owners remain distinct.
  Personal grouped and accessible per-version directories retain separate
  projections, with actor-keyed recovery and truthful scope/count labels.
- **Dashboard**: common wide frame/header/sections, semantic shortcut/work lists,
  independent source states and recovery; original analytics gate, projections
  and assistant contracts retained, with explicit source availability context.
- **Analytics**: common metric/panel/range controls, associated team filters,
  chart-data disclosures and semantic report/pipeline/judge panels. Scoped read
  states and independent option recovery replace false zero/empty failures;
  original query/calculation policies and metric-scope limitations remain.
- **Research**: separate actor/selection read and feature views; associated
  catalog filters, native chart data, limited-row scope disclosure, artifact
  preview/download lifecycle and unchanged scientific publication/provenance.
- **Lab**: shared admin frame/controls with separate diagnostic models, commands
  and views; original environment/provider/access/score policies retained.
- **Public**: landing/auth remain standalone compositions; auth heading fixed.
- **Redirect**: existing admin-home redirect and loader, no new dashboard.

| Route | Context | Active global destination | Mobile footer | Interior pattern |
|---|---|---|---|---|
| `/` | public | — | No | Public landing |
| `/admin` | admin | — | No | Redirect |
| `/admin/analytics` | admin | — | No | Analytics; scoped required-read recovery, independent team options and native chart data; original metric scopes retained (lab: menu only when `showLabs` is on) |
| `/admin/comparison-groups` | admin | — | No | Shared admin; native creation dialog and labeled pane-sized queue (lab: menu only when `showLabs` is on) |
| `/admin/comparison-groups/[id]` | admin | — | No | Comparison; chart data, result/PDF/add/export/panel dialogs adopted; form interiors owned (lab: menu only when `showLabs` is on) |
| `/admin/decks/[id]/assign` | admin | System | No | Admin form; shared reviewer panel, required-read recovery; original SDK writes |
| `/admin/decks/[id]/results` | admin | System | No | Report + Version; shared version form, distinct profile-based re-evaluation |
| `/admin/experiments` | admin | — | No | Research; scoped read recovery, labelled catalog filters/count scope and native chart data (lab: menu only when `showLabs` is on) |
| `/admin/experiments/[id]` | admin | — | No | Research; detail tabs, artifact preview activation and unchanged provenance (lab: menu only when `showLabs` is on) |
| `/admin/gemini-pdf-lab` | admin | — | No | Lab; separate model/command/view; Report reader inherited; diagnostic policy unchanged (lab: menu only when `showLabs` is on) |
| `/admin/human-assignments` | admin | — | No | Admin form; independent reads, deck-keyed queue and shared assignment dialog (lab: menu only when `showLabs` is on) |
| `/admin/judges` | admin | System | No | Admin form; library/detail and native persona editor, draft-preserving recovery |
| `/admin/new-submission` | admin | Submissions | No | Wizard; labeled creation/setup, shared judge/progress and explicit reviewer read states |
| `/admin/quality-lab/fact-judges` | admin | — | No | Lab; separate model/command/view; fact-sheet judges behind a super-admin API switched on in its config file, not in navigation (lab: menu only when `showLabs` is on) |
| `/admin/settings/evaluation` | admin | System | No | Settings; shared rubric/judge/prompt/guidance forms and independent group recovery |
| `/admin/shortlist` | admin | — | No | Directory; labeled automatic controls, keyed recovery, semantic ranking table; server rules retained (lab: menu only when `showLabs` is on) |
| `/admin/submissions` | admin | System | No | Directory; shared cards/filter/pagination/read states; original unfiltered evaluation export |
| `/admin/teams` | admin | All teams | No | Team directory; semantic table, status-keyed recovery and retained archive command |
| `/admin/teams/[id]` | admin | All teams | No | Team + Settings workflow + Admin metadata; people lists/read recovery adopted, activity placeholder retained |
| `/admin/teams/new` | admin | All teams | No | Shared creation frame, labeled fields and inline errors |
| `/admin/upload` | admin | Submissions | No | Wizard; labeled PDF/image queue, existing SDK/version intake |
| `/admin/upload-video` | admin | Submissions | No | Wizard; labeled URL/file intake and named source selection |
| `/admin/users` | admin | Users | No | Users table with an Admin switch per person; read recovery; original PATCH |
| `/auth/login` | public | — | No | Public auth |
| `/submit/[token]` | public | — | No | Public founder submit link (no account): one PDF, private replace link |
| `/auth/signup` | public | — | No | Public auth |
| `/user` | personal | Home | Yes | Home; the managed team closing soonest, one place to score a deck, what needs you, other teams and latest reports; independent source recovery |
| `/user/evaluation-profiles` | personal | Settings | No | Templates list and editor (Scoring parts, Judges, Questions) with the native Scout drawer |
| `/user/evaluation-profiles/assistant-playground` | personal | Settings | No | Editor sandbox; scoped read recovery, local-only patch/reset and native Scout drawer |
| `/user/human-review` | personal | Reviews | Yes | Review management; independent read states, shared assignment dialog/status; approval commands retained |
| `/user/new-submission` | personal | Submissions | No | One page: add decks, how to score, one button; then one progress row per deck |
| `/user/reviews` | personal | Reviews | Yes | Review list (to do, done); shared error/retry states |
| `/user/reviews/[id]` | personal | Reviews | No | Review reading/form; labeled rubric/feedback, native decision, draft/final actions |
| `/user/settings` | personal | Settings | Yes | Settings on one panel: details, password, templates list |
| `/user/submissions` | personal | Submissions | Yes | Own decks table; owned read recovery, actor-keyed state and original login redirect |
| `/user/submissions/[id]` | personal | Submissions | Yes | Report + Version; shared setup/progress and reviewer recovery; personal commands retained |
| `/user/team-submissions` | personal | Submissions | Yes | Directory; labeled accessible-version filters/cards, auth-aware recovery and original conditional report links |
| `/user/team-submissions/[deckId]` | personal | Submissions | Yes | Report + Version; shared forms/reviewer recovery; standalone actions retained |
| `/user/teams` | personal | Teams | Yes | Team table with your role; New team opens its own page |
| `/user/teams/new` | personal | Teams | Yes | New team: name, closing date and who scores; creates through the cohort command |
| `/user/teams/[id]` | personal | Teams | Yes | Entry: opens the leaderboard for managers and the decks for everyone else |
| `/user/teams/[id]/analysis` | personal | Teams | Yes | Team analytics; failure/retry and trend-data table |
| `/user/teams/[id]/leaderboard` | personal | Teams | Yes | Team leaderboard by panel score: stats, track, shortlist line, export; not-ranked list with reasons |
| `/user/teams/[id]/rubric` | personal | Teams | Yes | Blind rubric study: AI rubric scores with names hidden beside imported human scores |
| `/user/teams/[id]/members` | personal | Teams | Yes | Team people: invite row, members with Remove, waiting to join; independent read states |
| `/user/teams/[id]/settings` | personal | Teams | Yes | Team setup on one panel: name, submit link, dates, tracks, who scores, template, Duplicate team; retained management gate |
| `/user/teams/[id]/submissions` | personal | Teams | Yes | Team decks table with status filters; shared read states |
| `/user/teams/[id]/submissions/[deckId]` | personal | Teams | Yes | Team-scoped Report + Version; shared forms/reviewer recovery; keyed context and management guards retained |

The role/server gates, route parameters, team secondary-navigation visibility and
domain request/job/persistence behavior remain with their existing owners. This
matrix is a shell/pattern migration record, not a permission matrix, deployment
checklist or claim that every visual state has been exercised in a browser.
