# UI Consistency Refactor Tracker

Last updated: 2026-05-11

## Purpose

This file tracks the real implementation status of the UI/UX consistency refactor.

It is intended to answer four questions clearly:

1. What has already been implemented
2. What is currently being worked on
3. What has not been started yet
4. What product-model issues still need deeper structural changes

This tracker should be updated after every substantial tranche of work.

## Overall Status

- Overall consistency refactor progress: `~72%`
- Shared UI shell progress: `~90%`
- Core entrepreneur/admin submission flow consistency: `~58%`
- Analytics consistency: `~60%`
- Evaluator flow consistency: `~62%`
- Navigation/system-wide consistency: `~42%`
- Settings consistency: `~70%`
- Team and membership consistency: `~68%`
- Advanced admin surface consistency: `~72%`
- Product model / auth / workspace redesign: `~0%`

These percentages are directional, not exact. They are here to show scope honestly, not to imply the product is near completion.

## Current Phase

Current implementation focus:

- Residual one-off screens and modal internals
- Structural product-model work after the UI layer cleanup
- Structural product-model work still pending behind the UI layer

Current state:

- Foundations are now in place
- Core submission, analytics, and evaluator surfaces now share the same visual system
- Settings pages now share the same shell, sidebar, and hero system
- Mobile navigation now has an actual role-aware menu path
- Team and member management now share a common shell and empty-state language
- Comparison groups, human review, judges, users, and shortlist screens now share one admin operations shell
- The app still has major unrefactored areas
- Structural product-model issues are still unresolved

## Completed

### Phase 1: Shared Submission Wizard Primitives

Status: `Completed`

Implemented:

- Shared submission wizard shell in `src/components/submission-wizard.tsx`
- Shared sidebar, surface, stat cards, section blocks
- Shared option cards
- Shared upload dropzone
- Shared helper card

Result:

- Upload and setup flows now have a reusable base instead of role-specific one-off layouts

### Phase 2: Admin + Entrepreneur Upload Flow Unification

Status: `Completed`

Implemented:

- Admin upload page moved to shared wizard shell
- Entrepreneur new submission page moved to shared wizard shell
- Entrepreneur setup/progress states moved onto the same shared shell
- Duplicate labels removed from upload forms
- Repetitive copy like double `Pitch PDF` / double `Context notes` removed
- CTA wording aligned for single-file upload

Files:

- `src/app/upload/page.tsx`
- `src/app/entrepreneur/new-request/page.tsx`

### Phase 3: Shared Submissions Surface

Status: `Completed`

Implemented:

- Shared submissions shell in `src/components/submissions-overview.tsx`
- Shared hero/header treatment
- Shared stat grid
- Shared section card
- Shared empty state
- Shared status badge
- Shared entrepreneur submission card

Pages moved onto shared surface:

- `src/app/submissions/page.tsx`
- `src/app/team-admin/submissions/page.tsx`
- `src/app/entrepreneur/submissions/page.tsx`
- `src/app/entrepreneur/page.tsx`

Result:

- These pages now read like the same product instead of separate dashboards

### Phase 4: Shared Analytics Surface

Status: `Completed`

Implemented:

- Shared analytics shell in `src/components/analytics-shell.tsx`
- Shared analytics hero
- Shared metric cards
- Shared chart panels
- Shared empty chart state
- Shared unavailable state
- Shared range tabs
- Shared tooltip styling

Pages moved onto shared surface:

- `src/app/analytics/page.tsx`
- `src/app/team-admin/analytics/page.tsx`
- `src/app/entrepreneur/analytics/page.tsx`

Result:

- Graph cards and analytics chrome are now visibly more consistent across roles

### Phase 5: Entrepreneur Submission Detail Refactor

Status: `Completed`

Implemented:

- Entrepreneur submission detail header moved onto shared submissions hero/stat treatment
- Add-version modal moved onto shared form sections and shared upload dropzone
- Evaluation setup modal moved onto shared form sections and shared option cards
- Repetitive visible labels removed where they were duplicated by section titles
- Shared detail modal and drawer primitives added
- Report workspace moved onto shared detail workspace shell
- Report selector pills moved onto shared detail selector treatment
- Missing-state treatment aligned with shared submissions empty state

Files:

- `src/app/entrepreneur/submissions/[id]/page.tsx`
- `src/components/submission-detail.tsx`

Result:

- The detail flow is now closer to the same design language as the list and upload flows

### Phase 6: Evaluator Flow Consistency

Status: `Completed`

Implemented:

- Shared evaluator review components in `src/components/evaluator-review.tsx`
- Shared evaluator queue card
- Shared rubric metric card
- Shared long-form feedback blocks
- Shared review guidance / context notes
- Shared review action bar
- Evaluator queue page moved onto the shared hero, stats, section, and empty-state shell
- Evaluator assignment detail page moved onto the shared hero, stats, section, and review workspace pattern

Files:

- `src/components/evaluator-review.tsx`
- `src/app/evaluator/page.tsx`
- `src/app/evaluator/assignments/[id]/page.tsx`

Result:

- Evaluator surfaces now read like the same product as entrepreneur and admin submission flows instead of an isolated legacy form

### Phase 7: Navigation and Settings Consistency

Status: `Completed`

Implemented:

- Shared settings shell in `src/components/settings-shell.tsx`
- Shared settings hero
- Shared settings sidebar and tab buttons
- Shared settings surface and section header
- Shared settings stat cards and choice cards
- Entrepreneur settings moved onto the shared settings shell
- Team-admin settings moved onto the shared settings shell
- Super-admin evaluation settings moved onto the shared settings shell
- Mobile navigation added to the global navigation component

Files:

- `src/components/settings-shell.tsx`
- `src/components/navigation.tsx`
- `src/app/entrepreneur/settings/page.tsx`
- `src/app/team-admin/settings/page.tsx`
- `src/app/settings/evaluation/page.tsx`

Result:

- Settings no longer feel role-by-role improvised, and navigation now has a usable mobile path instead of hiding the app structure below `lg`

## In Progress

### Phase 8: Team and Membership Management Consistency

Status: `Completed`

Implemented:

- Shared team-management shell in `src/components/team-management.tsx`
- Shared team-management hero
- Shared team-management stat cards
- Shared management section shell
- Shared empty states for team/member surfaces
- Shared role badge treatment
- Program-lead members page moved onto the shared management shell
- Super-admin teams directory moved onto the shared management shell
- Super-admin team detail moved onto the shared management shell
- Cohort member table aligned to the shared empty-state and role-badge treatment

Files:

- `src/components/team-management.tsx`
- `src/components/cohort-member-table.tsx`
- `src/app/team-admin/members/page.tsx`
- `src/app/admin/teams/page.tsx`
- `src/app/admin/teams/[id]/page.tsx`

Result:

- Team and member management no longer feel like isolated admin panels; they now follow the same structure as the rest of the refactored product

## Partially Unified / Still Custom

These areas are improved but not yet fully abstracted:

- Entrepreneur submission report cards and criterion display internals
- Admin comparison group surfaces
- Human assignments surfaces
- Team/member management screens
- Some modal and table patterns outside the submission flow

## Not Started

### Navigation Consistency

Status: `Partially completed`

Needs work:

- Shared workspace-aware header behavior
- Role/context navigation consistency
- Removal of fragmented route-first navigation logic

### Evaluator Flow Consistency

Status: `Completed`

Completed in Phase 6 above.

### Settings Consistency

Status: `Mostly completed`

Needs work:

- Deeper shared save bars in a few editor internals
- Settings subcomponents that still use local one-off controls

### Team/Membership Management Consistency

Status: `Mostly completed`

Needs work:

- Shared assignment/invite patterns
- Deeper cohesion for team creation and related admin setup forms

### Comparison / Advanced Admin Surfaces

Status: `Mostly completed`

Implemented:

- Shared admin operations shell in `src/components/admin-operations.tsx`
- Shared admin operations hero
- Shared admin operations stat cards
- Shared admin operations section shell
- Shared admin operations split layout for queue/detail screens
- Shared admin empty states for directories and rankings
- Super-admin comparison groups page moved onto the shared admin operations shell
- Super-admin human assignments page moved onto the shared admin operations shell
- Super-admin judges page moved onto the shared admin operations shell
- Super-admin users page moved onto the shared admin operations shell
- Super-admin shortlist page moved onto the shared admin operations shell
- Team-admin review groups page moved onto the shared admin operations shell
- Team-admin shortlist page moved onto the shared admin operations shell

Files:

- `src/components/admin-operations.tsx`
- `src/app/admin/comparison-groups/page.tsx`
- `src/app/admin/human-assignments/page.tsx`
- `src/app/admin/judges/page.tsx`
- `src/app/admin/users/page.tsx`
- `src/app/shortlist/page.tsx`
- `src/app/team-admin/review-groups/page.tsx`
- `src/app/team-admin/shortlist/page.tsx`

Needs work:

- Remaining modal internals and form-detail substructures inside a few admin pages
- Team-admin human-review page still needs a deeper pass if we want absolute parity with the super-admin version
- Product-model cleanup still sits underneath these now-consistent surfaces

Needs work:

- Comparison groups pages
- Human assignment pages
- Judge management pages
- Shortlist consistency

## Product-Model Work Not Yet Implemented

These are not just UI tasks. They require product and schema decisions.

Status: `Not started`

Major items:

- Single account + workspace model
- Personal workspace vs team workspace
- Google auth
- Onboarding flow
- Workspace selector
- Team membership role model
- Team/cohort/startup object cleanup
- Shared submission ownership model

Important note:

- The current UI consistency work improves usability and coherence
- It does not solve the deeper `team/cohort/submission/deck` model contradictions yet

## Verification Status

Completed targeted verification:

- Shared wizard files
- Shared submissions files
- Shared analytics files
- Entrepreneur detail refactor files

Note:

- Full repo-wide lint is still noisy because of unrelated vendored files under `services/ocr-modal/.venv`
- Refactor verification has been done with targeted ESLint runs on touched files

## Recommended Next Order

1. Finish entrepreneur submission detail consistency pass
2. Refactor evaluator queue and evaluator detail screens
3. Refactor settings pages onto shared shells
4. Refactor team/membership pages
5. Refactor remaining admin special-case pages
6. Start product-model changes for workspace/auth/team architecture

## Working Rule Going Forward

From this point onward, every substantial tranche should update this file with:

- status change
- files touched
- what became reusable
- what is still custom
- what remains blocked on product-model decisions
