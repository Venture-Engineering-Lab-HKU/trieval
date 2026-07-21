# TriEval Product Polish Defect Register

Status: Wave 0 source baseline complete — visual verification pending

Started: 2026-07-21

Visual capture: Pending — in-app Browser unavailable

Product-code changes: None

## Severity

- `P0 Presentation blocker`: prevents a dependable preview or completion of the main demonstration
- `P1 Major`: materially slows, confuses, or blocks a common journey
- `P2 Moderate`: noticeable inconsistency or friction with a usable workaround
- `P3 Polish`: visual or wording refinement with limited journey impact
- `Pending`: requires rendered-page or real-data verification

## Evidence Summary

- 41 page routes inventoried
- 36 pages reference the shared full-page `PageLoader`
- 69 pitch-specific phrase matches found across 23 app/component source files
- 12 app/component files contain fixed minimum-width layouts requiring responsive verification
- User workspace initiates six data requests; global user navigation can initiate two overlapping capability requests
- Product code has not been modified during this pass
- Header inventory: 7 `AdminOperationsHero`, 1 `AnalyticsHero`, 2 shared `SettingsHero`, 8 shared `SubmissionsHero`, 4 `TeamDetailShell`, 11 one-off, and 8 redirect/wizard/no-standard-header pages
- Detailed source comparison: `reports/product-polish/header-copy-consistency-review.md`

## Confirmed Cross-Product Defects

| ID | Severity | Area | Confirmed source behavior | User impact | Recommended direction | Evidence |
|---|---|---|---|---|---|---|
| LOAD-001 | P1 | Loading | `PageLoader` replaces the content region with a viewport-height animated loader. It is referenced by 36 of 41 page routes. | Navigation repeatedly loses context and can feel slower than the underlying request. | Keep the application/page shell visible and introduce route- and section-shaped skeletons. | `src/components/layout/page-loader.tsx:5-19` |
| LOAD-002 | P2 | Loading semantics | Team analytics, people, and submissions sometimes use the same dashed `EmptyState` component for loading and empty conditions. | Loading and “nothing exists” look structurally identical. | Add a dedicated section skeleton/loading component; reserve empty states for completed empty responses. | `src/app/user/teams/[id]/page.tsx:94`, `members/page.tsx:99`, `submissions/page.tsx:92` |
| LOAD-003 | P2 | Motion | The shared loader contains continuous animation with no reduced-motion branch. | Motion-sensitive users cannot suppress a common full-screen animation. | Add `prefers-reduced-motion` behavior and a non-animated status treatment. | `src/components/layout/page-loader.tsx:33-108` |
| PERF-001 | P1 | Caching/startup | `ServiceWorkerCleanup` deletes every origin cache on mount, even when no service worker is registered. If a registration exists it unregisters it and reloads once. | Defeats useful caching and can introduce avoidable startup work or reloads. | Restrict cleanup to a versioned one-time migration, then remove the global cleanup component. | `src/components/layout/service-worker-cleanup.tsx:8-55` |
| PERF-002 | P1 | Workspace requests | User workspace starts six API requests. Failures are converted to fallback empty data. | Slowest initial requests delay useful content; outages can look like an empty account. | Provide one workspace summary endpoint or cache shared capability data; expose section errors independently. | `src/app/user/page.tsx:130-137`, `239-279` |
| PERF-003 | P2 | Duplicate capability requests | Navigation requests active cohorts and pending human-assignment requests to decide whether to show one item, while the workspace requests overlapping data. | Extra authenticated work on initial navigation and duplicated backend load. | Return role capabilities with the authenticated profile/session or cache a compact capability response. | `src/components/layout/navigation.tsx:63-94`; `src/app/user/page.tsx:241-244` |
| PERF-004 | P2 | Team entry bundle | The default team route imports Recharts and renders analysis as the first team destination. | A task-oriented team entry pays chart code/rendering cost before the user chooses analytics. | Make Overview lightweight; defer detailed charts to a secondary section or lazy-loaded panel. | `src/app/user/teams/[id]/page.tsx:5-16`, `75-236` |
| PERF-005 | P1 | Multi-material submission | Material creation iterates through selected shelf items sequentially; each upload and submission record is awaited before the next begins. | Multi-file submissions take the sum of every item’s upload/API latency. | Add bounded parallelism with per-item status and safe partial-failure recovery. | `src/app/user/new-submission/page.tsx:271-405` |
| PERF-006 | P2 | Evaluation polling | Active jobs are polled every 2.5 seconds from the submission screen. | Repeated background requests increase load; progress may lag and duplicate if several screens poll. | Centralize job observation, stop reliably, pause when hidden, and prefer server events when available. | `src/app/user/new-submission/page.tsx:185-209` |
| ERR-001 | P1 | Error states | Workspace `fetchJson` returns empty fallback data on HTTP, JSON, and network errors. | Users can interpret a service failure as deleted or missing work. | Store per-section loading/error/data state and offer retry without discarding previously loaded data. | `src/app/user/page.tsx:130-137` |
| ERR-002 | P2 | Team data errors | Team provider catches submission/member/analytics failures, writes empty/null values, and mainly communicates through temporary toasts. | A failed request can become an apparently empty permanent page after the toast disappears. | Preserve stale data and render persistent inline error/retry states. | `src/app/user/teams/[id]/_components/team-workspace-provider.tsx:91-178` |
| NAV-001 | P1 | Global navigation | User navigation exposes 7–8 primary items; admin navigation exposes 12 ungrouped primary items. | Users must scan product structure instead of following task-based priorities; admin navigation risks overflow. | Reduce primary navigation and group specialist/admin tools under a secondary menu. | `src/components/layout/navigation.tsx:14-39` |
| NAV-002 | P1 | Team journey | Selecting a team lands on `Analysis`, while the common operational flow is submissions, people, setup, and next actions. | First-time users meet charts before understanding the team’s current status or next task. | Replace `Analysis` entry with a lightweight role-aware Overview; retain analytics as detail. | `src/app/user/teams/[id]/_components/team-detail-ui.tsx:84-89` |
| NAV-003 | P1 | Team submissions | Team submissions offers CSV export and missing-video email actions but no contextual add-material/new-evaluation action. | Contributors can reach the correct team but must leave it and rediscover the global submission flow. | Add a permission-aware `Add material` action that preselects the current team. | `src/app/user/teams/[id]/submissions/page.tsx:70-86` |
| NAV-004 | P2 | Specialist labs | Quality Lab and Gemini Lab are unconditional admin navigation items. Their supporting dev APIs are production-flag dependent. | A completed tool can still become a dead destination when its endpoint is disabled; both compete with daily admin work. | Verify each lab, reflect availability in navigation, and group both under specialist Admin tools. | `src/components/layout/navigation.tsx:23-24`; `src/app/api/dev/calibrated-evaluation/route.ts:22`; `gemini-direct-pdf-lab/route.ts:16` |
| NAV-005 | P1 | Information architecture | `New Submission` and `Submissions` are equal navigation items; `Reviews` and conditional `Human Review` are difficult to distinguish; `Profiles` exposes internal product language. | A new user must learn the implementation structure before completing a task. | Reduce primary navigation to tasks, make `Add materials` a primary action, and group configuration/administration separately. | `src/components/layout/navigation.tsx:14-39` |
| TEAM-001 | P0 | Team access | `/user/teams` loads `/api/cohorts`, whose non-super-admin scope includes only cohorts the user manages. Ordinary cohort membership is not included, even though `/api/user/team-contexts` does include member teams. | A contributor/evaluator can see that team access exists elsewhere in the product but receive an empty `My teams` page. | Use one membership-aware team-directory contract for managed and joined teams, including the current user's role and permitted actions. | `src/lib/workspace/user-team-cohorts-client.ts:14-21`; `src/app/api/cohorts/route.ts:50-56`; `src/app/api/user/team-contexts/route.ts:22-76` |
| TEAM-002 | P0 | Team access | Team detail loads `/api/cohorts/[id]`, which authorizes only super admins or cohort owners/admins. Ordinary members are rejected before the team record is read. | The proposed contributor journey cannot open the shared team workspace from a direct link. | Separate team read access from team management access: members may read the permitted workspace, while settings/membership mutations remain role-gated. | `src/app/api/cohorts/[id]/route.ts:9-28`; `src/app/user/teams/[id]/_components/team-workspace-provider.tsx:91-107` |
| TEAM-003 | P1 | Team analytics | The default team page asks the admin-only analytics endpoint for cohort analytics. Non-admin members cannot satisfy `adminRoles()`. | Even if team detail read access is corrected, contributor/evaluator entry would fail the default Analysis content. | Make Overview role-aware and expose a member-safe summary; keep management analytics behind explicit permissions. | `src/app/user/teams/[id]/_components/team-workspace-provider.tsx:109-122`; `src/app/api/admin/analytics/route.ts:87-105`; `src/lib/server-auth.ts:194-196` |
| COPY-001 | P1 | Product positioning | 69 pitch-specific phrase matches appear across 23 source files, including general submission and team screens. | The product appears limited to pitch decks despite supporting images, video, Docs/Slides, and custom evaluation templates. | Introduce general material/evaluation terminology and retain pitch copy only in the venture template context. | Static `rg` inventory; key page `src/app/user/new-submission/page.tsx:638-760` |
| COPY-002 | P2 | Role language | General team UI uses `Entrepreneur` as the submission-owner label. | Non-venture programs may not recognize themselves in the product. | Use Contributor/Submitter in general UI while retaining the internal role value for compatibility. | `src/app/user/teams/[id]/members/page.tsx:98-128` |
| COPY-003 | P1 | Team material assumptions | Team submissions treats pitch-video coverage as a universal metric and action. | Image/document evaluation teams see irrelevant missing-video requirements. | Make requirements derive from the active evaluation template/program configuration. | `src/app/user/teams/[id]/submissions/page.tsx:37-65`, `88-116` |
| COPY-004 | P2 | Data accuracy | Team submissions prints “Last updated” using the current browser time instead of the newest record timestamp. | Creates false freshness and can undermine confidence in the data. | Use the newest server-provided update timestamp or remove the statement. | `src/app/user/teams/[id]/submissions/page.tsx:172-175` |
| COPY-005 | P1 | Supported capability | Landing and submission copy says `PDF and video pitches`, `pitch deck`, and `pitch materials` despite image, video, Docs/Slides, and custom-template support. | Users with non-pitch materials may conclude the product is not for them. | Use neutral material/evaluation copy globally; keep venture-specific language inside the venture template. | `src/app/page.tsx`; `src/app/user/new-submission/page.tsx` |
| COPY-006 | P2 | Role naming | `Judge`, `Reviewer`, and `Evaluator` are mixed across global flows; `Entrepreneur` and `founder` appear in general UI. | Roles feel program-specific and the same person appears to have different jobs across pages. | Standardize global roles to Evaluator and Contributor/Submitter; permit profile-defined labels only when configured. | Static source inventory; review, team, profile, and assignment surfaces |
| COPY-007 | P2 | Configuration naming | `Profiles`, `Evaluation Profiles`, `Reviewer setup workbench`, and `evaluation template` refer to the same or adjacent configuration concept. | Users cannot predict where evaluation criteria are created or changed. | Standardize the product concept to `Evaluation templates`. | `src/app/user/evaluation-profiles/page.tsx`; global navigation |
| COPY-008 | P2 | Section naming | Team `Setup` contains a `Setup` heading and an `Evaluation setup` panel, while account/admin areas use `Settings`. | Repeated or competing labels weaken hierarchy. | Use `Team setup` as the section; give each panel a task-specific title. | `src/app/user/teams/[id]/settings/page.tsx` |
| HEAD-001 | P1 | Page headers | At least five shared header systems plus 11 one-off headers are used across 41 routes. They differ in radius, title scale, spacing, content order, and action placement. | Moving between pages feels like moving between separate products. | Define one page-header contract with a small set of intentional variants. | Header inventory in `header-copy-consistency-review.md` |
| HEAD-002 | P2 | Content alignment | Page shells use multiple maximum widths and different horizontal padding scales. | Logo, title, panels, and data columns visibly shift between destinations. | Adopt one global content grid with documented wide/data exceptions. | Shared layout components and one-off route shells |
| HEAD-003 | P1 | Team headers | Team pages render a breadcrumb/tab card and a separate section-title card. | Useful content begins lower on the page and the title hierarchy feels duplicated. | Merge team identity, section title, navigation, and primary action into one responsive header region. | `src/app/user/teams/[id]/_components/team-detail-ui.tsx` |
| HEAD-004 | P1 | Settings consistency | Account Settings, admin Evaluation Settings, Team Setup, and Evaluation Profiles use different header and workspace patterns. | Configuration features do not feel related and are harder to learn. | Separate account/system settings from evaluation templates and make each family internally consistent. | Settings and evaluation-profile route families |
| HEAD-005 | P2 | Settings utility | Account Settings hero contains three large status cards for account name, team count, and email state. | The header is tall without accelerating the user's main settings tasks. | Reduce it to title, short guidance, and only a truly actionable status warning. | `src/app/user/settings/page.tsx` |
| UI-001 | P2 | Surface language | Most major surfaces use 24–30px radii, while Evaluation Profiles uses many 8–10px surfaces and a custom action strip. | One key product area looks visually detached from the rest. | Use the shared surface/radius/token system during page-family normalization. | `src/app/user/evaluation-profiles/page.tsx` |
| UI-002 | P2 | Semantics | Shared card titles are styled `div` elements; custom tabs and several dialogs do not consistently provide their native interaction semantics. | Visual hierarchy and keyboard/assistive behavior can diverge. | Correct the primitives first, then inherit behavior across pages. | Shared card/tab/modal components and custom route implementations |
| UX-001 | P1 | Route states | No shared route-level `loading`, `error`, or `not-found` experience was found. | Pages independently hide, flatten, or omit failure/loading states. | Add consistent route and section state patterns without obscuring the current page context. | App Router source inventory |
| RESP-001 | P1 | Mobile tables | Team submissions uses a 980px minimum-width table; people and report tables use 720–760px minimum widths. | Mobile and portrait-tablet users must horizontally pan dense operational content. | Design a card/row-summary pattern for narrow screens, with deliberate table scrolling only for secondary detail. | `team submissions:108`; `members:152,183`; `team overview:203` |
| A11Y-001 | P2 | Team creation | The create-team form uses placeholders without persistent visible labels. | Field meaning disappears after typing and is weaker for assistive technology. | Add visible labels/descriptions and connect validation messages. | `src/app/user/teams/page.tsx:189-205` |
| A11Y-002 | P2 | Modal behavior | Team create modal has dialog semantics but source shows no Escape handler, focus trap, or focus return. | Keyboard users can lose context or tab behind the modal. | Move the form into the shared accessible modal primitive with focus management. | `src/app/user/teams/page.tsx:164-223` |
| BUILD-001 | P0 | Preview reliability | Production build and TypeScript validation fail due missing imports in a dev route and numbered copy route. | A dependable presentation preview cannot be produced from the current tree. | Fix build ownership in a separate minimal change before presentation deployment. | `src/app/api/dev/deck-analysis-test/route.ts:2`; `src/app/api/human-assignment-requests/route 2.ts:4` |

## Team Journey Review

| Step | Current route | Source health | Confirmed friction | Visual status |
|---|---|---|---|---|
| 1. Enter product | `/` | Needs work | Landing is client/auth coupled, uses loading text, and leads with pitch-specific positioning. | Capture pending |
| 2. Sign in | `/auth/login` | Source review started | Basic route exists; full rendered hierarchy and validation behavior require capture. | Capture pending |
| 3. Workspace | `/user` | Needs work | Six initial data requests, full-page loader, silent empty fallbacks, pitch-specific dashboard copy. | Capture pending |
| 4. Choose team | `/user/teams` | Blocked for member roles | Clear team cards and create action for managers, but the backing API omits teams where the user is only a member. | Capture pending |
| 5. Team entry | `/user/teams/[id]` | Blocked for member roles | Team record and default analytics endpoints are management-scoped, so the contributor/evaluator team journey is not currently reachable. | Capture pending |
| 6. Team setup | `/user/teams/[id]/settings` | Mixed | Dedicated setup exists; evaluation-template naming and first-time guidance require verification. | Capture pending |
| 7. Invite people | `/user/teams/[id]/members` | Needs work | Functional invite flow; venture-specific role wording and wide tables. | Capture pending |
| 8. Find submissions | `/user/teams/[id]/submissions` | Needs work | No add-material CTA; universal pitch-video metrics; wide table; false freshness label. | Capture pending |
| 9. Add material | `/user/new-submission` | Needs work | Broad input support exists; copy remains pitch-specific and multi-item creation is sequential. | Capture pending |
| 10. Configure evaluation | `/user/new-submission` setup phase | Mixed | Team/profile-aware configuration exists; information density and mobile interaction require capture. | Capture pending |
| 11. Follow progress | `/user/new-submission` progress phase | Mixed | Job events and retry exist; 2.5s polling and persistent-progress behavior need verification. | Capture pending |
| 12. Read results | `/user/teams/[id]/submissions/[deckId]` | Source review pending | Large combined detail/evaluation screen; responsive and loading behavior not yet verified. | Capture pending |

## Page Inventory

The `Initial source flag` column is triage, not a visual verdict.

| Route | Group | Initial source flag | Visual state |
|---|---|---|---|
| `/` | Public | Pitch-only positioning and client loading | Pending |
| `/auth/login` | Auth | Validation/recovery journey needs review | Pending |
| `/auth/signup` | Auth | Role/copy/onboarding journey needs review | Pending |
| `/user` | User core | Six requests, full loader, silent fallbacks | Pending |
| `/user/new-submission` | User core | Pitch copy, sequential multi-item work, polling | Pending |
| `/user/submissions` | User core | Pitch copy and full loader | Pending |
| `/user/submissions/[id]` | User core | Large page; revised-pitch copy | Pending |
| `/user/reviews` | Reviews | Loading and empty state need verification | Pending |
| `/user/reviews/[id]` | Reviews | Pitch-specific guidance; form behavior needs review | Pending |
| `/user/human-review` | Reviews | High request count and full loader | Pending |
| `/user/settings` | Account | Full loader; terminology and responsive form review | Pending |
| `/user/evaluation-profiles` | Templates | 1,798-line page; template language mixed with pitch defaults | Pending |
| `/user/evaluation-profiles/assistant-playground` | Templates | Specialist surface and loading behavior | Pending |
| `/user/team-submissions` | Compatibility/team | Route purpose overlaps team workspace | Pending |
| `/user/team-submissions/[deckId]` | Compatibility/team | Large duplicate-style detail journey | Pending |
| `/user/teams` | Teams | Full loader and create-modal accessibility | Pending |
| `/user/teams/[id]` | Teams | Analysis-first, chart-heavy entry | Pending |
| `/user/teams/[id]/submissions` | Teams | No add CTA, pitch-video assumption, wide table | Pending |
| `/user/teams/[id]/submissions/[deckId]` | Teams | Large combined detail/evaluation page | Pending |
| `/user/teams/[id]/members` | Teams | Venture role copy and wide tables | Pending |
| `/user/teams/[id]/settings` | Teams | Template/setup guidance needs verification | Pending |
| `/admin` | Admin | Redirect/loader-only entry | Pending |
| `/admin/new-submission` | Admin | Pitch copy and high request/action density | Pending |
| `/admin/submissions` | Admin | Pitch copy, full loader, mobile list/table review | Pending |
| `/admin/decks/[id]/assign` | Admin | Full loader and pitch version label | Pending |
| `/admin/decks/[id]/results` | Admin | 1,695-line page, multiple requests, revised-pitch copy | Pending |
| `/admin/teams` | Admin | Mixed loader patterns | Pending |
| `/admin/teams/new` | Admin | Venture-specific team description | Pending |
| `/admin/teams/[id]` | Admin | Multiple data calls and large management surface | Pending |
| `/admin/comparison-groups` | Admin | Dense workflow, pitch copy, full loader | Pending |
| `/admin/comparison-groups/[id]` | Admin | 2,375-line page and dense multi-step state | Pending |
| `/admin/human-assignments` | Admin | Multiple calls and full loader | Pending |
| `/admin/judges` | Admin | Large management page and full loader | Pending |
| `/admin/users` | Admin | Mixed full/section loading | Pending |
| `/admin/analytics` | Admin | Full loader and chart-heavy surface | Pending |
| `/admin/shortlist` | Admin | Full loader; table responsiveness pending | Pending |
| `/admin/settings/evaluation` | Admin | Full loader and dense editor | Pending |
| `/admin/quality-lab` | Specialist | Production availability differs by environment flag | Pending |
| `/admin/gemini-pdf-lab` | Specialist | Production availability differs by environment flag | Pending |
| `/admin/upload` | Specialist | Purpose overlaps new submission | Pending |
| `/admin/upload-video` | Specialist | Purpose overlaps new submission | Pending |

## Items Requiring Screenshot Evidence

- Typography, line length, hierarchy, and text wrapping
- Spacing, alignment, radius, and visual-system drift
- Actual contrast against rendered backgrounds
- Navigation overflow and mobile-menu usability
- Table/card reflow at each target viewport
- Modal clipping, focus order, and keyboard traps
- Chart labeling and tablet readability
- Loading transitions and layout shift
- Report density and presentation legibility
- Touch-target size and visible focus treatment

## Next Review Batch

Before product-code changes, complete the Wave 1 screenshot capture when Browser access is available and convert `Pending` items into verified defects or cleared checks. The first proposed implementation batch will then contain only:

1. Build/preview reliability required for the presentation
2. Shared loading-state foundation
3. Team Overview and contextual Add Material journey
4. General material/evaluation copy foundation
5. Verified request deduplication for workspace entry
