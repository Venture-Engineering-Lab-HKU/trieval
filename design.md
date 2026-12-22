# TriEval web design: preservation and approval contract

## Scout in the template editor — 22 December 2026 (owner: "work on the Scout UI too ... I want Scout to actually work")

Scout's panel now follows the redesign: white panel, black "Scout" heading, the
person's words in a quiet grey bubble, Scout's reply as plain text, a change to
accept as a bordered card that shows the judges or scoring parts in full
(Reject, Ask for changes, Accept), a skeleton while it works, and one-click
suggestions picked from the state of the template. No uppercase labels, status
chips or tinted background.

Scout writes in the app's words (template, scoring part, judge, lens) and in
the house style of the ready-made judges: a first name, a lens of 2 to 4 words,
one line of background, one or two sentences on how they judge, strictness and
risk tolerance from 1 to 5, no long prompt, no invented organisation. Every
judge scores every scoring part. Scout no longer writes evaluator prompts: a
template's judges are scored on questions written when the template is saved.
The style is enforced in code (`judge-style.ts`), not only asked for.

## Menu correction — 22 December 2026 (owner feedback on the live redesign)

The owner tried the live redesign and said Reviews, Review requests and
Templates were easier to reach when each was separate: "why are you making
things complicated by putting things inside other things?" The menu is now
Home, Teams, Submissions, Reviews, Review requests, Templates, Settings, each
always shown (no item waits on a network read). Settings holds only your
details and password; the Templates page no longer has a Settings breadcrumb.
Rule going forward: a destination people use gets its own menu item; do not
fold one page inside another to shorten the menu.

## Owner-approved redesign — 21 December 2026 (owner's UI/UX thread)

The owner reviewed four rounds of mockups (the "Trieval redesign mockups"
canvas, 25 screens) and a ten-flowchart workflow page, approved both, and asked
for the build ("Okay, you can start working on this"). This supersedes earlier
entries where they differ, for the authenticated workspace and the founder
submit page. Public landing and sign-in pages are unchanged.

Decisions the owner made on the way:

- **One kind of account.** A person's role comes from the place: they manage a
  team they created, judge in a team they were invited to, and their own decks
  need no team. No account types to pick.
- **Teams, one level.** The word is "Teams" (not "Competitions"). A team has one
  purpose: one set of decks, one set of judges, one leaderboard. The next round
  is a duplicate of the team.
- **Admin is a switch on an account.** Admins keep the same menu and get one
  extra group (Users, All teams, System).
- **No tinted background and no dark green band.** Pure white page, neutral
  greys, lime for the main action, heavy black headings.
- **No full-screen spinner inside the app.** The menu and title stay and grey
  shapes hold the place of content; a refresh keeps old content with a thin line.

What was built:

- **Menu:** Home, Teams, Submissions, Reviews (only once the person has been
  asked to judge), Settings; an Admin group for system admins. Everyone lands on
  Home. The account row shows the name, the email and a log-out button.
- **Home:** greeting; the managed team closing soonest (decks in, scored, top
  score, leading three, Open leaderboard, Copy submit link); "Score a deck";
  "Needs you" (failed decks, decks waiting for your score, review requests, days
  left); other teams; latest reports. The Ask Scout button and the two charts
  left Home.
- **New submission:** one page. Drop decks (or paste a link, or try an example),
  edit each startup name, check "How to score" (add to a team or just you, who
  scores, template and judges, a note), press one button. The button creates
  each submission and starts its scoring; progress is one row per deck.
- **Teams:** a table of teams with your role; a New team page (name, closing
  date, who scores). A team has four tabs: Leaderboard (stats, track, shortlist,
  export, the lime shortlist line, not ranked yet), Decks, People (invite, members
  with Remove, waiting to join), Setup (name, submit link, dates, tracks, who
  scores, template, Duplicate team). The Overview tab is gone: a team opens on
  its leaderboard for managers and on its decks for everyone else. Analysis and
  the rubric study keep their addresses; Analysis is linked from the leaderboard.
- **Templates:** a plain list under Settings, and an editor with three tabs:
  Scoring parts (name, what it judges, each part's name, check, signals and
  weight), Judges (ready-made judges to add, and each judge on the panel:
  name, lens, background, how they judge, strictness, risk tolerance, extra
  instructions), Questions (the questions Trieval wrote on save, read-only).
  The Instructions tab, rubric name and note, rejection reasons, and a judge's
  title, organisation, years, experience level and focus areas are no longer
  shown: the question-panel scoring does not read them. Scout stays in the
  editor only.
- **Settings:** one panel: your details, password, templates.
- **Founder submit page, own Submissions, Reviews, admin Users:** restyled to
  the same language. Admin Users has an Admin switch per person.

Not built, because nothing behind it exists yet: deck and scored counts on the
Teams list; resend or cancel for an invitation; a judge's own view of one team;
"who can sign up" and a research-tools switch on System; admin "All teams" and
System keep their earlier layouts. Report pages were left for a later round by
the owner's choice. Checked in a browser with test data at 1440 and 390 pixels.

## UI/UX fixes — 21 December 2026 (owner's UI/UX thread)

The owner opened a thread to fix confusing, research-heavy screens and watch the
fixes on localhost. Small fixes only, same look: the sign-in picture no longer
covers its headline on laptop-height screens and the landing headline no longer
runs into the example card; team pages wait for sign-in before loading, so a
refreshed or shared team link no longer fails with "Authentication session
changed during request"; the Rubric tab (names-hidden study) shows for system
admins only (its URL still works); "Ai review" reads "AI review" and "Flexible
review" reads "Submitter picks review type"; the team report drops its
Average score / Pass rate / Best version strip when it would only show dashes
(panel reports); Raw data is for system admins; plainer words on Analysis,
the leaderboard's not-ranked reasons and Settings memberships; Settings gets
space under its title and loses a doubled line. Checked in a browser with test
data at 1440 pixels.

## Submission scoring line and context notes — 17 December 2026 (owner's checklist item 8)

New submission's Judge panel now opens with one line saying which scoring the
deck gets: lime "Jev panel score · ranks on team leaderboards" for the default
Pitch Deck template with default judges, grey "Custom judges or template: older
GPT scoring · not on leaderboards" otherwise (custom judges and templates used
to switch silently). The default template's words now describe the Jev panel
(four parts, one panel score). Context notes gained a hint ("Read by the judges
beside the deck, never as part of it."): Jev now receives them. Static render only.

## Menu: five items per role — 17 December 2026 (owner's checklist item 7)

The owner asked to cut the menu (19 entries across roles) to five. Admin:
Submissions, Teams, Users, Judges, Settings; Teams opens the competition
workspace (leaderboard, submit link) and the old admin team pages stay reachable
from its "Admin view" button. Everyone else: Workspace, Submissions, Teams,
My reviews, Settings; Templates moved into Settings (a "Templates" panel), and
Review requests still appears only for people who have them. Research and
diagnostic pages (Human review, Review groups, Analytics, Shortlist,
Experiments, Quality lab, Gemini lab) keep their URLs and leave the menu unless
`showLabs` is on in `apps/web/src/lib/workspace/navigation/config.ts`. Same
sidebar look; static render only.

## Founder submit link and page — 17 December 2026 (feature first, design not yet approved)

For running a competition on a team. A manager sees "Founder submit link" at
the top of the team Overview: create the link, copy or open it, turn it off,
set optional tracks; the deadline is the team's existing submission dates in
Setup. Founders open /submit/<link> without an account: the competition name,
a lime deadline pill and one form (startup name, their name, email, track if
any, one PDF up to 40 MB). After sending they get a private link to replace
their deck until the deadline; the latest deck counts. Both reuse existing
panel, input and button patterns. Static render only (1280 and 390 pixels).

## Judge scores in the Jev report's verdict band — 17 December 2026

The owner requires every judge's score on a report's first screen, without
scrolling. The dark green verdict band of the 15 December Jev report now ends
with "Judges": each judge's name and score in two columns (lime chip when the
judge would back it). A judge opens their line further down. Nothing else in
that composition changed. Static render only, at 1280 and 390 pixels.

## Team leaderboard — 17 December 2026 (feature first, design not yet approved)

The owner asked for competition features before design work and for a
leaderboard ranking every deck by panel score. A "Leaderboard" tab now sits
between Submissions and Analysis in a team (managers only): one table of
startups ranked by the panel score of their latest deck (small lime ring),
judges who would back it (pips, N of judges), the four part scores (lime at 7
and above), the judges' lowest to highest score and a link to the report, then
"Not ranked yet" with the reason (scoring, failed, old method, not scored). It
reuses the team page's panel, pill and table patterns. Its look is not yet
owner-approved; checked as a static render at 1280 and 390 pixels only.
"Shortlist top N" (number field) tints the top N rows light green and draws
one lime "Shortlist line" under them; a CSV button exports the table with
founder name and email. Same status: static render only.

## Owner-approved Jev report summary — 15 December 2026

The owner found the submission page's report too long to read: a panel summary
followed by every judge's own strengths and concerns. After reviewing a sample
built on a real deck, the owner approved this composition for reports scored by
the Jev question panel, in this order:

- a dark green verdict band: the panel score ring, one headline sentence and a
  lime pill with the verdict and how many judges would back the deck;
- "What's working" and "What holds it back" side by side: each point a card with
  the deck's own words and slide, each concern with a fix, and the remaining
  fixes in one closed disclosure;
- "The judges, one line each": a closed native disclosure per judge with name,
  lens, score (lime at 7 and above) and one sentence, opening to that judge's own
  strengths and concerns, part scores and the judge profile. Compare all judges
  stays a dialog.

This shows the panel score, which judge-owned reports previously withheld.
Reports of the shared-evidence method, and Jev reports saved before this change,
keep the existing view. The report display preferences still hide sections. The
view was checked as a static render at 1280 and 390 pixels, not in a browser
session of the running app.

## Owner-approved PDF report export — 7 December 2026

An instructor asked to send evaluation results to students as a PDF. The owner
approved this composition: the existing **Export** toolbar button opens a small
"Export results" dialog offering **PDF report** and **CSV data**. It applies to
the pages that already had Export: personal submissions, standalone team
submissions and admin results. The toolbar, its responsive behavior and the rest
of each page are unchanged. The owner then approved adding the same Export button
to the team-scoped submission page, which had none; it sits after Versions and is
shown to team managers when the version has reports. Browser acceptance of the dialog has not been performed.

## Owner-requested research UI correction — 2 November 2026

The owner rejected the editable research text, overflowing company table and
unbounded source text in the consumer application. The approved correction is
limited to market research: remove the brief editor/sidebar, derive research
from the saved submission, use full-width compact divided rows, show at most six
results initially, and reveal full evidence through closed native disclosures.
Long names, URLs and controls must wrap at narrow widths. Saved companies,
applications and optional Crunchbase settings remain available through secondary
disclosures. Keep the existing tokens, shell, reports and action plan. This is
explicit approval to correct this feature, not a wider redesign. Browser/dev-server
use remains prohibited; static tests do not establish pixel or accessibility
acceptance.

## Owner-approved discovery rebuild — 2 November 2026

The owner rejected the combined competitor/program discovery, its pill-tab and
empty/error layout, and the rerun timer, and explicitly requested a complete
implementation and visual rebuild. The owner initially selected Crunchbase MCP,
then explicitly approved default web research with no customer Crunchbase login,
keeping Crunchbase as an optional source. This consumer-flow correction removes
the connection gate from company search and labels retrieved excerpts separately
from AI interpretations of potential overlap. Company research and
program research have independent lifecycles and saved application tracking.
The earlier brief editor and comparison table are superseded by the consumer UI
correction above. Keep the existing site tokens, shell, evaluation reports and action
plan. Preserve earlier saved comparisons/applications. Browser/dev-server testing
remains prohibited; script validation does not certify visual/live acceptance.

## Scout reply correction — 1 November 2026

The owner supplied a Scout screenshot showing literal Markdown, numbered text
and an empty navigation-link destination, and requested a fix alongside the
production failure. The approved scope is rendering Scout's existing replies as
formatted text and usable links within the current bubbles. Keep the drawer,
composer, palette, typography scale and surrounding screens unchanged. Shared
message rendering serves dashboard and profile-editor Scout; agent behavior and
profile approvals remain separate. The owner requested code/build verification
without opening a browser.

## Owner-approved design-language amendment — 2026-10-19

The owner subsequently supplied the 27-state **TriEval redesign** HTML artifact
in the product-design conversation and explicitly approved implementation after
reviewing the proposed shared-component architecture. That later direction
supersedes the earlier top-navbar preservation requirement for authenticated web
workspace surfaces.

The approved target uses a persistent left sidebar with expanded and folded
desktop states, a compact Inter-based hierarchy, warm white surfaces, thin grey
borders, lime emphasis, dense directory rows, and standardized centered modal
widths. It covers Workspace, Submissions, reviews, review requests, Teams,
Templates, Settings, submission reports, report dialogs, and the submission
creation workflow. Public landing and authentication surfaces are not included
in this approval.

Implementation must remain a design-system migration rather than a collection
of page-specific recreations:

- keep one application shell, navigation model, button system, native dialog
  lifecycle, page-state system, and token authority;
- implement shared directory, filter, progress, and modal composition patterns
  before migrating their consumers;
- keep feature semantics, authorization, controllers, reads, writes, score
  provenance, and truthful loading/error/empty states unchanged;
- do not invent mockup-only data such as score deltas or notification counts
  when the production contracts do not provide it; and
- review desktop fidelity against the supplied states while treating responsive
  tablet/mobile adaptations as derived work requiring the same interaction and
  accessibility standards.

The historical record below remains useful context for why visual approval must
be explicit. Where it conflicts with this amendment for authenticated workspace
surfaces, this amendment is the current owner decision.

## Owner correction — submission growth, 27 October 2026

The action plan, competitor discovery and competitions/accelerators must use the
website's existing submission-report design language. The owner rejected the
feature's decorative star/sparkle icons and unrelated visual treatment. Reuse
the report selector, compact numbered/divided rows, shared controls and tokens;
do not add an AI-themed header, decorative icon tiles, invented letter avatars
or a separate card language. Functional controls retain their existing semantics.
This is a correction request, not acceptance of the current implementation.

## Authority and scope

This document records the earlier web design and the required direction for
future work. It is not permission to redesign, restore, or otherwise change the
UI. The owner requested this documentation after rejecting the deployed visual
changes from the restructuring session. No UI implementation is changed here.

The original request was to organize responsibilities, remove duplication and
make the existing application consistent. Common components and production
readiness did not authorize a new visual language, a global navigation redesign,
or moving the navbar into a sidebar. Approval of implementation phases did not
constitute approval of those unpresented design changes. List-specific changes
must stay within their approved scope; they are not website-wide permission.

For web visual decisions, this contract takes precedence over descriptions of
the current styling and historical slice plans. Those documents describe code,
not owner acceptance. Explicit subsequent owner decisions can amend this
contract; an agent's preference cannot. The desktop product has its own
[design document](apps/desktop/design.md); do not apply it to the web app.

## Evidence and limits

- Earlier source baseline: commit
  [`ad796c5e0dfef3abc8577f7297d219fbcde07098`](https://github.com/Harsimran-19/trieval/tree/ad796c5e0dfef3abc8577f7297d219fbcde07098),
  immediately before the session's consolidated restructuring commit.
- Changed implementation: commit
  [`0950e280ccac8ed75a5e82e777f11ec4edbdd710`](https://github.com/Harsimran-19/trieval/commit/0950e280ccac8ed75a5e82e777f11ec4edbdd710),
  merged into `main` by `44fbe764c71681378047c0e613e02b915ae900e7`.
- This is a reconstruction from versioned CSS, components and page composition,
  not an original designer-authored specification or a screenshot audit. The
  owner reports that the deployed result is unacceptable. No browser was used
  and no production rendering or historical deployment identity is certified.
- Existing [UI history](apps/web/docs/UI_CONSISTENCY_REFACTOR_TRACKER.md) and
  [pitch-input proposal](apps/web/docs/plans/PITCH_INPUT_REDESIGN.md) provide
  context, not blanket redesign approval. A feature-local settings sidebar is
  not evidence of approval for replacing the global horizontal navbar.

## Earlier design philosophy

The following principles are inferred from the baseline implementation. Preserve
their concrete visual and interaction expression; do not substitute a generic
dashboard style merely because its components are reusable.

### Identity: confident evaluation, approachable presentation

The landing message was **“Evaluations you can defend.”** Its large, heavy
display typography, dark evaluation-preview surface and lime accents expressed
confidence. The product narrative was **Upload → Review → Decide**, with AI,
human and hybrid evaluation presented as evidence-backed decisions.

Warm off-white backgrounds, white surfaces, generous rounded corners and
green-tinted supporting areas softened the dense evaluation workflow. The
public landing used distinct mobile/tablet and desktop compositions; the
desktop hero was a roughly 58%/42% split, not an application navigation rail.
See the [baseline landing source][landing].

### Palette and surfaces

| Baseline value | Role |
|---|---|
| `#fbfcf8` | Warm off-white page background |
| `#0e0f0c` | Near-black primary text and dark emphasis surfaces |
| `#ffffff` | Cards, inputs and panels |
| `#9fe870` / `#163300` | Lime primary actions with deep-green text |
| `#e2f6d5` | Soft-green secondary and selected surfaces |
| `#cdffad` | Brighter accent |
| `#454745` | Supporting text |
| `rgba(14,15,12,0.12)` | Subtle structural borders |

The stylesheet also defined soft radial/linear page backgrounds and dark/light
header variants. These were contextual treatments, not a certified global dark
mode. Some shared palette values survived restructuring; the problem is not
accurately described as every brand colour having been removed.

### Typography, shapes and feedback

- Baseline body CSS used an `Inter`-first fallback stack and weight 500.
  `.trieval-display` referenced `"Wise Sans"`, then Inter/system fallbacks,
  at weight 900 and line-height 0.9. These references do not prove that either
  named font was downloaded or available on a user's device.
- Workspace headers and many section titles used `font-black`, compact
  hierarchy and uppercase supporting labels. Marketing display sizes and
  dense-workspace headings were intentionally different.
- Shared buttons and status badges were pill-shaped. Cards and shared hero
  panels commonly used 30px corners; submission sections used responsive
  22px/28px corners. Inputs used 10px corners. A shared component does not mean
  every kind of element should have the same radius.
- Button hover/press feedback included scale 1.05/0.95 with 150ms transitions;
  link variants opted out. White panels used thin borders and restrained
  shadows. Preserve recognizability; any motion/accessibility adjustment must
  have an explicit, limited rationale and approval if it changes appearance.

See [baseline CSS][css], [buttons][buttons], [cards][cards],
[inputs][inputs] and [page headers][headers].

### Navigation and task hierarchy

- At `xl` / 1280px and above, global destinations appeared horizontally in a
  sticky top navbar, alongside the TriEval wordmark and account actions.
  Active destinations used a dark filled treatment; inactive items used muted
  text with soft-green hover feedback. There was no fixed global desktop rail
  consuming the content's left edge.
- Personal navigation separated **Work** and **Configure**. Administrative
  destinations had their own role-dependent set. Visibility never replaced
  server/database authorization.
- Below `xl`, navigation used a menu/overlay adaptation. Eligible personal
  mobile routes below `md` / 768px had a five-position bottom bar: **Home,
  Submissions, prominent central New submission, Reviews, More**. It did not
  appear for every role or on the new-submission route.
- Landing and public authentication surfaces remained distinct from the
  authenticated workspace shell. Local team/editor/settings navigation was
  subordinate to global navigation, not its replacement.

See [baseline navigation][navigation] and [shell][shell].

### Page composition and density

Workspace pages used a clear header, visible contextual actions, supporting
stat tiles and task-specific cards, lists or tables. Shared submission shells
kept generous working widths, commonly 1680px and 1720px depending on the page,
without subtracting a permanent global rail. Header titles, statistics and
actions could align in one responsive grid rather than always stack.

Consistency meant related screens felt like the same product. It did not mean
all workflows should have identical spacing, the same content width, or an
automatic card-to-table conversion. See [baseline submission patterns][submissions]
and [workspace composition][workspace].

## Changes that departed from the baseline

These are source-confirmed changes, not a complete visual audit. Their presence
in existing code/tests does not make them an approved design direction.

| Concern | Earlier baseline | Restructured implementation |
|---|---|---|
| Global desktop navigation | Horizontal sticky top navbar | Fixed 240px left rail at 1280px; main content receives a left offset |
| Mobile primary action | Five-position bottom bar with a central lime creation action | Four-position bar without that central action; creation is offered elsewhere |
| Typography | Inter-first body at 500; heavy workspace headings | System-only body at 400; shared page titles at 700 |
| Buttons | Pill corners; hover/press scale feedback | 12px corners; colour transitions instead of shared scale feedback |
| Shared card/header geometry | Common 30px panels and responsive header grids | Shared 24px panel token and different header/action/stat composition |
| Widths and gutters | Feature-specific working widths, including 1680px/1720px | Named caps map those widths to 1600px, alongside new gutters and rail offset |
| Focus treatment | Lime theme ring | Deep-green theme ring; different primitive focus rules |
| Core light palette | Off-white, near-black and green pairs above | Core pairs largely retained; retention alone does not preserve the design |

Technical extraction and visual replacement were combined. That scope error
must not be repeated. Source, SQL, type and lint tests cannot establish that
these visual changes are acceptable to the owner.

## Required design philosophy going forward

1. **Preserve identity and spatial familiarity.** The earlier design is the
   preservation reference: top-navbar orientation, prominent task actions,
   bold hierarchy, soft surfaces, pill actions and the established palette.
   Do not invent a replacement brand or navigation philosophy in this document.
2. **Consolidate implementation, not visual intent.** Extract shared controls,
   tokens and owners while reproducing each approved consumer's appearance,
   task order and interaction. A component migration is not permission to
   change its radius, typography, width, action placement or responsive behavior.
3. **Keep task-specific hierarchy.** Creation, review, evidence and decision
   should be discoverable in their existing contexts. Do not hide an important
   action, regroup destinations, replace a familiar list, or flatten a dense
   editor solely to fit a generic layout component.
4. **Maintain production correctness without cosmetic scope creep.** Keep
   authorization, RLS, transaction acknowledgements, export safety, truthful
   unavailable states and scientific score provenance. Accessible labels,
   keyboard operation and reduced-motion support must coexist with the visual
   language; disclose any needed visible change instead of silently redesigning.
5. **Owner approval is the visual acceptance gate.** A deployed build, successful
   tests or a published architecture note is not design approval. The owner's
   rejection is an unresolved acceptance failure, not a completed design phase.

The current implementation is not automatically the approved future target.
Nor does this file authorize an immediate rollback: any restoration or new
visual direction requires a separately approved scope. In particular, do not
revert an entire old commit and discard independent reliability/security work.

## Mandatory change-control rules

Before a visible change, present the affected screens/components, the current
and proposed treatment, the reason, responsive implications and what will stay
unchanged. Obtain explicit owner approval before implementation. This includes
navigation orientation/grouping, CTA placement, page geometry, typography,
palette, radii, shadows, motion, chart presentation and card/list/table changes.
For a new feature, obtain approval for its visible composition rather than
interpreting feature authorization as permission to redesign surrounding screens.

Refactoring, cleanup, deduplication, shared buttons, performance improvement,
production readiness and approval to continue a coding phase are not substitutes
for that approval. If preserving the existing design is difficult, report the
specific constraint; do not silently choose another design. Approved local
exceptions must identify their scope and must not become global defaults.

For future approved UI work:

- Read this file before the [current architecture index](apps/web/docs/architecture/README.md)
  and [styling implementation map](apps/web/docs/architecture/styling-system.md).
  Reconcile divergence before treating current primitives as approved design.
- Separate behavior-preserving extraction from approved visual changes, with
  reviewable diffs and explicit affected-consumer lists.
- Compare the relevant baseline and proposed views at desktop, tablet and
  mobile sizes, including long content, forms, tables, loading/error states and
  keyboard interaction, only when that validation access is authorized.
- If browser/screenshots are not authorized, record visual acceptance as
  unverified. Do not claim static tests prove appearance or accessibility.
- Record the owner's decision and reference before declaring design complete.
  No future redesign or restoration decision has been granted by this request.

[landing]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/app/page.tsx
[css]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/app/globals.css
[buttons]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/ui/button.tsx
[cards]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/ui/card.tsx
[inputs]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/ui/input.tsx
[headers]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/layout/user-page-header.tsx
[navigation]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/layout/navigation.tsx
[shell]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/layout/app-shell.tsx
[submissions]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/components/submissions/submissions-overview.tsx
[workspace]: https://github.com/Harsimran-19/trieval/blob/ad796c5e0dfef3abc8577f7297d219fbcde07098/apps/web/src/app/user/page.tsx

## Approved October 2026 design extension

The owner subsequently supplied `TriEval redesign (1).html`, identified the
last 23 boards as the new target, and explicitly authorized implementation.
That approval supersedes the baseline only for the following surfaces:

- manual review scoring and submitted-review states;
- human review-request detail and evaluator assignment;
- team overview, submissions, analysis, people, and setup tabs;
- template rubric, prompt, judges, details, Scout, create, add-judges, and
  delete states;
- signed-out/signed-in landing, sign-in/error, and sign-up/invite states.

These screens use the supplied compact, evidence-first language: dense flat
panels, small supporting type, restrained borders, lime primary actions, a
persistent desktop rail for authenticated workspaces, and split dark/light
authentication pages. This is a scoped extension, not blanket approval to
redesign unrelated routes. Existing authorization, data reads/writes,
evaluation semantics, unavailable states, and responsive accessibility remain
production contracts.

Implementation must continue to use the Tailwind token system and reusable
feature primitives. Shared components own repeated stat strips, team shells,
template libraries, review details, auth framing, and evidence previews;
route files continue to own data and commands. Browser-based visual verification
was performed for the implementation pass recorded in `apps/web/design-qa.md`;
owner acceptance remains a separate decision.
