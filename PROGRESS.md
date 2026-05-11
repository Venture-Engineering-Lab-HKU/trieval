# TriEval — Implementation Progress & Session Handoff

> **To start a new session:** Share this file with the message:
> `@[PROGRESS.md] Continue from where we left off. Start Phase [X].`

---

## Project at a Glance

**Project:** TriEval — AI-assisted pitch evaluation platform
**Repo:** `/Users/harsimran/Documents/dev/vc-deck/vcdeck`
**Stack:** Next.js (App Router), TypeScript, Supabase (Postgres + RLS), pnpm
**Dev server:** `pnpm run dev` → http://localhost:3000

**What we're building:** A 4-tier role system + cohort (team) management layer on top of an existing evaluation engine. No changes to the AI engine itself.

---

## Role Architecture (After All Phases)

| Role | DB value | Home route | Access |
|------|----------|------------|--------|
| Platform operator | `super_admin` | `/admin` | Everything (renamed from old `admin`) |
| Program lead / instructor | `admin` | `/team-admin` | Own cohort only |
| Human reviewer | `evaluator` | `/evaluator` | Assigned decks |
| Founder | `entrepreneur` | `/entrepreneur` | Own submissions |

**Key naming rule:** `cohorts` in DB/code = "Teams" in UI. The existing `teams` table = startup entities — do NOT touch it.

---

## Current Status

### ✅ Phase 1 — Database & Auth Foundation — COMPLETE

**Migrations written** (in `supabase/migrations/`):

| File | Status | What it does |
|------|--------|-------------|
| `27_add_super_admin_role.sql` | ⚠️ Needs to be run in Supabase | Adds `super_admin` to enum; migrates `admin` → `super_admin`; updates `is_admin()`, adds `is_super_admin()`, `is_team_admin()` |
| `28_create_cohorts.sql` | ⚠️ Needs to be run | Creates `cohorts` table + RLS |
| `29_create_cohort_members.sql` | ⚠️ Needs to be run | Creates `cohort_members` table + RLS + indexes |
| `30_add_cohort_id_to_core_tables.sql` | ⚠️ Needs to be run | Adds nullable `cohort_id` FK to `decks`, `evaluation_jobs`, `comparison_groups`, `assignments` |
| `31_create_cohort_evaluation_settings.sql` | ⚠️ Needs to be run | Per-cohort evaluation settings table + RLS |
| `32_add_cohort_to_rubric_groups.sql` | ⚠️ Needs to be run | `cohort_id` on `rubric_groups`; updates RLS |
| `33_cohort_rls_policies.sql` | ⚠️ Needs to be run | Cohort-scoped RLS on `decks`, `evaluation_jobs`, `comparison_groups`, `assignments` |

> **Run migrations 27 → 33 in Supabase SQL editor in order before starting Phase 2.**
> Migration 27 will migrate all existing `admin` users to `super_admin`. Run during low traffic.

**Code files changed:**

| File | What changed |
|------|-------------|
| `src/lib/auth.ts` | `AppRole` now includes `super_admin`; `ROLE_HOME_ROUTE` updated; `isAdminTier()` added |
| `src/lib/server-auth.ts` | Added `adminRoles()` → `['super_admin','admin']` and `superAdminOnly()` → `['super_admin']` |
| `src/lib/types.ts` | Added `Cohort`, `CohortMember`, `CohortEvaluationSettings`, `PdfTestResult`, `ProgramType`; `RubricGroup` got `cohort_id` field |
| `src/lib/cohort-utils.ts` | **NEW** — `getAdminCohortId()`, `assertCohortOwnership()`, `getEffectiveCohortSettings()` |

**TypeScript:** ✅ 0 errors confirmed.

---

### ✅ Phase 2 — Update Existing Route Guards — COMPLETE

**All API route and page guards updated.** Every `['admin']` occurrence has been replaced with:
- `superAdminOnly()` — for global settings, system judges, rubric group activation, create system rubric groups
- `adminRoles()` — for all shared operations (decks, evaluations, assignments, comparison groups, exports, shortlist)
- `['super_admin', 'admin', 'entrepreneur']` — for mixed OCR/PDF research routes

**Navigation split:** `navigation.tsx` now renders separate nav item sets per role.

**TypeScript:** ✅ 0 errors confirmed.

**Files changed in Phase 2:**
- `src/app/api/settings/evaluation/route.ts` → `superAdminOnly()`
- `src/app/api/settings/evaluation/reset/route.ts` → `superAdminOnly()`
- `src/app/api/settings/evaluation/validate/route.ts` → `superAdminOnly()`
- `src/app/api/rubric-groups/route.ts` → GET: `adminRoles()`, POST: `superAdminOnly()`
- `src/app/api/rubric-groups/[id]/route.ts` → `adminRoles()`
- `src/app/api/rubric-groups/[id]/activate/route.ts` → `superAdminOnly()`
- `src/app/api/assignments/auto/route.ts` → `adminRoles()`
- `src/app/api/evaluations/generate/route.ts` → `adminRoles()`
- `src/app/api/evaluations/re-evaluate/route.ts` → `adminRoles()`
- `src/app/api/admin/human-assignments/route.ts` → `adminRoles()`
- `src/app/api/admin/evaluators/route.ts` → `adminRoles()`
- `src/app/api/shortlist/route.ts` → `adminRoles()`
- `src/app/api/exports/evaluations/route.ts` → `adminRoles()`
- `src/app/api/decks/route.ts` → `adminRoles()`
- `src/app/api/comparison-groups/route.ts` → `adminRoles()`
- `src/app/api/comparison-groups/[id]/*` → `adminRoles()`
- `src/app/api/teams/route.ts` → `adminRoles()`
- `src/app/api/decks/[id]/analyze-video/route.ts` → `adminRoles()`
- `src/app/api/decks/[id]/extract-text/route.ts` → `adminRoles()`
- All OCR/research routes → `['super_admin', 'admin', 'entrepreneur']`
- All page `useRequireRole` calls updated
- `src/components/navigation.tsx` → role-split nav (super_admin vs admin vs evaluator vs entrepreneur)

**API route guard changes needed:**

| Route file | Old | New |
|-----------|-----|-----|
| `src/app/api/settings/evaluation/route.ts` | `['admin']` | `['super_admin']` |
| `src/app/api/settings/evaluation/reset/route.ts` | `['admin']` | `['super_admin']` |
| `src/app/api/rubric-groups/route.ts` (GET) | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/rubric-groups/route.ts` (POST) | `['admin']` | `['super_admin']` |
| `src/app/api/rubric-groups/[id]/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/rubric-groups/[id]/activate/route.ts` | `['admin']` | `['super_admin']` |
| `src/app/api/admin/evaluators/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/admin/human-assignments/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/assignments/auto/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/evaluations/generate/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/comparison-groups/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/exports/evaluations/route.ts` | `['admin']` | `['super_admin', 'admin']` |
| `src/app/api/shortlist/route.ts` | `['admin']` | `['super_admin', 'admin']` |

**Page-level `useRequireRole` changes:**

| Page file | New guard |
|-----------|-----------|
| `/admin/judges/page.tsx` | `['super_admin']` |
| `/admin/users/page.tsx` | `['super_admin']` |
| `/settings/evaluation/page.tsx` | `['super_admin']` |
| `/analytics/page.tsx` | `['super_admin']` |
| `/submissions/page.tsx` | `['super_admin']` |
| `/admin/comparison-groups/page.tsx` | `['super_admin']` |
| `/admin/human-assignments/page.tsx` | `['super_admin', 'admin']` |
| `/upload/page.tsx` | `['super_admin', 'admin']` |
| `/shortlist/page.tsx` | `['super_admin', 'admin']` |

**Other Phase 2 changes:**
- `src/components/navigation.tsx` — Split nav items by role (`super_admin` vs `admin` vs `evaluator` vs `entrepreneur`)
- `src/app/page.tsx` — Update redirect to use new `ROLE_HOME_ROUTE` (which already handles `super_admin`)

---

### ✅ Phase 3 — Super Admin: Cohort Management UI — COMPLETE

**TypeScript:** ✅ 0 errors confirmed.

**Bug fix also applied:**
- `src/components/auth-provider.tsx` — `safeRole` now includes `super_admin` (was missing — would downgrade all super_admin users to `entrepreneur` client-side).

**New API routes created:**

| File | What it does |
|------|--------------|
| `src/app/api/cohorts/route.ts` | `GET` list all cohorts (with member_count + admin_profile joined); `POST` create cohort |
| `src/app/api/cohorts/[id]/route.ts` | `GET` cohort detail; `PUT` update; `DELETE` archive (soft) |
| `src/app/api/cohorts/[id]/members/route.ts` | `GET` list members; `POST` add member (upsert) |
| `src/app/api/cohorts/[id]/members/[memberId]/route.ts` | `DELETE` remove member |
| `src/app/api/admin/users/route.ts` | `GET` all users optionally filtered by `?role=` |

All cohort routes are `superAdminOnly()`.

**New components:**

| File | What it does |
|------|--------------|
| `src/components/cohort-member-table.tsx` | Tabbed table (Entrepreneurs / Evaluators) with add panel + remove per member |
| `src/components/cohort-selector.tsx` | Reusable dropdown for filtering by cohort (used Phase 6) |

**New pages:**

| File | What it does |
|------|--------------|
| `src/app/admin/teams/page.tsx` | Cohort list table — search, active/archived/all filter, archive action, stat pills |
| `src/app/admin/teams/new/page.tsx` | Create cohort form — name, description, program type picker |
| `src/app/admin/teams/[id]/page.tsx` | Cohort detail — 4 tabs: Overview, Members (CohortMemberTable), Settings (name/desc/type/lead edit), Activity (placeholder) |

> **Navigation:** Already wired in Phase 2 — `navigation.tsx` already has `{ href: '/admin/teams', label: 'Teams' }` in `superAdminNavItems`.

---

### ✅ Phase 4 — Team Admin Role & Dashboard — COMPLETE

**TypeScript:** ✅ 0 errors confirmed.

**New API route:**

| File | What it does |
|------|--------------|
| `src/app/api/admin/analytics/route.ts` | `GET` cohort-scoped analytics: member counts, submission counts, avg score, recent activity. Accepts `?cohort_id=` for `super_admin`, auto-scopes to own cohort for `admin`. |

**Bug fix applied:**
- `src/app/api/cohorts/route.ts` — GET now allows `adminRoles()` (was `superAdminOnly()`). RLS automatically scopes `admin` users to their own cohort row. Required so team-admin pages can discover their `cohort_id`.

**New component:**

| File | What it does |
|------|--------------|
| `src/components/cohort-stats-cards.tsx` | `<CohortStatsCards>` — 4-card row: Entrepreneurs / Evaluators / Submissions / Avg Score. Also exports `<StatPill>` and `<MiniMetric>`. |

**New pages (entire `/team-admin/` subtree):**

| File | What it does |
|------|--------------|
| `src/app/team-admin/layout.tsx` | Shell with `useRequireRole(['admin'])` guard — protects all `/team-admin/*` routes |
| `src/app/team-admin/page.tsx` | Dashboard — stats cards, recent submissions, quick-access nav, pipeline summary |
| `src/app/team-admin/members/page.tsx` | Cohort member list with role filter + search (entrepreneur / evaluator) |
| `src/app/team-admin/submissions/page.tsx` | Cohort-scoped submission list with status filter and result links |
| `src/app/team-admin/review-groups/page.tsx` | Cohort-scoped comparison groups list; links to existing group detail pages |
| `src/app/team-admin/human-assignments/page.tsx` | Full assignment UI — deck queue, evaluator assignment modal, assignment history |
| `src/app/team-admin/analytics/page.tsx` | Cohort-scoped analytics with score trend, criteria performance, decision breakdown charts |
| `src/app/team-admin/shortlist/page.tsx` | Cohort-scoped shortlist with quota/track controls + CSV export |

> **Navigation:** Already wired in Phase 2 — `navigation.tsx` already has `adminNavItems` pointing to all `/team-admin/*` routes.

---

### ✅ Phase 5 — Rubric Management for Team Admin — COMPLETE

**TypeScript:** ✅ 0 errors confirmed.

**New API routes:**

| File | What it does |
|------|--------------|
| `src/app/api/cohorts/[id]/settings/route.ts` | `GET` effective settings (cohort override merged with system default); `PUT` upsert cohort-specific overrides |
| `src/app/api/cohorts/[id]/rubric-groups/route.ts` | `GET` list cohort-scoped + system groups; `POST` create cohort-scoped rubric group |
| `src/app/api/cohorts/[id]/rubric-groups/[gid]/activate/route.ts` | `POST` activate a rubric group for this cohort (upserts `active_rubric_group_id` in `cohort_evaluation_settings`) |
| `src/app/api/cohorts/[id]/test-pdf/route.ts` | `POST` multipart FormData — parses PDF with `pdf-parse-fork`, runs ephemeral evaluation, returns scores **without** writing to DB |

All cohort routes enforce `assertCohortOwnership()` so a `admin` user can only access their own cohort.

**Modified files:**

| File | What changed |
|------|--------------|
| `src/lib/settings-manager.ts` | Added `getEffectiveCohortEvaluationSettings(cohortId, db)` — full chain: cohort override → system default → hard-coded defaults; always returns non-null values safe for evaluation code |
| `src/components/rubric-group-selector.tsx` | Added optional `cohortId` prop; when set, all API calls use `/api/cohorts/[id]/rubric-groups/...` instead of `/api/rubric-groups/...`; system groups protected from deletion in cohort context |

**New component:**

| File | What it does |
|------|--------------|
| `src/components/rubric-test-runner.tsx` | Drag-and-drop PDF upload zone + LLM override selector + ephemeral evaluation result display (criterion bars, pass/fail badge, pros/cons/recommendations, rejection reasons). Clearly labelled "Ephemeral — not saved". |

**New pages:**

| File | What it does |
|------|--------------|
| `src/app/team-admin/settings/page.tsx` | 5-tab settings shell: **Rubric** (RubricGroupSelector + MetricCards), **Prompt** (eval + visual prompt editors), **Guidance** (textarea), **LLM** (provider override dropdown), **Test PDF** (RubricTestRunner embedded). Badge shows whether settings are cohort-overridden or using system defaults. Reset button nulls all fields back to system. |
| `src/app/team-admin/test-pdf/page.tsx` | Standalone PDF test runner page — thin wrapper around RubricTestRunner for direct navigation. |

> **Navigation:** Already wired in Phase 2 — `navigation.tsx` already has `{ href: '/team-admin/settings', label: 'Settings' }` in `adminNavItems`.

---

### ✅ Phase 6 — Super Admin Cohort Filters — COMPLETE

**TypeScript:** ✅ 0 errors confirmed.

**Changes to existing pages:**

| File | What changed |
|------|-------------|
| `src/app/analytics/page.tsx` | Added `cohortFilter` state + `<CohortSelector>` in header (next to time-range toggle). All Supabase count queries (`decks`, `evaluation_jobs`, `evaluation_reports`) + `reportsQuery` + `jobsQuery` now filter by `cohort_id` when a cohort is selected. Refetch triggered on cohort change. |
| `src/app/submissions/page.tsx` | Added `cohortFilter` state + `<CohortSelector>` in header (alongside Export CSV / Upload PDF buttons). The Supabase `decks` query applies `.eq('cohort_id', cohortFilter)` when set. Page resets to page 1 on cohort change. |
| `src/app/admin/comparison-groups/page.tsx` | Added `cohortFilter` state + `<CohortSelector>` in header (next to Create group button). `loadInitialData` now builds `/api/comparison-groups?cohort_id=` when a cohort is selected. `useEffect` dependency includes `cohortFilter`. |
| `src/app/upload/page.tsx` | Added `cohortId` state. For `super_admin` only, renders `<CohortSelector>` in the form (below the drop zone, above Admin notes). Selected `cohort_id` is included in the Supabase `decks` insert. `admin` users don't see the selector. |

**API change:**

| File | What changed |
|------|-------------|
| `src/app/api/comparison-groups/route.ts` | `GET` now reads optional `?cohort_id=` query param and applies `.eq('cohort_id', cohortId)` to the Supabase query when present. |

**How it works:**
- Selecting a cohort in any dropdown instantly refetches data scoped to that cohort.
- Selecting "All Teams" (empty value) restores the full global view.
- The upload page cohort assignment stamps `cohort_id` on every newly created deck row.
- All selector instances reuse the existing `<CohortSelector>` component from Phase 3.

---

### ⬜ Phase 7 — Polish & Hardening

- Invite flow: email → auto-join cohort on signup
- Onboarding wizard for new `admin` user without assigned cohort
- Cohort archiving → read-only after archive
- Full RLS audit with 2 separate admin accounts
- Email notifications (optional)
- Audit log

---

## Key Files Reference

```
src/
├── lib/
│   ├── auth.ts              — AppRole, ROLE_HOME_ROUTE, isAdminTier()
│   ├── server-auth.ts       — requireRole(), adminRoles(), superAdminOnly()
│   ├── cohort-utils.ts      — NEW: getAdminCohortId(), assertCohortOwnership(), getEffectiveCohortSettings()
│   ├── types.ts             — All TypeScript interfaces incl. Cohort, CohortMember, etc.
│   └── settings-manager.ts  — Eval settings resolution (modify in Phase 5)
├── hooks/
│   └── use-require-role.ts  — Client-side role gate (update guards in Phase 2)
├── components/
│   ├── navigation.tsx       — Modify in Phase 2 to split nav by role
│   ├── app-shell.tsx        — Passes role to navigation
│   └── rubric-group-selector.tsx — Add cohortId prop in Phase 5
├── app/
│   ├── page.tsx             — Root redirect (update in Phase 2)
│   ├── admin/               — Existing super_admin pages (add Teams subtree in Phase 3)
│   ├── team-admin/          — NEW in Phase 4 (entire subtree)
│   ├── analytics/           — Add cohort filter in Phase 6
│   ├── submissions/         — Add cohort filter in Phase 6
│   ├── upload/              — Add cohort selector in Phase 6
│   └── api/
│       ├── cohorts/         — NEW in Phase 3 (all cohort CRUD routes)
│       ├── settings/evaluation/ — Guard: super_admin only (Phase 2)
│       ├── rubric-groups/   — Mixed guards (Phase 2)
│       ├── admin/           — evaluators + human-assignments routes
│       └── ...

supabase/migrations/
├── 27_add_super_admin_role.sql          — ⚠️ Run in Supabase
├── 28_create_cohorts.sql                — ⚠️ Run in Supabase
├── 29_create_cohort_members.sql         — ⚠️ Run in Supabase
├── 30_add_cohort_id_to_core_tables.sql  — ⚠️ Run in Supabase
├── 31_create_cohort_evaluation_settings.sql — ⚠️ Run in Supabase
├── 32_add_cohort_to_rubric_groups.sql   — ⚠️ Run in Supabase
└── 33_cohort_rls_policies.sql           — ⚠️ Run in Supabase
```

---

## Critical Rules to Remember

1. **`is_admin()` in DB now accepts both `admin` AND `super_admin`** — all existing RLS using this function continues to work for super_admin users automatically.
2. **API routes use the Supabase service role key** → RLS is bypassed server-side. Cohort scoping must be enforced manually via `getAdminCohortId()` in each route handler.
3. **`cohort_id` is nullable everywhere** — existing data has `cohort_id = NULL`. Super_admin sees all rows including null-cohort data.
4. **Never rename or touch the `teams` table** — it stores startup entities (founder groups). The new `cohorts` table is the organisational unit.
5. **UI label = "Team", DB name = "cohort"** — always.
6. **Settings inheritance chain:** `user_settings → cohort_evaluation_settings → admin_evaluation_settings`

---

## Quick Reference: Cohort Scoping Pattern (for API routes)

```typescript
import { requireRole, adminRoles } from '@/lib/server-auth'
import { getAdminCohortId } from '@/lib/cohort-utils'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  let cohortFilter: string | null = null
  if (auth.role === 'admin') {
    // Program lead: MUST be scoped to their cohort
    cohortFilter = await getAdminCohortId(auth.user.id, auth.role, auth.supabase)
    if (!cohortFilter) {
      return NextResponse.json({ error: 'No cohort assigned' }, { status: 403 })
    }
  } else {
    // super_admin: optional filter from query string
    cohortFilter = new URL(request.url).searchParams.get('cohort_id')
  }

  let query = auth.supabase.from('decks').select('*')
  if (cohortFilter) query = query.eq('cohort_id', cohortFilter)

  const { data } = await query
  return NextResponse.json({ decks: data })
}
```
