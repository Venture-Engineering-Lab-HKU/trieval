# TriEval — Full Implementation Plan
## Team System + Role Architecture Overhaul

> **Status:** Pre-implementation. No code written.
> **Last updated:** 2026-05-10
> **Scope:** Role system, Cohort/Team management, Rubric delegation, PDF test runner, scoped analytics

---

## Table of Contents

1. [What Is Changing and Why](#1-what-is-changing-and-why)
2. [New Role Architecture](#2-new-role-architecture)
3. [Database Migrations](#3-database-migrations)
4. [Full Folder & File Structure](#4-full-folder--file-structure)
5. [New Files to Create](#5-new-files-to-create)
6. [Existing Files to Modify](#6-existing-files-to-modify)
7. [New API Routes](#7-new-api-routes)
8. [Modified API Routes](#8-modified-api-routes)
9. [Component Changes](#9-component-changes)
10. [Implementation Sequence](#10-implementation-sequence)
11. [Risk Areas & Notes](#11-risk-areas--notes)

---

## 1. What Is Changing and Why

### The Core Problem
The current system has one `admin` role with global visibility. The product needs a second tier of admin — a **program lead** (course instructor / incubator director) who manages a **cohort** of entrepreneurs and evaluators, sees only their own team's data, and can configure rubrics for their cohort.

### Summary of Changes

| Area | Change |
|------|--------|
| **Roles** | `admin` → `super_admin`; new `admin` = program lead |
| **Cohorts** | New `cohorts` + `cohort_members` tables |
| **Rubric delegation** | Team admin sets rubric for their cohort; can test PDFs |
| **Scoped data** | Every major table gets `cohort_id`; RLS enforces visibility |
| **Navigation** | Two separate nav trees (super_admin vs admin) |
| **Pages** | New `/team-admin/` subtree; new `/admin/teams/` subtree |
| **API routes** | All admin routes updated; new cohort CRUD routes |
| **Settings** | New `cohort_evaluation_settings` table |

### What Does NOT Change
- AI evaluation engine (`/src/lib/evaluation-agent/`)
- Evaluator assignment and review flow
- Entrepreneur submission and result flow
- OCR, video analysis, judge persona system
- Comparison group execution logic
- LLM provider integrations

---

## 2. New Role Architecture

### Role Values

```typescript
// CURRENT
type AppRole = 'admin' | 'evaluator' | 'entrepreneur'

// NEW
type AppRole = 'super_admin' | 'admin' | 'evaluator' | 'entrepreneur'
```

### Role Capabilities Summary

| Capability | super_admin | admin (Program Lead) | evaluator | entrepreneur |
|-----------|:-----------:|:-------------------:|:---------:|:------------:|
| Manage all cohorts | ✅ | ❌ | ❌ | ❌ |
| Create cohorts | ✅ | ❌ | ❌ | ❌ |
| Manage own cohort members | ✅ | ✅ | ❌ | ❌ |
| View all submissions globally | ✅ | ❌ | ❌ | ❌ |
| View cohort submissions | ✅ | ✅ (own) | ✅ (assigned) | ✅ (own) |
| Global analytics | ✅ | ❌ | ❌ | ❌ |
| Cohort analytics | ✅ | ✅ (own) | ❌ | ❌ |
| System judge library | ✅ | ❌ | ❌ | ❌ |
| Custom judges | ✅ | ✅ | ❌ | ✅ (own) |
| Global settings/rubrics | ✅ | ❌ | ❌ | ❌ |
| Cohort rubric settings | ✅ | ✅ (own) | ❌ | ❌ |
| Test PDF with rubric | ✅ | ✅ | ❌ | ❌ |
| Batch evaluations | ✅ | ✅ (own cohort) | ❌ | ❌ |
| Assign evaluators | ✅ | ✅ (own cohort) | ❌ | ❌ |
| Upload decks (admin-side) | ✅ | ✅ (own cohort) | ❌ | ✅ |
| Shortlist | ✅ | ✅ (own cohort) | ❌ | ❌ |
| Export reports | ✅ | ✅ (own cohort) | ❌ | ✅ (own) |

### Home Routes

```typescript
const ROLE_HOME_ROUTE: Record<AppRole, string> = {
  super_admin: '/admin',       // unchanged, all existing pages
  admin:       '/team-admin',  // NEW dashboard for program leads
  evaluator:   '/evaluator',   // unchanged
  entrepreneur:'/entrepreneur',// unchanged
}
```

---

## 3. Database Migrations

> Run these in order. Each file goes in `supabase/migrations/`.

---

### Migration 25 — Add `super_admin` Role & Rename Existing Admin

**File:** `supabase/migrations/25_add_super_admin_role.sql`

```sql
-- Step 1: Add super_admin to the role check constraint
-- First, drop the existing constraint, add super_admin, re-add
ALTER TABLE profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('super_admin', 'admin', 'evaluator', 'entrepreneur'));

-- Step 2: Migrate all existing admin users to super_admin
UPDATE profiles
SET role = 'super_admin'
WHERE role = 'admin';

-- Step 3: Update ROLE_HOME_ROUTE comment (no DB action needed, handled in code)
```

---

### Migration 26 — Create `cohorts` Table

**File:** `supabase/migrations/26_create_cohorts.sql`

```sql
CREATE TABLE cohorts (
  cohort_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  description     TEXT,
  program_type    TEXT CHECK (program_type IN ('incubator', 'course', 'accelerator', 'competition', 'other')),
  created_by      UUID NOT NULL REFERENCES profiles(user_id) ON DELETE RESTRICT,
  admin_user_id   UUID REFERENCES profiles(user_id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only super_admins can see all cohorts
-- Admins can only see their own cohort
ALTER TABLE cohorts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin can do everything on cohorts"
  ON cohorts FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'super_admin')
  );

CREATE POLICY "admin can view their own cohort"
  ON cohorts FOR SELECT
  USING (
    admin_user_id = auth.uid()
  );

CREATE POLICY "admin can update their own cohort"
  ON cohorts FOR UPDATE
  USING (
    admin_user_id = auth.uid()
  );

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_cohorts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cohorts_updated_at
  BEFORE UPDATE ON cohorts
  FOR EACH ROW EXECUTE FUNCTION update_cohorts_updated_at();
```

---

### Migration 27 — Create `cohort_members` Table

**File:** `supabase/migrations/27_create_cohort_members.sql`

```sql
CREATE TABLE cohort_members (
  cohort_member_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id         UUID NOT NULL REFERENCES cohorts(cohort_id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  role              TEXT NOT NULL CHECK (role IN ('entrepreneur', 'evaluator')),
  joined_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (cohort_id, user_id)  -- one membership per user per cohort
);

ALTER TABLE cohort_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin can manage all memberships"
  ON cohort_members FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'super_admin')
  );

CREATE POLICY "admin can manage their cohort memberships"
  ON cohort_members FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = cohort_members.cohort_id
      AND admin_user_id = auth.uid()
    )
  );

CREATE POLICY "members can view their own membership"
  ON cohort_members FOR SELECT
  USING (user_id = auth.uid());

-- Index for fast cohort lookups
CREATE INDEX idx_cohort_members_cohort_id ON cohort_members(cohort_id);
CREATE INDEX idx_cohort_members_user_id ON cohort_members(user_id);
```

---

### Migration 28 — Add `cohort_id` to Core Tables

**File:** `supabase/migrations/28_add_cohort_id_to_core_tables.sql`

```sql
-- Add cohort_id to decks (nullable: existing decks have no cohort)
ALTER TABLE decks
  ADD COLUMN cohort_id UUID REFERENCES cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX idx_decks_cohort_id ON decks(cohort_id);

-- Add cohort_id to evaluation_jobs
ALTER TABLE evaluation_jobs
  ADD COLUMN cohort_id UUID REFERENCES cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX idx_evaluation_jobs_cohort_id ON evaluation_jobs(cohort_id);

-- Add cohort_id to comparison_groups
ALTER TABLE comparison_groups
  ADD COLUMN cohort_id UUID REFERENCES cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX idx_comparison_groups_cohort_id ON comparison_groups(cohort_id);

-- Add cohort_id to assignments (for evaluator scoping)
ALTER TABLE assignments
  ADD COLUMN cohort_id UUID REFERENCES cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX idx_assignments_cohort_id ON assignments(cohort_id);
```

---

### Migration 29 — Create `cohort_evaluation_settings` Table

**File:** `supabase/migrations/29_create_cohort_evaluation_settings.sql`

```sql
-- Per-cohort evaluation settings (mirrors admin_evaluation_settings but scoped)
CREATE TABLE cohort_evaluation_settings (
  settings_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id                 UUID NOT NULL UNIQUE REFERENCES cohorts(cohort_id) ON DELETE CASCADE,
  evaluation_metrics        JSONB,          -- null = use system default
  evaluation_prompt_template TEXT,          -- null = use system default
  visual_analysis_prompt_template TEXT,     -- null = use system default
  default_llm_provider      VARCHAR(50),    -- null = use system default
  guidance_prompt           TEXT,           -- null = use system default
  active_rubric_group_id    UUID REFERENCES rubric_groups(group_id) ON DELETE SET NULL,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE cohort_evaluation_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin full access to cohort settings"
  ON cohort_evaluation_settings FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'super_admin')
  );

CREATE POLICY "admin can manage their cohort settings"
  ON cohort_evaluation_settings FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = cohort_evaluation_settings.cohort_id
      AND admin_user_id = auth.uid()
    )
  );
```

---

### Migration 30 — Add `cohort_id` to `rubric_groups`

**File:** `supabase/migrations/30_add_cohort_to_rubric_groups.sql`

```sql
-- cohort_id = NULL means this is a system-level rubric group (super_admin only)
-- cohort_id = <id> means this belongs to that cohort (admin can manage)
ALTER TABLE rubric_groups
  ADD COLUMN cohort_id UUID REFERENCES cohorts(cohort_id) ON DELETE CASCADE;

CREATE INDEX idx_rubric_groups_cohort_id ON rubric_groups(cohort_id);

-- Update RLS on rubric_groups
DROP POLICY IF EXISTS "admin can view rubric_groups" ON rubric_groups;

CREATE POLICY "super_admin can manage all rubric groups"
  ON rubric_groups FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'super_admin')
  );

CREATE POLICY "admin can manage their cohort rubric groups"
  ON rubric_groups FOR ALL
  USING (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = rubric_groups.cohort_id
      AND admin_user_id = auth.uid()
    )
  );

CREATE POLICY "admin can view system rubric groups (read-only)"
  ON rubric_groups FOR SELECT
  USING (
    cohort_id IS NULL AND
    EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role IN ('super_admin', 'admin'))
  );
```

---

### Migration 31 — Update RLS Policies for Cohort Data Isolation

**File:** `supabase/migrations/31_cohort_rls_policies.sql`

```sql
-- DECKS: admin can only see decks in their cohort
CREATE POLICY "admin can view their cohort decks"
  ON decks FOR SELECT
  USING (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = decks.cohort_id
      AND admin_user_id = auth.uid()
    )
  );

CREATE POLICY "admin can insert decks in their cohort"
  ON decks FOR INSERT
  WITH CHECK (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = decks.cohort_id
      AND admin_user_id = auth.uid()
    )
  );

-- EVALUATION_JOBS: scoped to cohort for admin
CREATE POLICY "admin can view their cohort evaluation jobs"
  ON evaluation_jobs FOR SELECT
  USING (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = evaluation_jobs.cohort_id
      AND admin_user_id = auth.uid()
    )
  );

-- ASSIGNMENTS: evaluator sees only their cohort assignments
CREATE POLICY "evaluator sees assignments in their cohort"
  ON assignments FOR SELECT
  USING (
    evaluator_user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM cohort_members cm
      WHERE cm.user_id = auth.uid()
      AND cm.cohort_id = assignments.cohort_id
      AND cm.role = 'evaluator'
    )
  );

-- COMPARISON_GROUPS: admin sees only their cohort groups
CREATE POLICY "admin can manage their cohort comparison groups"
  ON comparison_groups FOR ALL
  USING (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM cohorts
      WHERE cohort_id = comparison_groups.cohort_id
      AND admin_user_id = auth.uid()
    )
  );
```

---

## 4. Full Folder & File Structure

### Changes Legend
- `[NEW]` = Create this file from scratch
- `[MOD]` = Modify existing file
- `[RENAME]` = File path changes
- `[UNCHANGED]` = No changes needed

```
src/
├── app/
│   ├── admin/                              [MOD - add super_admin guard everywhere]
│   │   ├── comparison-groups/
│   │   │   ├── [id]/page.tsx              [MOD - add cohort filter option]
│   │   │   └── page.tsx                   [MOD - add cohort filter option]
│   │   ├── human-assignments/page.tsx     [MOD - add cohort filter option]
│   │   ├── judges/page.tsx                [MOD - guard: super_admin only]
│   │   ├── users/page.tsx                 [MOD - add cohort assignment UI]
│   │   ├── teams/                         [NEW]
│   │   │   ├── page.tsx                   [NEW - list all cohorts]
│   │   │   ├── new/
│   │   │   │   └── page.tsx               [NEW - create cohort form]
│   │   │   └── [id]/
│   │   │       └── page.tsx               [NEW - cohort detail: members, stats, settings]
│   │   └── page.tsx                       [MOD - redirect super_admin to /admin/teams overview]
│   │
│   ├── team-admin/                        [NEW - entire subtree]
│   │   ├── layout.tsx                     [NEW - team admin shell with scoped nav]
│   │   ├── page.tsx                       [NEW - cohort overview dashboard]
│   │   ├── members/
│   │   │   └── page.tsx                   [NEW - manage entrepreneurs + evaluators]
│   │   ├── submissions/
│   │   │   └── page.tsx                   [NEW - cohort-scoped submission list]
│   │   ├── review-groups/
│   │   │   ├── page.tsx                   [NEW - cohort comparison groups]
│   │   │   └── [id]/
│   │   │       └── page.tsx               [NEW - group detail]
│   │   ├── human-assignments/
│   │   │   └── page.tsx                   [NEW - cohort human assignments]
│   │   ├── analytics/
│   │   │   └── page.tsx                   [NEW - cohort analytics]
│   │   ├── settings/
│   │   │   └── page.tsx                   [NEW - cohort rubric + prompt settings]
│   │   ├── shortlist/
│   │   │   └── page.tsx                   [NEW - cohort shortlist]
│   │   └── test-pdf/
│   │       └── page.tsx                   [NEW - upload PDF and test against rubric]
│   │
│   ├── api/
│   │   ├── cohorts/                       [NEW]
│   │   │   ├── route.ts                   [NEW - GET list, POST create]
│   │   │   └── [id]/
│   │   │       ├── route.ts               [NEW - GET, PUT, DELETE cohort]
│   │   │       ├── members/
│   │   │       │   └── route.ts           [NEW - GET members, POST add]
│   │   │       ├── members/[memberId]/
│   │   │       │   └── route.ts           [NEW - DELETE remove member]
│   │   │       ├── settings/
│   │   │       │   └── route.ts           [NEW - GET/PUT cohort eval settings]
│   │   │       ├── rubric-groups/
│   │   │       │   └── route.ts           [NEW - GET/POST cohort rubric groups]
│   │   │       └── test-pdf/
│   │   │           └── route.ts           [NEW - POST: test PDF against rubric]
│   │   │
│   │   ├── admin/
│   │   │   ├── evaluators/route.ts        [MOD - add cohort scope for admin role]
│   │   │   ├── human-assignments/route.ts [MOD - add cohort_id to created assignments]
│   │   │   └── analytics/route.ts         [NEW - cohort-scoped analytics endpoint]
│   │   │
│   │   ├── rubric-groups/
│   │   │   ├── route.ts                   [MOD - add cohort_id support]
│   │   │   └── [id]/
│   │   │       ├── route.ts               [MOD - scope to cohort for admin role]
│   │   │       └── activate/route.ts      [MOD - scope activation to cohort]
│   │   │
│   │   ├── settings/
│   │   │   └── evaluation/
│   │   │       ├── route.ts               [MOD - add cohort scope]
│   │   │       ├── reset/route.ts         [MOD - add cohort scope]
│   │   │       └── validate/route.ts      [UNCHANGED]
│   │   │
│   │   ├── comparison-groups/
│   │   │   └── route.ts                   [MOD - add cohort_id on create]
│   │   │
│   │   ├── decks/
│   │   │   └── route.ts                   [MOD - add cohort_id on create]
│   │   │
│   │   └── evaluations/
│   │       └── generate/route.ts          [MOD - add cohort_id to jobs]
│   │
│   ├── analytics/page.tsx                 [MOD - add cohort filter for super_admin]
│   ├── submissions/page.tsx               [MOD - add cohort filter for super_admin]
│   ├── settings/evaluation/page.tsx       [MOD - super_admin only; add cohort override UI]
│   ├── upload/page.tsx                    [MOD - add cohort selector for super_admin]
│   └── page.tsx                           [MOD - update ROLE_HOME_ROUTE for super_admin]
│
├── components/
│   ├── navigation.tsx                     [MOD - split super_admin vs admin nav]
│   ├── app-shell.tsx                      [MOD - pass role to navigation]
│   ├── cohort-selector.tsx                [NEW - dropdown to filter by cohort]
│   ├── cohort-member-table.tsx            [NEW - table of entrepreneurs/evaluators]
│   ├── cohort-stats-cards.tsx             [NEW - 4-card overview widget]
│   ├── rubric-test-runner.tsx             [NEW - PDF upload + rubric test UI]
│   ├── rubric-group-selector.tsx          [MOD - add cohort scope support]
│   └── metric-card.tsx                    [UNCHANGED]
│
├── hooks/
│   └── use-require-role.ts                [MOD - handle super_admin + admin]
│
└── lib/
    ├── auth.ts                            [MOD - add super_admin to AppRole + ROLE_HOME_ROUTE]
    ├── server-auth.ts                     [MOD - handle super_admin in requireRole]
    ├── settings-manager.ts                [MOD - add getCohortEvaluationSettings]
    ├── cohort-utils.ts                    [NEW - server-side cohort helpers]
    └── types.ts                           [MOD - add Cohort, CohortMember types]
```

---

## 5. New Files to Create

### 5.1 `/src/lib/auth.ts` — Updated Types (modify in place)

```typescript
// BEFORE
export type AppRole = 'admin' | 'evaluator' | 'entrepreneur'

export const ROLE_HOME_ROUTE: Record<AppRole, string> = {
  admin: '/admin',
  evaluator: '/evaluator',
  entrepreneur: '/entrepreneur',
}

// AFTER
export type AppRole = 'super_admin' | 'admin' | 'evaluator' | 'entrepreneur'

export const ROLE_HOME_ROUTE: Record<AppRole, string> = {
  super_admin: '/admin',      // existing admin pages, unchanged
  admin: '/team-admin',       // new program lead dashboard
  evaluator: '/evaluator',
  entrepreneur: '/entrepreneur',
}

// Helper: is this role an admin-tier role?
export const isAdminTier = (role: AppRole): boolean =>
  role === 'super_admin' || role === 'admin'
```

---

### 5.2 `/src/lib/types.ts` — New Types to Add

```typescript
// Add these to the existing types file

export interface Cohort {
  cohort_id: string
  name: string
  description?: string | null
  program_type?: 'incubator' | 'course' | 'accelerator' | 'competition' | 'other' | null
  created_by: string
  admin_user_id?: string | null
  status: 'active' | 'archived'
  created_at: string
  updated_at: string
  // Joined fields (not always present)
  admin_profile?: Pick<Profile, 'full_name' | 'user_id'>
  member_count?: number
}

export interface CohortMember {
  cohort_member_id: string
  cohort_id: string
  user_id: string
  role: 'entrepreneur' | 'evaluator'
  joined_at: string
  // Joined fields
  profile?: Pick<Profile, 'full_name' | 'organization' | 'expertise'>
}

export interface CohortEvaluationSettings {
  settings_id: string
  cohort_id: string
  evaluation_metrics: EvaluationMetric[] | null  // null = inherit system default
  evaluation_prompt_template: string | null
  visual_analysis_prompt_template: string | null
  default_llm_provider: LLMProvider | null
  guidance_prompt: string | null
  active_rubric_group_id: string | null
  updated_at: string
}

// For the PDF test runner feature
export interface PdfTestResult {
  score: number
  pass_fail: boolean
  criterion_scores: Record<string, number>
  feedback_pros: string[]
  feedback_cons: string[]
  recommendations: string[]
  reject_reasons?: string[]
  judge_used: string  // which judge persona was used for the test
}
```

---

### 5.3 `/src/lib/cohort-utils.ts` — Server-Side Cohort Helpers

```typescript
// New file — server-side utilities for cohort scoping

import { SupabaseClient } from '@supabase/supabase-js'

/**
 * Get the cohort_id for the currently authenticated admin user.
 * Returns null if user is super_admin (no cohort restriction).
 * Returns cohort_id string if user is admin (program lead).
 */
export async function getAdminCohortId(
  userId: string,
  role: string,
  db: SupabaseClient
): Promise<string | null> {
  if (role === 'super_admin') return null

  const { data } = await db
    .from('cohorts')
    .select('cohort_id')
    .eq('admin_user_id', userId)
    .eq('status', 'active')
    .single()

  return data?.cohort_id ?? null
}

/**
 * Verify that a given resource (deck, job, etc.) belongs to the admin's cohort.
 * Used in API routes to prevent cross-cohort access.
 */
export async function assertCohortOwnership(
  cohortId: string,
  adminUserId: string,
  db: SupabaseClient
): Promise<boolean> {
  const { data } = await db
    .from('cohorts')
    .select('cohort_id')
    .eq('cohort_id', cohortId)
    .eq('admin_user_id', adminUserId)
    .single()

  return !!data
}

/**
 * Get effective evaluation settings for a cohort.
 * Falls through to system defaults if cohort has no overrides.
 */
export async function getEffectiveCohortSettings(
  cohortId: string,
  db: SupabaseClient
) {
  // Try cohort-specific settings first
  const { data: cohortSettings } = await db
    .from('cohort_evaluation_settings')
    .select('*')
    .eq('cohort_id', cohortId)
    .single()

  // Fall back to system admin_evaluation_settings for any null fields
  const { data: systemSettings } = await db
    .from('admin_evaluation_settings')
    .select('*')
    .eq('settings_key', 'default')
    .single()

  return {
    evaluation_metrics:
      cohortSettings?.evaluation_metrics ?? systemSettings?.evaluation_metrics,
    evaluation_prompt_template:
      cohortSettings?.evaluation_prompt_template ?? systemSettings?.evaluation_prompt_template,
    visual_analysis_prompt_template:
      cohortSettings?.visual_analysis_prompt_template ?? systemSettings?.visual_analysis_prompt_template,
    default_llm_provider:
      cohortSettings?.default_llm_provider ?? systemSettings?.default_llm_provider,
    guidance_prompt:
      cohortSettings?.guidance_prompt ?? systemSettings?.guidance_prompt,
    active_rubric_group_id:
      cohortSettings?.active_rubric_group_id ?? systemSettings?.active_rubric_group_id,
    _source: cohortSettings ? 'cohort' : 'system',  // for UI to show inheritance state
  }
}
```

---

### 5.4 `/src/app/team-admin/layout.tsx` — Program Lead Shell

```typescript
// Wraps all /team-admin/* pages with the admin-role navigation
// Uses useRequireRole(['admin']) — NOT super_admin

'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import { AppShell } from '@/components/app-shell'

export default function TeamAdminLayout({ children }: { children: React.ReactNode }) {
  const { checking, authorized } = useRequireRole(['admin'])
  if (checking || !authorized) return <PageLoader />
  return <AppShell role="admin">{children}</AppShell>
}
```

---

### 5.5 `/src/app/team-admin/page.tsx` — Program Lead Dashboard

Key sections to render:
- **Stats row**: Entrepreneur count, Evaluator count, Submission count, Avg score + pass rate
- **Entrepreneurs table**: Name, team, submissions count, latest score, status, action
- **Evaluators panel**: Name, assigned count, completed count, pending count
- **Recent activity**: Last 5 evaluations completed in cohort

Data fetched from:
- `GET /api/cohorts/[id]` — cohort details
- `GET /api/cohorts/[id]/members` — member list with stats
- `GET /api/admin/analytics?cohort_id=<id>` — cohort metrics

---

### 5.6 `/src/app/team-admin/settings/page.tsx` — Cohort Settings

Tabs:
1. **Rubric** — Create/manage cohort-scoped rubric groups; activate one as default
2. **Prompt** — Override evaluation prompt template (or inherit from system)
3. **Guidance** — Override guidance prompt (or inherit)
4. **LLM** — Override default LLM provider for this cohort
5. **Test PDF** — Upload a PDF and run a test evaluation with the active rubric

Data flow:
- `GET /api/cohorts/[id]/settings` → load current cohort settings (with `_source` field to show inherited vs overridden)
- `PUT /api/cohorts/[id]/settings` → save changes
- `GET /api/cohorts/[id]/rubric-groups` → list this cohort's rubric groups
- `POST /api/cohorts/[id]/rubric-groups` → create new one
- `POST /api/cohorts/[id]/rubric-groups/[gid]/activate` → activate
- `POST /api/cohorts/[id]/test-pdf` → test PDF with current active rubric

---

### 5.7 `/src/app/team-admin/test-pdf/page.tsx` — PDF Test Runner

Feature: Team admin uploads any PDF and runs a one-off AI evaluation using their active cohort rubric. Results are shown but NOT saved to the main system (ephemeral).

UI Flow:
```
[Upload PDF]
    ↓
[Select judge to use for test]  ← dropdown from system judges
    ↓
[Run Test]  ← calls POST /api/cohorts/[id]/test-pdf
    ↓
[Show results: score, criterion breakdown, pros/cons]
    ↓
[Option: Save to system as real submission]  ← optional escalation
```

---

### 5.8 `/src/app/admin/teams/page.tsx` — Super Admin Cohort List

Table columns: Cohort name, Program type, Program Lead, Entrepreneurs count, Evaluators count, Status, Created date, Actions (View, Archive)

Filters: Status (active/archived), Program type

---

### 5.9 `/src/app/admin/teams/new/page.tsx` — Create Cohort Form

Fields:
- Cohort name (required)
- Program type (dropdown: incubator/course/accelerator/competition/other)
- Description (optional textarea)
- Program Lead: search existing `admin` role users or invite by email

On submit:
- `POST /api/cohorts` with `{ name, program_type, description, admin_user_id }`
- If admin_user_id is a new invite: `POST /api/invites` (future phase)

---

### 5.10 `/src/app/admin/teams/[id]/page.tsx` — Cohort Detail

Tabs:
1. **Overview** — Stats, recent activity
2. **Members** — Entrepreneur + evaluator list with add/remove
3. **Settings** — View/override cohort's rubric settings
4. **Activity** — All submissions, evaluations, reports in this cohort

---

### 5.11 `/src/components/cohort-selector.tsx` — Cohort Filter Dropdown

Used on super admin pages (analytics, submissions, comparison groups) to filter by cohort.

```typescript
interface CohortSelectorProps {
  value: string | null        // selected cohort_id, null = "all cohorts"
  onChange: (cohortId: string | null) => void
  placeholder?: string
}
```

Fetches cohort list from `GET /api/cohorts` and renders a Select dropdown.

---

### 5.12 `/src/components/rubric-test-runner.tsx` — PDF Test Runner Component

Used inside the team-admin settings page and the test-pdf page.

```typescript
interface RubricTestRunnerProps {
  cohortId: string
  activeRubricGroupId?: string | null
}
```

Internal state:
- `file: File | null`
- `selectedJudgeId: string | null`
- `running: boolean`
- `result: PdfTestResult | null`

On "Run Test": calls `POST /api/cohorts/[cohortId]/test-pdf` with the PDF file as FormData + judgeId.

---

## 6. Existing Files to Modify

### 6.1 `/src/lib/server-auth.ts`

**Change:** `requireRole` needs to accept `super_admin` wherever `admin` was allowed.

```typescript
// BEFORE: routes that called requireRole(['admin']) will reject super_admin
// AFTER: add a helper that expands 'admin' to include 'super_admin' automatically

// Add this helper:
export function adminRoles(): AppRole[] {
  return ['super_admin', 'admin']
}

export function superAdminOnly(): AppRole[] {
  return ['super_admin']
}
```

All existing admin-only API routes that currently call `requireRole(['admin'])` must be updated to either:
- `requireRole(['super_admin', 'admin'])` — both tiers can access (most routes)
- `requireRole(['super_admin'])` — super admin only (system judges, global settings)

---

### 6.2 `/src/hooks/use-require-role.ts`

**Change:** Update any page guard that used `['admin']` to use `['super_admin']` or `['super_admin', 'admin']` depending on the page.

```typescript
// Pages that should now accept BOTH tiers:
useRequireRole(['super_admin', 'admin'])  // submissions, analytics, comparison groups

// Pages that should accept ONLY super_admin:
useRequireRole(['super_admin'])           // /admin/judges, /settings/evaluation, /admin/users
```

---

### 6.3 `/src/components/navigation.tsx`

**Change:** Add separate nav item sets for `super_admin` vs `admin`.

```typescript
const NAV_ITEMS = {
  super_admin: [
    { label: 'Upload',         href: '/upload' },
    { label: 'Submissions',    href: '/submissions' },
    { label: 'Teams',          href: '/admin/teams' },      // NEW
    { label: 'Review Groups',  href: '/admin/comparison-groups' },
    { label: 'Users',          href: '/admin/users' },
    { label: 'Judges',         href: '/admin/judges' },
    { label: 'Human Review',   href: '/admin/human-assignments' },
    { label: 'Analytics',      href: '/analytics' },
    { label: 'Settings',       href: '/settings/evaluation' },
    { label: 'Shortlist',      href: '/shortlist' },
  ],
  admin: [
    { label: 'Dashboard',      href: '/team-admin' },       // NEW
    { label: 'My Team',        href: '/team-admin/members' }, // NEW
    { label: 'Submissions',    href: '/team-admin/submissions' }, // NEW
    { label: 'Review Groups',  href: '/team-admin/review-groups' }, // NEW
    { label: 'Human Review',   href: '/team-admin/human-assignments' }, // NEW
    { label: 'Analytics',      href: '/team-admin/analytics' }, // NEW
    { label: 'Settings',       href: '/team-admin/settings' }, // NEW
    { label: 'Shortlist',      href: '/team-admin/shortlist' }, // NEW
  ],
  evaluator: [
    { label: 'Reviews',        href: '/evaluator' },
  ],
  entrepreneur: [
    { label: 'Workspace',      href: '/entrepreneur' },
    { label: 'Submissions',    href: '/entrepreneur/submissions' },
    { label: 'Analytics',      href: '/entrepreneur/analytics' },
    { label: 'Settings',       href: '/entrepreneur/settings' },
    { label: 'New Submission', href: '/entrepreneur/new-request' },
  ],
}
```

---

### 6.4 `/src/app/analytics/page.tsx`

**Change:** Add cohort filter for super_admin. Admin (program lead) never sees this page; they see `/team-admin/analytics` instead.

- Add `useRequireRole(['super_admin'])` (previously `['admin']`)
- Add `<CohortSelector>` dropdown at top
- Pass `cohort_id` as query param to all data fetches

---

### 6.5 `/src/app/submissions/page.tsx`

**Change:** 
- `useRequireRole(['super_admin'])` 
- Add `<CohortSelector>` to filter submissions by cohort
- Pass `cohort_id` to the Supabase query when a filter is selected

---

### 6.6 `/src/app/settings/evaluation/page.tsx`

**Change:** 
- `useRequireRole(['super_admin'])` — only super admin manages global settings
- Team admin manages rubrics from `/team-admin/settings` instead
- No other changes to this file's functionality

---

### 6.7 `/src/lib/settings-manager.ts`

**Change:** Add `getCohortEvaluationSettings` function that falls through to system defaults.

```typescript
// Add this new export alongside existing functions:
export async function getEffectiveCohortEvaluationSettings(
  cohortId: string,
  db: SupabaseClient
) {
  // Imported from cohort-utils.ts
  return getEffectiveCohortSettings(cohortId, db)
}
```

Update `getEffectiveEvaluationSettings` to accept `cohortId` as an optional parameter (today it accepts `teamId` which is the startup team, not the program cohort):

```typescript
// Existing signature:
getEffectiveEvaluationSettings(teamId?: string, db: SupabaseClient)

// Add overload for cohort-level:
getEffectiveEvaluationSettings(teamId?: string, cohortId?: string, db: SupabaseClient)
// When cohortId is provided, uses cohort settings with system fallback
```

---

### 6.8 `/src/app/admin/comparison-groups/page.tsx`

**Change:**
- Guard: `useRequireRole(['super_admin'])` (only super_admin sees global comparison groups)
- Add `<CohortSelector>` filter

Team admin has their own comparison groups at `/team-admin/review-groups`.

---

### 6.9 `/src/app/upload/page.tsx`

**Change:**
- Guard: `useRequireRole(['super_admin', 'admin'])` — both tiers can upload
- Add `<CohortSelector>` — when super_admin uploads, they can assign to a cohort
- When `admin` (program lead) uploads, `cohort_id` is auto-set to their cohort (no dropdown)
- Pass `cohort_id` in the upload API call body

---

## 7. New API Routes

### 7.1 `GET /api/cohorts` — List All Cohorts

```typescript
// Access: super_admin only
// Returns: Cohort[] with member counts and admin profile joined
// Query params: status (active|archived|all), program_type

async function GET(request: Request) {
  const { profile } = await requireRole(request, ['super_admin'])

  const { data } = await db
    .from('cohorts')
    .select(`
      *,
      admin_profile:profiles!admin_user_id(full_name, user_id),
      member_count:cohort_members(count)
    `)
    .order('created_at', { ascending: false })

  return NextResponse.json({ cohorts: data })
}
```

---

### 7.2 `POST /api/cohorts` — Create Cohort

```typescript
// Access: super_admin only
// Body: { name, description?, program_type?, admin_user_id? }
// Returns: Created Cohort

async function POST(request: Request) {
  const { profile } = await requireRole(request, ['super_admin'])
  const body = await request.json()

  const { data, error } = await db
    .from('cohorts')
    .insert({
      name: body.name,
      description: body.description,
      program_type: body.program_type,
      created_by: profile.user_id,
      admin_user_id: body.admin_user_id ?? null,
      status: 'active',
    })
    .select()
    .single()

  return NextResponse.json({ cohort: data })
}
```

---

### 7.3 `GET /api/cohorts/[id]` — Get Cohort

```typescript
// Access: super_admin (any cohort) OR admin (own cohort only)
// Returns: Cohort with members list

async function GET(request: Request, { params }: { params: { id: string } }) {
  const { profile } = await requireRole(request, ['super_admin', 'admin'])

  // If admin, verify they own this cohort
  if (profile.role === 'admin') {
    const owns = await assertCohortOwnership(params.id, profile.user_id, db)
    if (!owns) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { data } = await db
    .from('cohorts')
    .select(`
      *,
      cohort_members(
        cohort_member_id, user_id, role, joined_at,
        profile:profiles(full_name, organization, expertise)
      )
    `)
    .eq('cohort_id', params.id)
    .single()

  return NextResponse.json({ cohort: data })
}
```

---

### 7.4 `GET/POST /api/cohorts/[id]/members`

```typescript
// GET: list members with their profiles and submission stats
// POST body: { user_id, role: 'entrepreneur' | 'evaluator' }
// Access: super_admin or admin (own cohort)
```

---

### 7.5 `DELETE /api/cohorts/[id]/members/[memberId]`

```typescript
// Remove a member from the cohort
// Access: super_admin or admin (own cohort)
```

---

### 7.6 `GET/PUT /api/cohorts/[id]/settings` — Cohort Evaluation Settings

```typescript
// GET: returns cohort settings merged with system defaults
//      includes _source: 'cohort' | 'system' per field for UI inheritance display
// PUT body: { evaluation_metrics?, evaluation_prompt_template?, default_llm_provider?, guidance_prompt? }
//      null value = inherit from system (explicitly reset override)
// Access: super_admin or admin (own cohort)

async function GET(request: Request, { params }: { params: { id: string } }) {
  const { profile } = await requireRole(request, ['super_admin', 'admin'])
  // ... ownership check ...
  const settings = await getEffectiveCohortSettings(params.id, db)
  return NextResponse.json({ settings })
}

async function PUT(request: Request, { params }: { params: { id: string } }) {
  const { profile } = await requireRole(request, ['super_admin', 'admin'])
  // ... ownership check ...
  const body = await request.json()

  // Upsert cohort_evaluation_settings
  await db.from('cohort_evaluation_settings')
    .upsert({ cohort_id: params.id, ...body })

  const updated = await getEffectiveCohortSettings(params.id, db)
  return NextResponse.json({ settings: updated })
}
```

---

### 7.7 `GET/POST /api/cohorts/[id]/rubric-groups` — Cohort Rubric Groups

```typescript
// GET: returns rubric groups where cohort_id = params.id
// POST body: { name, description?, metrics, rejection_reasons? }
//      Creates a rubric group scoped to this cohort
// Access: super_admin or admin (own cohort)
```

---

### 7.8 `POST /api/cohorts/[id]/rubric-groups/[gid]/activate`

```typescript
// Activate a rubric group for this cohort
// Deactivates all other rubric groups for this cohort (not global ones)
// Updates cohort_evaluation_settings.active_rubric_group_id
// Access: super_admin or admin (own cohort)
```

---

### 7.9 `POST /api/cohorts/[id]/test-pdf` — PDF Test Runner

```typescript
// Accepts: multipart/form-data with:
//   - file: PDF file
//   - judge_id: string (which judge persona to use)
//   - use_cohort_rubric: boolean (use cohort's active rubric, or system default)
//
// Process:
//   1. Parse PDF text (reuse existing OCR/parse logic)
//   2. Fetch cohort's active rubric (from cohort_evaluation_settings)
//   3. Fetch judge profile
//   4. Run single AI evaluation (reuse evaluation-agent logic)
//   5. Return result — DO NOT save to DB
//
// Returns: PdfTestResult
// Access: super_admin or admin (own cohort)

async function POST(request: Request, { params }: { params: { id: string } }) {
  const { profile } = await requireRole(request, ['super_admin', 'admin'])

  const formData = await request.formData()
  const file = formData.get('file') as File
  const judgeId = formData.get('judge_id') as string

  // 1. Extract text from PDF (reuse pdfParser or OCR utilities)
  const pdfText = await extractPdfText(file)

  // 2. Get cohort's effective settings
  const settings = await getEffectiveCohortSettings(params.id, db)

  // 3. Get judge profile
  const { data: judge } = await db.from('judges').select('*').eq('judge_id', judgeId).single()

  // 4. Run evaluation (ephemeral — no job created)
  const result = await runEphemeralEvaluation({
    pdfText,
    metrics: settings.evaluation_metrics,
    promptTemplate: settings.evaluation_prompt_template,
    judge,
    llmProvider: settings.default_llm_provider,
  })

  // 5. Return result without saving
  return NextResponse.json({ result })
}
```

---

### 7.10 `GET /api/admin/analytics?cohort_id=` — Cohort Analytics

```typescript
// Access: super_admin (all cohorts) or admin (own cohort only)
// Query params: cohort_id (required for admin, optional for super_admin), time_range
// Returns: same shape as existing /analytics page data but filtered to cohort

// Metrics returned:
// - total_submissions, evaluated_count, pending_count
// - average_score, pass_rate, recommended_rate
// - criteria_averages (per criterion)
// - score_trend (14-day)
// - top_entrepreneurs (top 5 by score)
// - at_risk_entrepreneurs (lowest 5 with no improvement)
// - evaluator_workloads
// - decision_breakdown
```

---

## 8. Modified API Routes

### 8.1 All existing `requireRole(['admin'])` calls

Every API route that currently guards with `requireRole(['admin'])` must be updated. Here is the full list with the new guard:

| API Route | Current Guard | New Guard | Reason |
|-----------|--------------|-----------|--------|
| `GET /api/settings/evaluation` | `['admin']` | `['super_admin']` | Global settings = super_admin only |
| `PUT /api/settings/evaluation` | `['admin']` | `['super_admin']` | Global settings = super_admin only |
| `POST /api/settings/evaluation/reset` | `['admin']` | `['super_admin']` | Global reset = super_admin only |
| `GET /api/rubric-groups` | `['admin']` | `['super_admin', 'admin']` | Both tiers need to see rubric groups |
| `POST /api/rubric-groups` | `['admin']` | `['super_admin']` | Only super_admin creates system rubric groups |
| `POST /api/rubric-groups/[id]/activate` | `['admin']` | `['super_admin']` | Global activation = super_admin only |
| `GET /api/admin/evaluators` | `['admin']` | `['super_admin', 'admin']` | Admin needs to see evaluators in their cohort |
| `POST /api/admin/human-assignments` | `['admin']` | `['super_admin', 'admin']` | Admin can assign within their cohort |
| `POST /api/assignments/auto` | `['admin']` | `['super_admin', 'admin']` | Admin can auto-assign within their cohort |
| `POST /api/evaluations/generate` | `['admin']` | `['super_admin', 'admin']` | Admin can run evaluations |
| `POST /api/comparison-groups` | `['admin']` | `['super_admin', 'admin']` | Admin can create for their cohort |
| `GET /api/exports/evaluations` | `['admin']` | `['super_admin', 'admin']` | Admin can export their cohort |
| `GET /api/shortlist` | `['admin']` | `['super_admin', 'admin']` | Admin shortlists their cohort |

### 8.2 Cohort-Scoped Data Filtering

For routes that now accept both `super_admin` and `admin`, add cohort filtering logic:

```typescript
// Pattern used in every shared route:

const { profile } = await requireRole(request, ['super_admin', 'admin'])

let cohortFilter: string | null = null
if (profile.role === 'admin') {
  // admin can ONLY see their cohort
  cohortFilter = await getAdminCohortId(profile.user_id, profile.role, db)
  if (!cohortFilter) {
    return NextResponse.json({ error: 'No cohort assigned to this admin' }, { status: 403 })
  }
} else if (profile.role === 'super_admin') {
  // super_admin can optionally filter by cohort
  const url = new URL(request.url)
  cohortFilter = url.searchParams.get('cohort_id') // null = no filter = see all
}

// Apply to query:
let query = db.from('decks').select('*')
if (cohortFilter) {
  query = query.eq('cohort_id', cohortFilter)
}
```

### 8.3 `POST /api/decks` — Add `cohort_id`

When a deck is uploaded by an admin (program lead), automatically attach their cohort_id:

```typescript
const cohortId = profile.role === 'admin'
  ? await getAdminCohortId(profile.user_id, profile.role, db)
  : body.cohort_id ?? null  // super_admin can specify or leave null

await db.from('decks').insert({ ...deckData, cohort_id: cohortId })
```

### 8.4 `POST /api/evaluations/generate` — Pass `cohort_id` to Jobs

```typescript
// When creating evaluation_jobs, include cohort_id:
await db.from('evaluation_jobs').insert({
  ...jobData,
  cohort_id: cohortId  // from the deck's cohort_id
})
```

---

## 9. Component Changes

### 9.1 Navigation — Role-Specific Rendering

```typescript
// In navigation.tsx — swap nav items based on role:
const navItems = NAV_ITEMS[profile.role] ?? []
```

### 9.2 `<RubricGroupSelector>` — Add Cohort Scope

Current component fetches from `GET /api/rubric-groups` (global list).

New behavior:
- If `cohortId` prop is provided → fetches from `GET /api/cohorts/[cohortId]/rubric-groups`
- If no prop → fetches from `GET /api/rubric-groups` (system groups, super_admin only)

```typescript
interface RubricGroupSelectorProps {
  cohortId?: string  // NEW: if provided, shows cohort-scoped groups
  value?: string
  onChange: (groupId: string) => void
}
```

### 9.3 New `<CohortSelector>` Component

Dropdown used on super_admin pages to filter by cohort. Fetches cohort list on mount.

```typescript
interface CohortSelectorProps {
  value: string | null
  onChange: (cohortId: string | null) => void
  placeholder?: string
  className?: string
}
```

### 9.4 New `<CohortStatsCards>` Component

4-card row widget used on the team-admin dashboard:

```typescript
interface CohortStatsCardsProps {
  cohortId: string
}
// Displays: Entrepreneurs, Evaluators, Submissions, Avg Score + Pass Rate
// Fetches from GET /api/admin/analytics?cohort_id=...
```

### 9.5 New `<CohortMemberTable>` Component

Tabbed table (Entrepreneurs | Evaluators) with add/remove actions.

```typescript
interface CohortMemberTableProps {
  cohortId: string
  canManage: boolean  // false = read-only (e.g. super_admin viewing)
}
```

---

## 10. Implementation Sequence

Execute phases in strict order to avoid breaking existing functionality.

### Phase 1 — Foundation (No UI Changes, Pure Backend)
**Goal:** Database ready, auth types updated, no existing features broken.

1. Write and run Migration 25 (`super_admin` role + migrate existing admins)
2. Write and run Migration 26 (`cohorts` table)
3. Write and run Migration 27 (`cohort_members` table)
4. Write and run Migration 28 (add `cohort_id` to core tables — nullable, no existing data broken)
5. Write and run Migration 29 (`cohort_evaluation_settings`)
6. Write and run Migration 30 (`cohort_id` on `rubric_groups`)
7. Write and run Migration 31 (RLS policy updates)
8. Update `src/lib/auth.ts` — add `super_admin`, update `ROLE_HOME_ROUTE`
9. Update `src/lib/types.ts` — add `Cohort`, `CohortMember`, `CohortEvaluationSettings`, `PdfTestResult`
10. Create `src/lib/cohort-utils.ts`
11. Update `src/lib/server-auth.ts` — `adminRoles()`, `superAdminOnly()` helpers

**Validation:** All existing admin pages still work (existing admins are now `super_admin`, same access).

---

### Phase 2 — Update Existing Route Guards
**Goal:** API routes correctly distinguish `super_admin` from `admin`.

1. Update all API routes per the table in section 8.1
2. Add cohort-filter pattern (section 8.2) to all shared routes
3. Update `useRequireRole` calls in all existing page files
4. Update `navigation.tsx` to render separate nav per role
5. Update `src/app/page.tsx` landing page redirect for `super_admin`

**Validation:** Existing super_admin users can access all existing pages. No new admin users yet.

---

### Phase 3 — Super Admin: Cohort Management UI
**Goal:** Super admin can create cohorts and assign program leads.

1. Create `GET /api/cohorts` and `POST /api/cohorts`
2. Create `GET/PUT/DELETE /api/cohorts/[id]`
3. Create `GET/POST /api/cohorts/[id]/members`
4. Create `DELETE /api/cohorts/[id]/members/[memberId]`
5. Create `/src/app/admin/teams/page.tsx`
6. Create `/src/app/admin/teams/new/page.tsx`
7. Create `/src/app/admin/teams/[id]/page.tsx`
8. Create `<CohortSelector>` component
9. Create `<CohortMemberTable>` component
10. Add "Teams" link to super_admin navigation

**Validation:** Super admin can create a cohort, set a program lead, add members.

---

### Phase 4 — Team Admin Role & Dashboard
**Goal:** Users with `admin` role get a functional cohort-scoped workspace.

1. Create `/src/app/team-admin/layout.tsx`
2. Create `/src/app/team-admin/page.tsx` (dashboard)
3. Create `/src/app/team-admin/members/page.tsx`
4. Create `GET /api/admin/analytics?cohort_id=` route
5. Create `<CohortStatsCards>` component
6. Create `/src/app/team-admin/submissions/page.tsx` (scoped)
7. Create `/src/app/team-admin/analytics/page.tsx` (scoped)
8. Create `/src/app/team-admin/human-assignments/page.tsx` (scoped)
9. Create `/src/app/team-admin/review-groups/page.tsx` + `[id]/page.tsx` (scoped)
10. Create `/src/app/team-admin/shortlist/page.tsx` (scoped)

**Validation:** Create a test `admin` role user, assign to a cohort, verify they see only their cohort data.

---

### Phase 5 — Rubric Management for Team Admin
**Goal:** Team admin can manage rubrics for their cohort and test PDFs.

1. Create `GET/PUT /api/cohorts/[id]/settings`
2. Create `GET/POST /api/cohorts/[id]/rubric-groups`
3. Create `POST /api/cohorts/[id]/rubric-groups/[gid]/activate`
4. Update `settings-manager.ts` with cohort settings functions
5. Update `<RubricGroupSelector>` to support `cohortId` prop
6. Create `/src/app/team-admin/settings/page.tsx`
7. Create `POST /api/cohorts/[id]/test-pdf`
8. Create `<RubricTestRunner>` component
9. Create `/src/app/team-admin/test-pdf/page.tsx`

**Validation:** Team admin can create a rubric, activate it for their cohort, upload a test PDF, see results without saving to system.

---

### Phase 6 — Super Admin Cohort Filters
**Goal:** Super admin can filter global views by cohort.

1. Add `<CohortSelector>` to `/analytics/page.tsx`
2. Add `<CohortSelector>` to `/submissions/page.tsx`
3. Add `<CohortSelector>` to `/admin/comparison-groups/page.tsx`
4. Add cohort selector to upload page (optional cohort assignment)
5. Add cohort comparison view to analytics (side-by-side cohorts)

---

### Phase 7 — Polish & Hardening
**Goal:** Production-ready, all edge cases handled.

1. Invite flow: super admin invites new users by email → they sign up and are auto-added to cohort
2. Onboarding: new `admin` role user lands on cohort setup wizard if not yet assigned
3. Cohort archiving: super admin can archive a cohort; archived cohorts are read-only
4. Email notifications (optional): member added to cohort, evaluation complete, assignment pending
5. Audit log: who added/removed members, who changed rubric
6. Full RLS testing: verify no cross-cohort data leakage

---

## 11. Risk Areas & Notes

### Critical Risks

| Risk | Mitigation |
|------|-----------|
| Migrating existing `admin` → `super_admin` breaks all existing sessions | Run Migration 25 during a maintenance window; test auth flow immediately after |
| RLS policies adding `cohort_id` filter break existing admin queries for old data | Make all `cohort_id` columns nullable; super_admin bypasses RLS via service role key |
| `getEffectiveEvaluationSettings` used in evaluation-agent — needs cohort support | Update with backward-compatible cohort overload; existing non-cohort calls unchanged |
| PDF test runner reuses evaluation-agent code — risk of side effects | Create `runEphemeralEvaluation` wrapper that explicitly does NOT insert to DB |
| `useRequireRole(['admin'])` in many places — easy to miss one | Grep for all occurrences: `grep -r "useRequireRole" src/` and update systematically |

### Naming Conflicts

- The existing `teams` table = startup entity (entrepreneur's startup). Keep as-is.
- New `cohorts` table = organizational unit (program). Use "Team" in UI, "cohort" in DB/code.
- Do not rename the existing `teams` table — it would require touching too many files.

### Evaluation Settings Priority Order

```
Startup team user_settings (most specific)
    ↓ falls through to
Cohort evaluation settings
    ↓ falls through to
System admin_evaluation_settings (most general)
```

Update `getEffectiveEvaluationSettings` to walk this chain.

### Existing Data

All existing decks, jobs, and groups will have `cohort_id = NULL`. This is fine — super admin can see all nulls. If you want to retroactively assign them to a cohort, do so via a one-time data migration script (not blocking for launch).

### Supabase RLS vs. Service Role

- Client-side Supabase calls use the anon key + user JWT → RLS applies
- Server-side API routes in Next.js use the **service role key** → RLS is bypassed
- This means API route code is responsible for enforcing cohort scoping manually (via `getAdminCohortId` checks), not relying on RLS alone
- RLS policies are a second layer of defense (especially for direct Supabase SDK calls in client components)
