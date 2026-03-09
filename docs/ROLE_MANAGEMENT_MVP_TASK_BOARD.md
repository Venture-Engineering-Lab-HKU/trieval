# Role Management MVP Task Board (Admin + Evaluator + Entrepreneur)

## Objective
Deliver a working prototype where:
- `admin` controls all existing features currently available without login.
- `entrepreneur` can upload decks, request evaluation mode, and view own results.
- `evaluator` can view assigned decks and submit manual evaluations.

This plan is intentionally minimal to match stated requirements and avoid non-essential scope.

## Scope Guardrails
- No destructive data changes to existing records.
- Existing AI evaluator workflow remains intact.
- No admin-approval workflow for evaluator onboarding in this MVP.
- Additive schema only; rollback scripts are logical/non-destructive.

## Website Change Visualization by Phase

### Phase 0 (Planning Freeze)
What changes for users:
- No visible UI change.

What changes internally:
- Requirements locked.
- Route and API ownership mapped by role.

Expected outcome:
- Stable implementation scope with reduced rework risk.

### Phase 1 (Auth + Roles Foundation)
What changes for users:
- Login/signup introduced.
- Users now land on role-specific dashboard.

What changes internally:
- `profiles` table for role identity.
- Deck/team ownership metadata added.

Expected outcome:
- Role identity exists for every user and can be used for access control.

### Phase 2 (Admin Migration)
What changes for users:
- Existing functionality moves behind admin login.
- Admin experience remains near-identical to current website.

What changes internally:
- Current pages/API paths become admin-only.

Expected outcome:
- No feature loss for current operations, now secured behind admin role.

### Phase 3 (Entrepreneur Workflow)
What changes for users:
- Entrepreneur can submit deck and choose `AI`, `Human`, or `Hybrid` request mode.
- Entrepreneur can see only own submissions and results.

What changes internally:
- Ownership-based filtering in APIs.

Expected outcome:
- Clean submitter role without admin powers.

### Phase 4 (Human Evaluator Workflow)
What changes for users:
- Admin can assign human evaluators.
- Evaluator has assignment queue and manual evaluation form.

What changes internally:
- Assignments/evaluations support both `ai` and `human` sources.

Expected outcome:
- Human grading is operational without disrupting AI grading.

### Phase 5 (RLS + Hardening)
What changes for users:
- No major UI change; security behavior becomes stricter.

What changes internally:
- RLS policies enforce role and ownership boundaries in DB.

Expected outcome:
- Reduced risk of cross-role data leakage.

### Phase 6 (QA + Demo Readiness)
What changes for users:
- Prototype appears stable and coherent across all 3 roles.

What changes internally:
- End-to-end test coverage of role journeys.
- Demo dataset seeded and validated.

Expected outcome:
- Monday demo can run reliably with low surprise risk.

## Task Board

| ID | Phase | Task | Type | Depends On | Output | Exit Criteria | Status |
|---|---|---|---|---|---|---|---|
| T0-1 | 0 | Lock MVP requirements (no approval workflow, no extra automations) | Product | - | Signed scope notes | Scope agreed and frozen | DONE (scope frozen in planning notes) |
| T0-2 | 0 | Confirm role-route map (`/admin`, `/entrepreneur`, `/evaluator`) | Product/Eng | T0-1 | Route map | No ambiguity in ownership | DONE (implemented in app routing/navigation) |
| T1-1 | 1 | Apply SQL: role/auth foundation | DB | T0-1 | `phase3_apply_role_auth_schema.sql` | Tables/columns/triggers created | DONE (manual execution confirmed via account setup) |
| T1-2 | 1 | Add auth pages + role-aware redirect | Frontend | T1-1 | Login/signup flow | User lands in correct dashboard | DONE (code complete) |
| T1-3 | 1 | Add backend auth helpers (`requireAuth`, `requireRole`) | Backend | T1-1 | Shared RBAC helpers | APIs can enforce roles | DONE (helpers added) |
| T2-1 | 2 | Move current nav/pages under admin role | Frontend | T1-2 | Admin UI pathing | Existing features visible only to admin | DONE (code complete) |
| T2-2 | 2 | Protect existing APIs for admin-only actions | Backend | T1-3 | API role guards | Non-admin blocked with 403 | DONE (code complete) |
| T2-3 | 2 | Regression check current admin workflow | QA | T2-1,T2-2 | Test report | Upload->assign->evaluate->results still works | PENDING (needs manual role testing) |
| T3-1 | 3 | Entrepreneur dashboard (`my-submissions`, `new-request`) | Frontend | T1-2 | Entrepreneur pages | Can submit and list own decks | DONE (code complete) |
| T3-2 | 3 | Entrepreneur APIs for upload/list/results (owned data only) | Backend | T1-3 | Role-scoped endpoints | No access to other users' decks | DONE (code complete) |
| T3-3 | 3 | Persist request mode (`ai/human/hybrid`) in deck metadata | Backend/DB | T1-1 | Mode-aware records | Request mode visible in admin queue | DONE (code complete; requires Phase 3 SQL already applied) |
| T4-1 | 4 | Apply SQL: human evaluator assignment/evaluation schema | DB | T1-1 | `phase4_apply_human_evaluator_schema.sql` | Human assignment fields live | PENDING (waiting manual SQL execution) |
| T4-2 | 4 | Admin assignment UI for human evaluators | Frontend | T4-1 | Assignment panel | Admin can assign evaluator to deck | DONE (code complete) |
| T4-3 | 4 | Evaluator queue + manual grading form | Frontend | T4-1 | Evaluator workflow | Evaluator submits valid manual evaluation | DONE (code complete) |
| T4-4 | 4 | Human evaluation APIs (`list assigned`, `submit`) | Backend | T4-1 | Endpoints | Human evaluations stored with source metadata | DONE (code complete) |
| T5-1 | 5 | Apply SQL: RLS policies (after code guards are ready) | DB | T2-2,T3-2,T4-4 | `phase5_apply_role_rls_policies.sql` | Role/ownership enforced in DB | PENDING (manual SQL execution) |
| T5-2 | 5 | Run role-based negative tests (cross-role access) | QA | T5-1 | Security test report | Access denied where expected | PENDING (final integrated test) |
| T6-1 | 6 | End-to-end runbook for 3-role demo | QA/Product | T5-2 | Demo script | Full journey runs without blockers | DONE (see `docs/ROLE_MVP_FINAL_TEST_RUNBOOK.md`) |
| T6-2 | 6 | Seed demo users and sample decks | Ops/QA | T6-1 | Demo dataset | Repeatable demo environment | TODO |

## Current Checkpoint (Next Action)
- Code status: role-aware backend/frontend is implemented through Phase 5 hardening.
- Remaining manual DB steps before final test:
  1. `sql/manual/phase4_apply_human_evaluator_schema.sql`
  2. `sql/manual/phase5_apply_role_rls_policies.sql`
- Then run the full checklist in `docs/ROLE_MVP_FINAL_TEST_RUNBOOK.md`.

## SQL Execution Order (Manual)
1. `sql/manual/phase3_apply_role_auth_schema.sql`
2. `sql/manual/phase4_apply_human_evaluator_schema.sql`
3. Deploy code changes for role-aware APIs/pages.
4. `sql/manual/phase5_apply_role_rls_policies.sql`

If rollback is needed (non-destructive, logical only):
1. `sql/manual/phase5_rollback_role_rls_policies.sql`
2. `sql/manual/phase4_rollback_human_evaluator_schema.sql`
3. `sql/manual/phase3_rollback_role_auth_schema.sql`

## UAT Checklist (Condensed)
- Admin login works and all existing features are available.
- Entrepreneur can upload and request AI/Human/Hybrid.
- Admin can assign evaluator to entrepreneur deck.
- Evaluator can submit manual evaluation for assigned deck.
- Results page shows evaluation source (`ai` vs `human`).
- Entrepreneur cannot view other entrepreneurs' decks.
- Evaluator cannot access admin screens.

## Known Risks and Mitigation
- Risk: enabling RLS too early can break existing flows.
  - Mitigation: apply RLS only in Phase 5 after role-guarded APIs are deployed.
- Risk: current client-direct Supabase writes bypass server checks.
  - Mitigation: move sensitive actions to server routes before RLS rollout.
- Risk: legacy rows without owner metadata.
  - Mitigation: keep owner columns nullable and treat legacy rows as admin-managed.
