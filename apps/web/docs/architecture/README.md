# Current web architecture: start here

Read this index before building a feature. These documents describe implemented
source contracts, not a claim that the hosted application has passed acceptance.

Read the repository [design preservation contract](../../../../design.md) first.
The owner rejected the restructuring's visual changes. Existing styles, the
desktop rail and historical layout maps are not approval for further redesign
or for an automatic rollback. Explicit owner-approved visual scope is required.

1. [Feature development contracts](feature-development-contracts.md): owners,
   routes, controllers, data, authorization, writes, exports and verification.
2. [Styling system](styling-system.md): actual token, layout, primitive, form,
   dialog, responsive and chart owners, with implementation examples.
3. [Production boundary closeout](production-boundary-closeout.md): latest
   migration, test and rollout status. Migration 52 is corrected but unapplied;
   the full production build, deployment and live acceptance remain unverified.
4. [Judge-owned Pitch Deck agent](judge-owned-pitch-agent.md): the explicitly
   approved default ten-judge output, shared-evidence/scoring contract, aggregate
   suppression and release boundary. Since 2026-12-15 the default panel is scored
   by the [Jev question panel](jev-question-panel.md); shared evidence is kept
   and selectable in `scoring-config.ts`.
5. [Whole repository inventory](../../../../docs/architecture/repository-inventory/README.md):
   complete folder tree, every in-scope file's lines/bytes, ranked source files,
   web routes and reproducible counting rules.

## Responsibility maps

| Feature or concern | Detailed implemented map |
|---|---|
| Root shell and page geometry | [Layout foundation](layout-foundation.md), [route coverage](layout-route-coverage.md) |
| Dashboard and navigation | [Dashboard](dashboard-workspace-patterns.md) |
| Submission detail and directories | [Detail](submission-detail-responsibilities.md), [directories](submission-directory-patterns.md), [personal directories](personal-directory-patterns.md) |
| Team workspace and management | [Workspace](team-workspace-patterns.md), [management](team-management-patterns.md), [settings](team-settings-responsibilities.md) |
| Evaluation reports and reviews | [Jev question panel (default scoring)](jev-question-panel.md), [judge-owned default agent](judge-owned-pitch-agent.md), [report reads](report-read-responsibilities.md), [report detail](report-detail-patterns.md), [review workflows](review-workflow-patterns.md) |
| Fact-sheet judges (diagnostic lab) | [Fact-sheet judge lab](fact-sheet-judge-lab.md) |
| Saved action plans, competitor discovery and applications | [Submission growth workspaces](submission-growth-workspaces.md) |
| Comparison and admin results | [Comparison](comparison-workflow-responsibilities.md), [admin results](admin-results-responsibilities.md) |
| Profile editor and manual saving | [Editor](profile-editor-responsibilities.md), [manual transactions](manual-profile-transactions.md) |
| Forms, creation and versions | [Settings](settings-form-patterns.md), [admin forms](admin-form-patterns.md), [creation](creation-workflow-patterns.md), [versions](version-workflow-patterns.md), [reviewer admin](reviewer-admin-patterns.md) |
| Analytics | [Platform analytics](platform-analytics-patterns.md), [latest provenance/export corrections](production-boundary-closeout.md) |
| Session, writes and performance | [Reliability](phase-4-reliability.md), [workspace writes](workspace-write-reliability.md), [performance](phase-5-performance-readiness.md) |
| Phase 3 completion boundaries | [Phase 3 closeout](phase-3-closeout.md) |

Older slice documents retain useful responsibilities, but their test counts and
forward-looking checklists are historical. Prefer the latest closeout for state
and evidence. Keep source implementation, migration application, release build,
deployment, live authorization, visual/accessibility acceptance and deferred
agent work separate. A later document does not override a current owner constraint.
