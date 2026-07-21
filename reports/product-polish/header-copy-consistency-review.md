# TriEval Header, Copy, and UI Consistency Review

Status: Source-confirmed review; rendered screenshot verification remains pending

Date: 2026-07-21

Product-code changes: None

## Correction to the earlier summary

The earlier summary was too compressed. It named a few high-impact functional defects but did not show the much larger consistency problem that exists across the product. The team-access item was also described in implementation language instead of user language.

This report expands the findings without changing application code.

## What the team-access problem means in plain English

The product currently uses two different answers to the same question: “Which teams belong to me?”

- One part of the product includes teams a person manages **or has joined**.
- The `My teams` page includes only teams the person manages.
- A normal invited member can then be refused by the team-detail endpoint even when they have the direct link.
- The first team page also requests admin-only analytics, so it is unsuitable as the entry page for a contributor or evaluator.

The likely real-user experience is: someone accepts an invitation, sees signs elsewhere that they belong to a team, opens `My teams`, and finds nothing—or follows a direct link and gets rejected.

“Unify team membership and access rules” therefore means:

1. Show every team the user manages **or belongs to** in one team directory.
2. Let an invited member open the parts of that team their role permits.
3. Keep destructive or administrative actions—invites, role changes, and setup—restricted to team admins.
4. Do not make an admin analytics endpoint the first screen every role must open.

This is not a visual-polish task. It is a broken journey and should be handled separately from cosmetic work.

## Header systems found

There is not one consistent page-header system. The 41 routes currently break down into several families:

| Header family | Pages found | Main characteristics |
|---|---:|---|
| `AdminOperationsHero` | 7 | 24px radius, 3xl/4xl title, 1760px shell, 4/6/8 outer padding |
| `AnalyticsHero` | 1 | 30px radius, 4xl/5xl title, 1760px shell, 6/8/10 outer padding |
| Shared `SettingsHero` | 2 | Uses the 30px `UserPageHeader`, usually with extra summary cards |
| Shared `SubmissionsHero` | 8 | Uses the 30px `UserPageHeader` inside a 1680px shell |
| `TeamDetailShell` | 4 | Separate 24px breadcrumb/tab card followed by another 24px section-header card |
| One-off page headers | 11 | Each chooses its own title size, radius, spacing, actions, and information hierarchy |
| Redirect, wizard, or no standard header | 8 | Includes pages where a sidebar or custom screen acts as the page title |

This creates several visible shifts when moving around the site:

- Content widths change between roughly 1440, 1540, 1680, 1720, 1760, and unbounded layouts.
- Left alignment changes because shells use different horizontal padding.
- Major heading sizes range from about 28px to 60px.
- Corners jump between roughly 8px, 24px, and 30px.
- Some pages have one hero, team pages have two stacked header-like cards, and other pages use a bare title/action row.
- Primary actions move between the hero, a second toolbar, a panel header, and the body.

This is a confirmed structural inconsistency in source. Screenshots are still required to judge the exact visual severity, wrapping, and contrast.

## Settings is a clear example

The Settings-related pages do not behave like one connected area.

### Account settings

`/user/settings` uses a large shared hero containing the title, description, and three status cards: account name, team count, and email status. Those cards make the header substantially taller, but they do not help the user complete the main settings tasks below.

### Evaluation settings

`/admin/settings/evaluation` uses the same general Settings shell, but adds a sidebar workspace and a denser editor. It therefore feels like a different product area despite using the same large hero.

### Team settings

`/user/teams/[id]/settings` is called `Setup` in the team navigation, then shows another `Setup` heading, then an inner panel called `Evaluation setup`. The repeated naming does not create a clear hierarchy. This page also uses the double-card Team header instead of the Settings header.

### Evaluation profiles

`/user/evaluation-profiles` is placed inside a Settings shell but does not use the shared Settings hero. It has a custom bare header, the label `Reviewer setup workbench`, smaller 8–10px surface radii, and a different action-strip treatment.

The resulting user-facing vocabulary is also inconsistent:

- Global navigation: `Settings`
- User navigation: `Profiles`
- Team navigation: `Setup`
- Page title: `Reviewer setup workbench`
- Product concepts: `Evaluation Profiles`, `Profiles`, and `evaluation templates`

A simple system should choose one concept and one hierarchy. A sensible product-level choice is `Evaluation templates`; `Settings` remains account/system configuration, while `Team setup` is team-specific configuration.

## Confirmed copy and positioning defects

The application supports PDFs, images, videos, Google Docs/Slides, and customizable evaluation criteria, but general screens repeatedly describe it as pitch-deck software.

| Location | Current wording or assumption | Why it is wrong or confusing | Direction |
|---|---|---|---|
| Landing page | `Upload — PDF and video pitches` | Omits supported images and Google content; narrows the product before the user begins. | Describe material types broadly and show examples. |
| User workspace | `Track your pitch versions...` | Assumes every submission is a pitch and every sequence is a version chain. | Use submissions, materials, and evaluations. |
| New submission | `Add your pitch materials` / `Pitch input` / `Pitch received` | The main creation journey contradicts the actual multi-format capability. | Use `Add materials`, `Material input`, and `Materials received`. |
| Submission progress | `Your pitch deck has been received` / `Evaluating N pitches` | Wrong for images, video-only input, documents, or non-pitch evaluations. | Name the selected items or use `materials`. |
| Submission notes | `Anything judges should know about your pitch` | Mixes one role term with the old pitch-only model. | `Anything evaluators should know about these materials`. |
| User/admin submissions | `Manage pitch materials...` / `Upload the first pitch deck...` | Makes a general library appear venture-only and PDF-first. | `Manage submitted materials` / `Add the first material`. |
| Revision actions | `Add a revised pitch` | Not every follow-up is a pitch or a revision. | `Add another version` or `Add supporting material`, based on the action. |
| Review form | `strongest in the pitch` / `why the deck is working` / `Give the founder...` | Forces pitch/founder language into all evaluation profiles. | Make prompts template-defined or use neutral defaults. |
| Team submissions | `Pitch video` / `Pitch URL not attached` | Treats video as universally required even for document/image programs. | Derive requirements from the active template. |
| Comparison groups | `Batch-run pitch evaluations` | Narrows a reusable comparison feature to pitches. | `Batch-run evaluations`. |
| Video upload | `Video pitch` / `Upload video pitch` | Prevents the route from reading as a general video-analysis capability. | `Video material` / `Upload video`. |
| Drive errors | Supported files described as a `pitch format` | A file format is not a pitch type. | Name the supported file types directly. |

The static inventory found 69 pitch-specific phrase matches across 23 general app/component files. Some pitch wording is legitimate inside the venture-capital evaluation template; the defect is that it appears in global navigation, upload, progress, team, comparison, and review surfaces that are meant to support other use cases.

## Terminology drift

Several product concepts have three different labels:

| Concept | Labels currently mixed | User-facing decision needed |
|---|---|---|
| Person assessing work | `Judge`, `Reviewer`, `Evaluator` | Use `Evaluator` globally; keep profile-specific role labels only when configured. |
| Evaluation configuration | `Profile`, `Evaluation Profile`, `Reviewer setup workbench`, `evaluation template` | Use `Evaluation template`. |
| Team administration | `Setup`, `Settings`, `Evaluation setup` | Use `Team setup` for the section and descriptive subsection names within it. |
| Data insights | `Analysis`, `Analytics` | Use `Overview` for the team landing page and `Analytics` for detailed metrics. |
| Assigned work | `Reviews`, `Human Review`, `Human Assignments` | Separate `My reviews` from admin `Review assignments`. |
| Batch comparison | `Review Groups`, `Comparison Groups` | Choose one; `Comparison groups` is more descriptive. |
| Creation action | `New Submission`, `Add material`, `New evaluation` | Make the primary verb match the mental model; recommended `Add materials`. |
| Session action | `Logout` | Standardize to `Log out`. |
| Registration | Navigation `Sign Up`, page `Create account` | Standardize to `Create account`. |

## Navigation defects

- The user navigation contains 7–8 equal-priority items. The admin navigation contains 12 ungrouped items.
- `New Submission` and `Submissions` sit beside each other even though one is the main action inside the other concept.
- `Profiles` exposes implementation language rather than explaining what users configure.
- `Reviews` and conditional `Human Review` are hard to distinguish without product knowledge.
- Admin labs are first-class navigation destinations even when their endpoints can be disabled in production.
- The mobile menu inherits the same flat information architecture instead of progressively grouping less-common tools.
- The global navigation uses a different maximum width from several page shells, so the logo/navigation and content columns do not consistently align.

Recommended information architecture for presentation testing:

- Primary: `Workspace`, `Submissions`, `Teams`, `My reviews`
- Primary action: `Add materials`
- Secondary/account: `Evaluation templates`, `Settings`
- Admin groups: `Operations`, `People & teams`, `Evaluation`, `Insights`, `Labs`

This is a proposed direction, not an implemented decision.

## Layout, interaction, and accessibility inconsistencies

- Team pages stack a breadcrumb/tab container and a second page-title container, consuming vertical space before useful content begins.
- Evaluation profiles uses an approximately 8px radius visual language inside a product dominated by 24–30px hero surfaces.
- Wide tables have minimum widths of 720–980px. On phones, key team tasks become horizontal-scroll tasks instead of scan-and-act cards.
- Small buttons can be about 32px high, below a comfortable touch target for mobile use.
- Custom tabs are buttons without the semantic tab/tabpanel relationship.
- Several custom modal/drawer implementations do not show a focus trap, Escape handling, or focus return.
- The shared `CardTitle` is a styled `div`, so visual headings are not automatically semantic headings.
- The animated loader has no reduced-motion branch.
- There is no shared route-level `loading`, `error`, or `not-found` experience, so each page invents or omits these states.

## Loading and speed defects that affect perceived quality

- The full-page loader is referenced by 36 of 41 routes. It removes page context instead of preserving the shell and progressively revealing content.
- Workspace errors are converted into empty arrays/objects, so a failed request can look like a new or empty account.
- The user workspace starts six data requests; navigation starts overlapping capability requests.
- Multi-material creation awaits uploads and record creation sequentially, so total wait time grows with every selected item.
- Evaluation progress polls every 2.5 seconds.
- A global cleanup component deletes origin caches on mount and may unregister a service worker and reload the page.
- The default team entry imports and renders charting code before the user asks for analytics.

These findings support a loading redesign, but it should not be implemented as a decorative animation replacement. The correct sequence is to preserve navigation and header context, render page-shaped skeletons, load independent sections separately, and keep persistent retry/error states.

## Per-area source verdict

| Area | Current verdict | Most important confirmed issues |
|---|---|---|
| Public landing | Needs substantial revision | Pitch-only positioning, limited supported-format explanation, weak trust/help/legal completion. |
| Authentication | Needs review and polish | Recovery/show-password/autocomplete/verification guidance and legal context are incomplete. |
| Workspace | Major work | Too many initial requests, full-page loading, silent fallbacks, pitch copy. |
| Submissions | Major work | Terminology drift, pitch assumptions, revision naming, large detail screens. |
| New submission | Major work | Most copy contradicts broad material support; sequential processing; dense long component. |
| Teams directory | Functional blocker for members | Different membership definition from the rest of the app. |
| Team overview | Major redesign | Admin analytics first, inaccessible to normal members, chart-heavy, not task-oriented. |
| Team people | Moderate/major | Venture role label, wide tables, modal accessibility. |
| Team submissions | Major work | No add action, universal video assumption, false last-updated value, 980px table. |
| Team setup | Major consistency work | Duplicated headings, terminology mismatch, different header system. |
| Reviews | Moderate/major | Judge/reviewer/evaluator drift; founder/deck prompts in general evaluation UI. |
| Evaluation templates | Major consistency work | Custom visual system inside Settings; oversized component; confusing name. |
| Admin operations | Major IA work | 12 flat destinations, inconsistent headers, several very large dense pages. |
| Comparison groups | Major work | 2,375-line page, pitch-only language, oversized one-off hero. |
| Analytics | Moderate/major | Separate hero scale and chart-heavy rendering; mobile/label verification pending. |
| Labs/uploads | Consolidation decision | First-class navigation and overlapping creation routes create clutter. |

## What remains unverified

Because the in-app browser was unavailable, this pass does **not** claim screenshot-confirmed judgments about exact typography, color contrast, clipping, hover/focus styling, chart legibility, or real-device reflow. The source already proves the structural differences above; a rendered capture pass is still required before visual changes are approved.

## Estimated presentation-readiness effort

This is not a two- or three-fix cleanup. A realistic presentation-focused scope is approximately:

- **3–5 focused engineering days** for the highest-risk presentation path: reliable build, shared loading foundation, neutral core copy, team access/entry repair, contextual add-material action, and obvious header normalization.
- **5–8 additional engineering days** for page-family consistency, mobile table/card treatments, navigation restructuring, persistent error states, accessibility fixes, and the remaining high-traffic copy.
- **3–5 additional engineering days** for admin/specialist-page cleanup, large-page decomposition, deeper performance work, cross-browser/mobile QA, and regression fixes.

Total: roughly **11–18 engineering days** for a credible production-polish pass, depending on how much of the admin/specialist surface must be included in the presentation. This estimate excludes major backend product changes, private-storage work, and redesigning every analytical chart.

## Safe implementation order

1. Capture and approve the exact presentation journey and screenshots; do not change code during approval.
2. Create one shared page-shell/header contract and one neutral terminology map.
3. Fix the presentation build and the contributor/evaluator team-entry blockers in isolated changes.
4. Replace full-page loading only on the approved journey, then verify perceived speed and error states.
5. Normalize navigation, headers, copy, and mobile layouts one page family at a time.
6. Run desktop, tablet, mobile, keyboard, and production-build regression checks before expanding to secondary admin tools.

