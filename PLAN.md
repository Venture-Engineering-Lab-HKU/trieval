# TriEval — Understanding & Phase-by-Phase Action Plan

---

## Part 1: What I've Understood

### What is TriEval?

**TriEval** is an AI-assisted pitch evaluation platform built for:
- University incubators & business school programs
- Startup accelerators (cohort-based, e.g. 12-week programs)
- Innovation challenges and pitch competitions
- Venture studios doing internal deal screening

It bridges three historically siloed groups: **Entrepreneurs** (founders who submit decks), **Evaluators** (mentors/judges who review), and **Program Leads/Admins** (directors managing the whole program).

### Core Capabilities (Already Built)

| Feature | Status |
|---------|--------|
| PDF pitch deck upload + OCR parsing | ✅ Built |
| AI evaluation engine with configurable judge personas | ✅ Built |
| Human evaluator review queue | ✅ Built |
| Hybrid AI + Human evaluation modes | ✅ Built |
| Visual analysis of slide design | ✅ Built |
| Version comparison (before/after pitch iterations) | ✅ Built |
| Rubric groups with custom criteria & weights | ✅ Built |
| Comparison groups for batch evaluation runs | ✅ Built |
| Analytics dashboard | ✅ Built |
| Shortlist | ✅ Built |
| Entrepreneur workspace | ✅ Built |
| Custom judge personas | ✅ Built |
| Video pitch analysis | ✅ Built |

### Current Role System (The Problem)

```
admin        → EVERYTHING (global, single tier)
evaluator    → Assigned decks only
entrepreneur → Own submissions only
```

Right now there is **one `admin` role** with global god-mode visibility. The platform is being used by programs where a *course instructor or incubator director* needs to manage **just their cohort** — not see every other program's data. This is the gap being addressed.

### What Is Being Built (The Team System)

The entire change is about introducing a **4-tier role hierarchy**:

```
super_admin   → Everything (renamed from current 'admin')
admin         → Own cohort only (NEW role = Program Lead / Instructor)
evaluator     → Assigned decks (now cohort-scoped)
entrepreneur  → Own submissions (now cohort-scoped)
```

The organizational unit that admin manages is called a **Cohort** in the database (to avoid conflict with the existing `teams` table which stores startup entities), but shown as **"Team"** in the UI.

---

## Part 2: Current Codebase State

### What Exists Today

**Pages:**
```
/admin
├── /comparison-groups
├── /human-assignments  
├── /judges
├── /users
└── /video-prototype

/analytics
/submissions
/upload
/shortlist
/settings/evaluation
/entrepreneur/*
/evaluator/*
/decks/*
```

**API Routes:**
```
/api/admin/*
/api/assignments/*
/api/comparison-groups
/api/decks
/api/evaluations/*
/api/exports/*
/api/rubric-groups/*
/api/settings/*
/api/shortlist
/api/teams
```

**Components:**
- `navigation.tsx` — single nav (currently admin-only)
- `app-shell.tsx` — wraps all pages
- `rubric-group-selector.tsx`, `metric-card.tsx`, `evaluation-analytics.tsx`, etc.

**Database (Current):**
- `profiles` — users with role: `admin | evaluator | entrepreneur`
- `teams` — startup entities (founder's startup group)
- `decks` — pitch decks (linked to `teams`)
- `evaluation_jobs` — AI evaluation runs
- `evaluation_reports` — final aggregated reports
- `reviewer_evaluations` — per-judge scores
- `assignments` — human evaluator queue items
- `comparison_groups` — batch evaluation runs
- `rubric_groups` — named sets of evaluation criteria
- `admin_evaluation_settings` — global settings (prompts, LLM, rubric)
- `judges` — AI judge personas (system-level)
- `custom_judges` — user-created judge personas

### What Does NOT Exist Yet (Everything in the Plan)

- `cohorts` table — doesn't exist
- `cohort_members` table — doesn't exist
- `super_admin` role — doesn't exist (current admins are just `admin`)
- `cohort_evaluation_settings` table — doesn't exist
- `cohort_id` column on `decks`, `evaluation_jobs`, `comparison_groups`, `assignments` — doesn't exist
- `/team-admin/*` pages — entirely new subtree
- `/admin/teams/*` pages — doesn't exist
- All cohort API routes — don't exist
- Separate navigation per role — doesn't exist
- PDF test runner — doesn't exist

---

## Part 3: Phase-by-Phase Execution Plan

> **Rule:** No phase starts until the previous one is validated. Code changes only happen when you say go.

---

### Phase 1 — Database & Auth Foundation
**Scope:** Pure backend. No UI changes. Nothing breaks for existing users.

**Database Migrations to run (in order):**

| # | File | What it does |
|---|------|--------------|
| 25 | `25_add_super_admin_role.sql` | Adds `super_admin` to `profiles.role` constraint; migrates all existing `admin` → `super_admin` |
| 26 | `26_create_cohorts.sql` | Creates `cohorts` table with RLS |
| 27 | `27_create_cohort_members.sql` | Creates `cohort_members` table with RLS + indexes |
| 28 | `28_add_cohort_id_to_core_tables.sql` | Adds nullable `cohort_id` FK to `decks`, `evaluation_jobs`, `comparison_groups`, `assignments` |
| 29 | `29_create_cohort_evaluation_settings.sql` | Creates `cohort_evaluation_settings` table with RLS |
| 30 | `30_add_cohort_to_rubric_groups.sql` | Adds `cohort_id` to `rubric_groups`, updates RLS policies |
| 31 | `31_cohort_rls_policies.sql` | Adds all cohort-scoped RLS policies on existing tables |

**Code changes:**

| File | Change |
|------|--------|
| `src/lib/auth.ts` | Add `super_admin` to `AppRole`; update `ROLE_HOME_ROUTE` |
| `src/lib/types.ts` | Add `Cohort`, `CohortMember`, `CohortEvaluationSettings`, `PdfTestResult` types |
| `src/lib/cohort-utils.ts` | **NEW** — `getAdminCohortId`, `assertCohortOwnership`, `getEffectiveCohortSettings` |
| `src/lib/server-auth.ts` | Add `adminRoles()` and `superAdminOnly()` helper functions |

**Validation gate:** All existing super_admin users (formerly `admin`) still have identical access to all pages. Nothing is broken.

---

### Phase 2 — Update Existing Route Guards
**Scope:** Update auth guards everywhere so `super_admin` replaces `admin`. No new features, no UI changes.

**API Routes to update (guard changes only):**

| Route | Old guard | New guard |
|-------|-----------|-----------|
| `GET/PUT /api/settings/evaluation` | `['admin']` | `['super_admin']` |
| `POST /api/settings/evaluation/reset` | `['admin']` | `['super_admin']` |
| `GET /api/rubric-groups` | `['admin']` | `['super_admin', 'admin']` |
| `POST /api/rubric-groups` | `['admin']` | `['super_admin']` |
| `POST /api/rubric-groups/[id]/activate` | `['admin']` | `['super_admin']` |
| `GET /api/admin/evaluators` | `['admin']` | `['super_admin', 'admin']` |
| `POST /api/admin/human-assignments` | `['admin']` | `['super_admin', 'admin']` |
| `POST /api/assignments/auto` | `['admin']` | `['super_admin', 'admin']` |
| `POST /api/evaluations/generate` | `['admin']` | `['super_admin', 'admin']` |
| `POST /api/comparison-groups` | `['admin']` | `['super_admin', 'admin']` |
| `GET /api/exports/evaluations` | `['admin']` | `['super_admin', 'admin']` |
| `GET /api/shortlist` | `['admin']` | `['super_admin', 'admin']` |

**Page-level guards to update (via `useRequireRole`):**

| Page | New guard |
|------|-----------|
| `/admin/judges` | `['super_admin']` only |
| `/admin/users` | `['super_admin']` only |
| `/settings/evaluation` | `['super_admin']` only |
| `/analytics` | `['super_admin']` only |
| `/submissions` | `['super_admin']` only |
| `/admin/comparison-groups` | `['super_admin']` only |
| `/upload` | `['super_admin', 'admin']` — both |
| `/admin/human-assignments` | `['super_admin', 'admin']` — both |
| `/shortlist` | `['super_admin', 'admin']` — both |

**Other:**
- `navigation.tsx` — Add separate nav item lists for `super_admin` vs `admin` vs `evaluator` vs `entrepreneur`
- `src/app/page.tsx` — Update `ROLE_HOME_ROUTE` redirect for `super_admin`

**Validation gate:** Super_admin can access all existing pages. An `admin`-role user (if manually created) would get redirected to `/team-admin` (which doesn't exist yet, so a 404 is acceptable at this stage).

---

### Phase 3 — Super Admin: Cohort Management UI
**Scope:** Super admin can create and manage cohorts (teams) and assign program leads.

**New API routes:**
- `GET /api/cohorts` — list all cohorts (super_admin only)
- `POST /api/cohorts` — create cohort
- `GET /api/cohorts/[id]` — get cohort detail
- `PUT /api/cohorts/[id]` — update cohort
- `DELETE /api/cohorts/[id]` — archive cohort
- `GET /api/cohorts/[id]/members` — list members
- `POST /api/cohorts/[id]/members` — add member
- `DELETE /api/cohorts/[id]/members/[memberId]` — remove member

**New Pages:**
- `/admin/teams` — list all cohorts (table: name, type, lead, member counts, status, actions)
- `/admin/teams/new` — create cohort form
- `/admin/teams/[id]` — cohort detail (4 tabs: Overview, Members, Settings, Activity)

**New Components:**
- `<CohortSelector>` — dropdown to filter by cohort (used on super_admin pages later)
- `<CohortMemberTable>` — tabbed table for entrepreneurs + evaluators with add/remove

**Navigation update:**
- Add "Teams" link to the super_admin nav

**Validation gate:** Super admin can create a cohort named "Spring 2026 AI Track", assign a program lead, add entrepreneurs and evaluators to it, and see the member list.

---

### Phase 4 — Team Admin Role & Dashboard
**Scope:** Users with `admin` role get a fully functional cohort-scoped workspace.

**New pages (entire `/team-admin/` subtree):**
- `/team-admin/layout.tsx` — shell with `useRequireRole(['admin'])` guard
- `/team-admin/` — dashboard with 4 stats cards + entrepreneur table + evaluator panel
- `/team-admin/members/` — manage entrepreneurs & evaluators in their cohort
- `/team-admin/submissions/` — cohort-scoped submission list
- `/team-admin/review-groups/` + `[id]/` — cohort-scoped comparison groups
- `/team-admin/human-assignments/` — cohort-scoped evaluator assignment queue
- `/team-admin/analytics/` — cohort-scoped analytics
- `/team-admin/shortlist/` — cohort-scoped shortlist

**New API route:**
- `GET /api/admin/analytics?cohort_id=` — cohort-scoped analytics metrics

**New Components:**
- `<CohortStatsCards>` — 4-card row: Entrepreneurs / Evaluators / Submissions / Avg Score

**Validation gate:** Create a test user with `admin` role, assign them to a cohort. They should land on `/team-admin`, see only their cohort's data, and be able to navigate all 7 nav items.

---

### Phase 5 — Rubric Management for Team Admin
**Scope:** Team admin can configure evaluation settings and test PDFs before committing to a rubric.

**New API routes:**
- `GET/PUT /api/cohorts/[id]/settings` — cohort evaluation settings (with system fallback)
- `GET/POST /api/cohorts/[id]/rubric-groups` — cohort-scoped rubric groups
- `POST /api/cohorts/[id]/rubric-groups/[gid]/activate` — activate rubric for cohort
- `POST /api/cohorts/[id]/test-pdf` — ephemeral PDF evaluation (NOT saved to DB)

**Modified files:**
- `settings-manager.ts` — add `getEffectiveCohortEvaluationSettings` (falls through system → cohort → team chain)
- `<RubricGroupSelector>` — add `cohortId` prop to fetch cohort-scoped groups

**New pages:**
- `/team-admin/settings/` — 5 tabs: Rubric / Prompt / Guidance / LLM / Test PDF
- `/team-admin/test-pdf/` — standalone PDF test runner page

**New component:**
- `<RubricTestRunner>` — file upload + judge selector + result display (ephemeral)

**Settings inheritance chain:**
```
System admin_evaluation_settings (most general)
  ↓ cohort overrides (if set)
cohort_evaluation_settings
  ↓ startup team overrides (if set)
team_evaluation_preferences / user_settings (most specific)
```

**Validation gate:** Team admin creates a custom rubric for their cohort, activates it, uploads a test PDF, sees score breakdown — confirm the result is NOT saved as a real evaluation job.

---

### Phase 6 — Super Admin Cohort Filters
**Scope:** Super admin gains the ability to filter existing global views by cohort.

**Changes to existing pages:**
- `/analytics` — add `<CohortSelector>` dropdown at top; pass `cohort_id` param to data fetches
- `/submissions` — add `<CohortSelector>` filter
- `/admin/comparison-groups` — add `<CohortSelector>` filter
- `/upload` — when super_admin uploads, add optional cohort assignment dropdown

**Bonus (if time allows):**
- Analytics: side-by-side cohort comparison view

**Validation gate:** Super admin selects "Spring 2026 AI Track" in the cohort filter on the analytics page and sees only that cohort's data. Selecting "All Cohorts" restores global view.

---

### Phase 7 — Polish & Hardening
**Scope:** Production-ready. Edge cases, security verification, onboarding.

| Task | Detail |
|------|--------|
| Invite flow | Super admin invites new users by email → signs up → auto-added to cohort |
| Onboarding wizard | New `admin` user who hasn't been assigned a cohort sees setup wizard |
| Cohort archiving | Super admin archives cohort → becomes read-only |
| RLS full audit | Verify no cross-cohort data leakage (test with 2 separate admin accounts) |
| Email notifications | Member added, evaluation complete, assignment pending (optional) |
| Audit log | Who added/removed members, who changed rubric settings |
| Data migration script | Optionally assign existing `cohort_id = NULL` data to a "legacy" cohort |

---

## Key Risk Notes

> [!WARNING]
> **Migration 25 is the most dangerous step.** Renaming all `admin` → `super_admin` in the profiles table will break active sessions for existing admin users. Plan to run this during a low-traffic window and immediately test the login + redirect flow.

> [!IMPORTANT]
> **API routes use the service role key** (bypasses RLS). Cohort scoping enforcement must be done manually in route code via `getAdminCohortId()` checks — RLS alone is not enough for server-side routes.

> [!NOTE]
> The existing `teams` table stores **startup entities** (a founder's startup group). Do NOT rename or touch it. The new organizational unit is `cohorts` in the DB, displayed as "Teams" in the UI.

> [!TIP]
> All `cohort_id` columns are nullable — existing data (decks, jobs, groups) will simply have `cohort_id = NULL`. Super admin can see everything including null-cohort data. This is safe and backward-compatible.

---

## Summary Table

| Phase | Scope | Key Deliverable | Risk Level |
|-------|-------|-----------------|------------|
| 1 | DB + Auth types | Migrations run, types updated | 🔴 High (Migration 25) |
| 2 | Route guards | All `admin` → `super_admin` guards updated | 🟡 Medium |
| 3 | Super admin UI | `/admin/teams/*` pages + cohort CRUD APIs | 🟢 Low |
| 4 | Team admin workspace | Full `/team-admin/*` subtree | 🟢 Low |
| 5 | Rubric management | Settings + PDF test runner | 🟡 Medium (eval-agent reuse) |
| 6 | Cohort filters | Global pages gain cohort filter | 🟢 Low |
| 7 | Polish & hardening | Invite flow, audit, RLS audit | 🟡 Medium |
