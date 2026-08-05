# Role MVP Final Test Runbook

Use this after coding is complete to validate the full 3-role prototype end-to-end.

## Preconditions
- App is running (`pnpm dev`).
- You already applied Phase 3 SQL.
- Test accounts exist:
  - Admin
  - Evaluator
  - Entrepreneur

## DB Rollout Before Final Test
1. Run `sql/manual/phase4_apply_human_evaluator_schema.sql`
2. Run `sql/manual/phase5_apply_role_rls_policies.sql`

If Phase 5 causes lockout, rollback immediately:
1. `sql/manual/phase5_rollback_role_rls_policies.sql`

## Smoke Check (Auth + Routing)
1. Visit `/` logged out -> expect redirect to `/auth/login`.
2. Login as admin -> expect admin workspace and admin navigation.
3. Login as entrepreneur -> expect entrepreneur workspace and entrepreneur navigation.
4. Login as evaluator -> expect evaluator workspace and evaluator navigation.

## Admin Regression Check
1. Login as admin.
2. Verify these pages load:
   - `/upload`
   - `/submissions`
   - `/shortlist`
   - `/analytics`
   - `/settings/evaluation`
   - `/admin/judges`
   - `/admin/human-assignments`
3. Upload flow still works for admin (legacy path).

## Entrepreneur Flow Check
1. Login as entrepreneur.
2. Open `/entrepreneur/new-request`.
3. Submit one deck with mode `human` and one with mode `ai`.
4. Open `/entrepreneur/submissions`:
   - only own submissions should be visible.
   - requested mode column should match chosen mode.
5. Open `/entrepreneur/submissions/{deck_id}`:
   - status and assignment/evaluation details should render.

## Human Evaluator Flow Check
1. Login as admin.
2. Open `/admin/human-assignments`.
3. Assign evaluator to the entrepreneur `human` request deck.
4. Login as evaluator.
5. Open `/evaluator` and select assigned item.
6. Open deck PDF and submit manual evaluation.
7. Confirm assignment status changes to `completed`.

## Cross-Role Visibility Check
1. Entrepreneur should not access admin pages.
2. Evaluator should not access admin pages.
3. Entrepreneur should not see other entrepreneurs' submissions.
4. Evaluator should only see assignments where `evaluator_user_id = auth.uid()`.

## Hybrid/AI Check
1. For a deck requested as `ai` or `hybrid`, admin can still use existing assign + generate flow.
2. Results page should still render generated evaluations.

## Expected Outcome
- Three-role prototype functions end-to-end with:
  - admin operations intact,
  - entrepreneur submission journey working,
  - evaluator manual grading journey working,
  - role boundaries enforced by route checks + API checks + RLS.
