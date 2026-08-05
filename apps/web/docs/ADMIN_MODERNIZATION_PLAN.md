# Admin Modernization Plan

## Objective

Modernize the legacy admin area so it becomes the platform-level control
surface for the current TriEval system. Admin should supervise the same cohort,
submission, evaluation, rubric, AI judge, and human-review workflows used by the
current user/team experience, instead of maintaining a parallel legacy flow.

## Product Direction

Admin is the superuser version of the current system:

- `cohorts` are programs or workspaces.
- `teams` are startup submissions.
- `decks` are pitch versions.
- `evaluation_jobs` are AI evaluation runs.
- `evaluation_evidence` is extracted pitch evidence.
- `evaluation_reports` are aggregate AI reports.
- `reviewer_evaluations` are individual AI judge reviews.
- `assignments` and `evaluations` cover human review.

New calibration and benchmark tooling should be built in this modern admin
surface after the core admin pages are aligned.

## Implementation Phases

### Phase 1: Admin Shell And Navigation

Replace the old admin navigation model with current product sections:

- Overview
- Programs
- Submissions
- Evaluations
- Rubrics
- AI Judges
- Human Review
- Comparison Groups
- Analytics
- Users
- Quality Lab

The Quality Lab route can be hidden or marked planned until benchmark support
is implemented.

### Phase 2: Admin Overview

Build a platform overview that reports current-system health:

- Total active cohorts.
- Total submissions.
- Total pitch versions.
- Running, completed, failed, and partial evaluation jobs.
- Pending human-review assignments.
- Recent evaluation failures.
- Recent completed evaluations.

This page should link into current admin pages by cohort, deck, and job.

### Phase 3: Programs And Submissions

Update admin program and submission views to use current data relationships:

- Cohort list and cohort detail.
- Cohort members and cohort settings.
- Startup submissions inside a cohort.
- Pitch versions under each submission.
- AI and human review status per version.

Where possible, extract shared components from the current user/team pages
instead of rebuilding separate admin-only versions.

### Phase 4: Evaluation Detail

Admin evaluation detail should show the same facts a user/team view uses:

- Deck metadata and version history.
- Extracted evidence.
- Aggregate report.
- Individual reviewer evaluations.
- Human evaluations.
- Prompt/model/rubric snapshots.
- Job events and failure diagnostics.

Admin can see all data globally, but the evaluation logic should remain shared.

### Phase 5: Rubrics And AI Judges

Modernize admin configuration screens:

- System rubric groups.
- Active default rubric.
- Cohort-scoped rubric overrides.
- Rejection reasons.
- Guidance prompt.
- AI provider selection.
- System AI judges.
- Custom judges and default pools.

Rubric editing should support criterion subcriteria because evaluator quality
depends on anchored subscoring, not only top-level metric names.

### Phase 6: Human Review

Align admin human-review management with the current evaluator workflow:

- Assign evaluators to decks.
- View assignment status.
- Inspect drafts and submitted reviews.
- Reassign or cancel pending work.
- Compare AI and human review results.

### Phase 7: Quality Lab

Add benchmark and calibration tools after the admin foundation is current:

- Human-scored benchmark entries tied to a rubric.
- Expected criterion scores and approve/reject decisions.
- Must-notice evidence.
- Must-not-hallucinate facts.
- AI-vs-human score deltas.
- Decision agreement.
- Score compression diagnostics.
- Judge/rubric/model regression checks.

This is the place to validate whether prompt, judge, model, or rubric changes
actually improve the evaluator.

## Acceptance Criteria

- Admin uses the same current evaluation pipeline as the user/team flow.
- Admin pages do not depend on outdated MVP-only assumptions.
- Admin can inspect and manage any cohort, submission, deck, evaluation, judge,
  and rubric.
- User-facing and admin-facing evaluation reports agree for the same deck.
- Rubric and judge settings shown in admin are the settings actually used by
  evaluation jobs.
- Benchmark/calibration tools are not built on legacy admin screens.

## First Implementation Slice

1. Modernize admin shell/navigation labels.
2. Replace the admin overview with current-system metrics.
3. Update admin evaluation settings to support current rubric groups and
   subcriteria.
4. Update admin AI judges to expose current judge fields and custom judge pools.
5. Add Quality Lab only after the above routes are aligned.
