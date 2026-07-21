# TriEval Product Polish Execution Plan

Status: Execution started — audit and baselining phase

Started: 2026-07-21

Product-code changes: Paused until the Wave 1 defect register is reviewed

## Outcome

Make TriEval presentation-ready and straightforward for first-time users while preserving the product's existing visual identity and completed functionality.

The product should present itself as a general evaluation workspace for supported PDFs, images, videos, Google Docs, and Google Slides. Venture-pitch language remains valid only when the Venture Pitch Review template is active.

## Scope Priorities

1. Team journey and role-aware navigation
2. Loading, progress, empty, error, and success states
3. General evaluation language and accurate material-specific copy
4. Consistent shared UI patterns
5. Desktop, tablet, and mobile usability
6. Frontend and backend performance in presentation-critical journeys
7. Predictable presentation data and a reliable demonstration path

Public storage behavior and broad security architecture are outside this phase unless they directly prevent a presentation-critical journey from working.

## Evidence Rules

- Visual findings require a current screenshot from the rendered product.
- Source findings must cite a file and line or an exact reproducible behavior.
- Performance findings must cite a request trace, timing, payload, query pattern, or directly observable code path.
- Suspected issues stay marked `Needs verification`; they are not promoted to defects without evidence.
- Existing user changes in the worktree are preserved.

## Primary Team Journey

### Shared entry

1. Sign in.
2. Enter the role-aware workspace.
3. Open `Teams`.
4. Select a team.
5. Land on a task-oriented team overview.

### Team manager branch

1. Confirm the evaluation template and review mode.
2. Invite contributors and evaluators.
3. Monitor submitted materials and evaluations.
4. Open completed reports and follow up on failed or waiting work.

### Contributor branch

1. Open the team.
2. Add supported material.
3. Confirm the evaluation template and mode.
4. Start or request evaluation.
5. Follow meaningful progress.
6. Read the report and add a new version if required.

### Evaluator branch

1. Open assigned reviews.
2. Understand the material, rubric, and deadline.
3. Save a draft or submit the completed review.
4. Return to the review queue with a clear completion state.

## Proposed Information Architecture

### Main user navigation

- Home
- Teams
- Submissions
- Reviews
- Account

`New evaluation` should be a prominent contextual action instead of an additional permanent destination. Evaluation templates belong in team setup or account configuration, depending on ownership.

### Team workspace navigation

- Overview
- Submissions
- People
- Setup

Overview should lead with status and next actions. Detailed analytics should not be the first content a new team user must interpret.

### Admin navigation

Primary destinations:

- Overview
- Submissions
- Teams
- Reviews
- Analytics

Secondary administration and specialist tools:

- Users
- Evaluators
- Review groups
- Shortlist
- Evaluation settings
- Quality Lab
- Gemini Lab

The labs are not assumed to be unfinished. Their availability, intended audience, and production configuration will be verified. If retained, they should be grouped as specialist tools rather than competing with the primary journey.

## Loading Experience Standard

### Route transition

- Acknowledge navigation immediately.
- Preserve the existing shell and location context.
- Avoid replacing the whole application with an isolated spinner when a skeleton can preserve layout.

### Page and section loading

- Render the page heading and stable layout first.
- Use skeletons that match the final card, table, or report geometry.
- Load independent sections separately.
- Do not display an empty-state treatment as a loading state.

### Action loading

- Keep the pressed control in place.
- Disable duplicate submission.
- State the current action using specific language such as `Uploading image`, `Creating submission`, or `Starting evaluation`.

### Evaluation progress

- Show the current stage, completed stages, elapsed state, and a safe navigation option.
- Do not imply a precise percentage when the backend cannot provide one.
- Preserve progress after navigation or refresh when the job is durable.
- Give failed jobs an understandable reason and retry action.

### Loading performance targets

- Interaction acknowledgement: under 100 ms
- Cached navigation response: under 200 ms
- LCP: under 2.5 seconds on a mid-range mobile profile
- INP: under 200 ms
- CLS: under 0.1
- No unexplained blank state longer than 300 ms
- Evaluation progress visible within one second of job acceptance

## Language System

### General product terms

- `Material`: a supported PDF, image, video, Google Doc, or Google Slides file
- `Submission`: the record containing the material and its versions
- `Evaluation`: the evaluation process
- `Report`: the completed assessment
- `Evaluation template`: the rubric, instructions, and evaluator configuration
- `Contributor` or `submitter`: general user-facing role language where the venture-specific role is not required

### Contextual terms

- Use `pitch deck`, `pitch video`, `entrepreneur`, and `investor` only when the selected template or program is specifically venture-focused.
- Do not rename database roles, storage buckets, or compatibility fields merely to change visible copy.
- Material-specific instructions must match the selected input type.

### Initial copy transformations to validate

| Current phrase | General product phrase |
|---|---|
| Upload your pitch deck | Add material to evaluate |
| Add pitch materials | Add evaluation material |
| Your pitch is in the queue | Your evaluation is queued |
| Read deck | Review material |
| Revised pitch | New version |
| Judges are reviewing your pitch | Your material is being evaluated |
| Profiles | Evaluation templates |

## Responsive Verification Matrix

Each presentation-critical state will be checked at:

| Viewport | Purpose |
|---|---|
| 1440 × 900 | Presentation and common laptop |
| 1024 × 768 | Landscape tablet and smaller presentation window |
| 768 × 1024 | Portrait tablet |
| 390 × 844 | Common mobile layout |

Checks include navigation, reflow, tables, charts, forms, modals, long labels, touch targets, keyboard focus, zoom, and loading-state stability.

## Performance Review Method

For each Wave 1 page, record:

- Initial request count
- Repeated or overlapping requests
- Sequential request waterfalls
- Slowest request and p50/p95 timings when telemetry is available
- Response payload size
- Client bundle contributors
- Full-page versus sectional blocking
- Polling frequency and termination
- Query breadth, pagination, and aggregation location
- Error handling and retry behavior

No optimization will be implemented solely from intuition. Each performance change must have a measured or source-confirmed cause and a verification method.

## Execution Waves

### Wave 0 — Baseline and evidence

Deliverables:

- Route inventory for all 41 pages
- Source-backed defect register
- Screenshot folders and viewport matrix when Browser access is available
- Team journey diagram and navigation proposal
- Copy occurrence inventory
- Loading-pattern inventory
- Initial request and backend bottleneck inventory

Exit gate:

- Wave 1 change set is reviewed before product behavior changes.

### Wave 1 — Presentation-critical journey

Surfaces:

- Landing and authentication
- User workspace
- Teams list
- Team overview
- Team submissions
- New evaluation/material flow
- Evaluation progress
- Report/results
- People and team setup

Implementation order:

1. Restore dependable build and preview behavior.
2. Introduce stable route/section loading patterns.
3. Simplify shared navigation and contextual actions.
4. Correct general evaluation terminology.
5. Refine shared page shells, forms, tables, and modals.
6. Optimize verified request and rendering bottlenecks.
7. Verify all four target viewports.

### Wave 2 — Remaining user journeys

- Personal submissions and versions
- Reviews and human review
- Evaluation templates and assistant playground
- Account settings
- Compatibility team-submission routes

### Wave 3 — Administration

- Admin overview and directories
- Team administration
- Batch and comparison workflows
- Human assignments
- Analytics and shortlist
- Specialist labs and upload utilities

### Wave 4 — Presentation rehearsal

- Seed realistic non-sensitive demonstration data
- Prepare PDF, image, and video examples
- Keep queued, running, completed, empty, and failure examples available
- Rehearse the five-minute team journey
- Confirm presentation laptop, tablet, and mobile behavior

## Change Safety

- Use a dedicated branch or isolated worktree for implementation.
- Do not overwrite the two pre-existing modified files without reconciling ownership.
- Prefer shared-component changes only when all consumers are inventoried.
- Split navigation, loading, copy, and performance changes into separate reviewable commits.
- Compare before/after screenshots at the same viewport and state.
- Add regression coverage for each fixed journey-level defect.

## Current Blocker

The in-app Browser is unavailable in the current session. Screenshot-backed visual findings are therefore pending. Source, copy, loading, and performance inventories may proceed, but no visual defect will be marked verified until a current rendered screenshot is captured and inspected.
