# Team System — Design & Implementation Plan

> **Status:** Planning phase. No code written yet.
> **Last updated:** 2026-05-10

---

## 1. Overview

This document covers the full design for introducing **Teams (Cohorts)** into TriEval. The goal is to enable a **program lead** (course instructor, incubator director) to manage their own cohort of entrepreneurs and evaluators — seeing only their own team's data — while a **super admin** retains global control over the platform.

---

## 2. Role Renaming & New Role

### Before
| Role | Access |
|------|--------|
| `admin` | Everything |
| `evaluator` | Assigned decks only |
| `entrepreneur` | Own submissions only |

### After
| Role | New Name | Access |
|------|----------|--------|
| `admin` → | **`super_admin`** | Everything (unchanged + new team management features) |
| *(new)* | **`admin`** | Own cohort only: entrepreneurs, evaluators, analytics, batch evaluations |
| `evaluator` | **`evaluator`** | Assigned decks (same, but now scoped to a cohort) |
| `entrepreneur` | **`entrepreneur`** | Own submissions (same, but now member of a cohort) |

> **Important naming note:** The existing `teams` table in the database stores *startup entities* (a founder's submission group). The new concept being introduced is a **Cohort** — an organizational unit created by a super admin and led by an admin (program lead). To avoid confusion in the database, this new entity will be named `cohorts` in code. The user-facing label will be **"Team"** in the UI.

---

## 3. The Cohort Data Model

### New table: `cohorts`
```
cohort_id         uuid (PK)
name              text                 — e.g. "Spring 2026 AI Track"
description       text
program_type      text                 — e.g. incubator / course / accelerator / competition
created_by        uuid (FK → profiles) — super admin who created it
admin_user_id     uuid (FK → profiles) — the assigned program lead
created_at        timestamptz
updated_at        timestamptz
status            text                 — active / archived
```

### New table: `cohort_members`
```
cohort_member_id  uuid (PK)
cohort_id         uuid (FK → cohorts)
user_id           uuid (FK → profiles)
role              text                 — entrepreneur / evaluator
joined_at         timestamptz
```

### Changes to existing tables
| Table | Change |
|-------|--------|
| `profiles` | Add `role` value `super_admin`; rename current `admin` → `super_admin` in DB |
| `decks` | Add `cohort_id` (nullable FK → cohorts) |
| `evaluation_jobs` | Add `cohort_id` (nullable FK → cohorts) |
| `comparison_groups` | Add `cohort_id` (nullable FK → cohorts) |
| `assignments` | Add `cohort_id` (nullable FK → cohorts) — for filtering evaluator assignments by team |

---

## 4. Role Hierarchy Diagram

```mermaid
graph TD
    SA[🔑 Super Admin<br/>Platform Operator]
    A[👤 Admin<br/>Program Lead / Instructor]
    E[📋 Evaluator<br/>Human Reviewer]
    EN[🚀 Entrepreneur<br/>Startup Founder]

    SA -->|creates & manages| C1[Cohort A<br/>Spring 2026 AI]
    SA -->|creates & manages| C2[Cohort B<br/>MedTech 2026]
    SA -->|creates & manages| C3[Cohort C<br/>General Track]

    A -->|leads| C1
    E -->|member of| C1
    EN -->|member of| C1

    SA -.->|sees all| C1
    SA -.->|sees all| C2
    SA -.->|sees all| C3

    A -.->|sees only| C1

    style SA fill:#7C3AED,color:#fff
    style A fill:#2563EB,color:#fff
    style E fill:#059669,color:#fff
    style EN fill:#D97706,color:#fff
    style C1 fill:#1e293b,color:#fff
    style C2 fill:#1e293b,color:#fff
    style C3 fill:#1e293b,color:#fff
```

---

## 5. Data Access Matrix

| Feature | Super Admin | Admin (Program Lead) | Evaluator | Entrepreneur |
|---------|:-----------:|:--------------------:|:---------:|:------------:|
| View all cohorts | ✅ | ❌ (own only) | ❌ | ❌ |
| Create cohorts | ✅ | ❌ | ❌ | ❌ |
| Assign admin to cohort | ✅ | ❌ | ❌ | ❌ |
| Add members to cohort | ✅ | ✅ (own cohort) | ❌ | ❌ |
| View all submissions (global) | ✅ | ❌ | ❌ | ❌ |
| View cohort submissions | ✅ | ✅ (own) | ✅ (assigned) | ✅ (own) |
| Upload decks | ✅ | ✅ (own cohort) | ❌ | ✅ |
| Run batch evaluations | ✅ | ✅ (own cohort) | ❌ | ❌ |
| Assign evaluators to decks | ✅ | ✅ (own cohort) | ❌ | ❌ |
| Create/manage system judges | ✅ | ❌ | ❌ | ❌ |
| Create custom judges | ✅ | ✅ | ❌ | ✅ (own) |
| View cohort analytics | ✅ | ✅ (own) | ❌ | ❌ |
| View global analytics | ✅ | ❌ | ❌ | ❌ |
| View own analytics | ✅ | ✅ | ❌ | ✅ |
| Edit global settings/rubrics | ✅ | ❌ | ❌ | ❌ |
| Edit cohort rubric preferences | ✅ | ✅ (own) | ❌ | ❌ |
| Manage all users (global) | ✅ | ❌ | ❌ | ❌ |
| Manage cohort members | ✅ | ✅ (own) | ❌ | ❌ |
| Export reports | ✅ | ✅ (own cohort) | ❌ | ✅ (own) |
| Shortlist | ✅ | ✅ (own cohort) | ❌ | ❌ |

---

## 6. Full User Flow Diagrams

### 6.1 — Super Admin: Create a Cohort and Assign a Program Lead

```mermaid
flowchart TD
    SA_LOGIN([Super Admin logs in]) --> SA_DASH[Super Admin Dashboard]
    SA_DASH --> TEAMS_PAGE[/admin/teams — Cohorts Management]
    TEAMS_PAGE --> CREATE_TEAM[Click 'New Cohort']
    CREATE_TEAM --> FILL_FORM["Fill form:
    - Cohort name
    - Program type
    - Description"]
    FILL_FORM --> ASSIGN_LEAD["Assign Program Lead
    (search existing admin user
    or invite new user)"]
    ASSIGN_LEAD --> SAVE[Save Cohort]
    SAVE --> COHORT_CREATED[Cohort created ✅]
    COHORT_CREATED --> ADD_MEMBERS["Optionally add members:
    - Search/invite entrepreneurs
    - Search/invite evaluators"]
    ADD_MEMBERS --> DONE([Cohort ready for use])
```

---

### 6.2 — Super Admin: Add a User to a Cohort

```mermaid
flowchart TD
    SA[Super Admin] --> USERS[/admin/users — User Management]
    USERS --> FIND[Search for user by email]
    FIND --> USER_PROFILE[Open user profile]
    USER_PROFILE --> ASSIGN_COHORT[Assign to cohort]
    ASSIGN_COHORT --> SET_ROLE["Set role within cohort:
    entrepreneur or evaluator"]
    SET_ROLE --> SAVE[Save]
    SAVE --> USER_NOTIFIED[User sees cohort in their workspace]

    SA --> COHORT_PAGE[/admin/teams/:id — Cohort Detail]
    COHORT_PAGE --> INVITE[Invite by email]
    INVITE --> EMAIL_SENT[Invite email sent]
    EMAIL_SENT --> USER_SIGNS_UP[User signs up → auto-added to cohort]
```

---

### 6.3 — Admin (Program Lead): Cohort Dashboard Flow

```mermaid
flowchart TD
    A_LOGIN([Admin / Program Lead logs in]) --> A_DASH[Team Dashboard]

    A_DASH --> ENT_VIEW[Entrepreneurs Panel]
    A_DASH --> EVAL_VIEW[Evaluators Panel]
    A_DASH --> ANALYTICS[Cohort Analytics]
    A_DASH --> SUBMISSIONS[Cohort Submissions]
    A_DASH --> BATCH[Run Batch Evaluation]

    ENT_VIEW --> ENT_LIST["List of entrepreneurs
    in this cohort
    + their submission status"]
    ENT_LIST --> ENT_DRILL["Drill into entrepreneur:
    - Submissions
    - Scores
    - Latest report"]

    EVAL_VIEW --> EVAL_LIST["List of evaluators
    in this cohort
    + their assignment queue"]
    EVAL_LIST --> ASSIGN_EVAL["Assign evaluator
    to a deck"]

    ANALYTICS --> COHORT_METRICS["Cohort metrics:
    - Avg score
    - Pass rate
    - Criteria heatmap
    - Submission pipeline
    - Top / at-risk entrepreneurs"]

    SUBMISSIONS --> DECK_LIST["All decks submitted
    by cohort entrepreneurs"]
    DECK_LIST --> VIEW_REPORT[View evaluation report]

    BATCH --> COMP_GROUP["Create comparison group
    scoped to this cohort"]
    COMP_GROUP --> RUN[Run evaluations]
    RUN --> RESULTS[View results + export]
```

---

### 6.4 — Entrepreneur: Joining a Cohort and Submitting

```mermaid
flowchart TD
    INVITE([Receives invite link or email]) --> SIGNUP[Sign up / Log in]
    SIGNUP --> COHORT_JOIN[Auto-added to cohort as entrepreneur]
    COHORT_JOIN --> WORKSPACE[Entrepreneur Workspace]
    WORKSPACE --> UPLOAD[Upload pitch deck]
    UPLOAD --> EVAL_MODE["Choose evaluation mode:
    AI / Human / Hybrid"]
    EVAL_MODE --> SUBMITTED[Submission created]
    SUBMITTED --> WAIT[Wait for evaluation]
    WAIT --> REPORT[View evaluation report]
    REPORT --> ITERATE["Iterate pitch:
    Upload new version"]
    ITERATE --> COMPARE[Compare before vs. after scores]
```

---

### 6.5 — Evaluator: Cohort-Scoped Assignment Flow

```mermaid
flowchart TD
    E_LOGIN([Evaluator logs in]) --> E_DASH[Evaluator Dashboard]
    E_DASH --> QUEUE["Assignment queue
    (only decks from their cohort)"]
    QUEUE --> PICK[Open assigned deck]
    PICK --> VIEW_DECK[View PDF / Video]
    VIEW_DECK --> SCORE["Score each criterion
    + write pros/cons/recommendations"]
    SCORE --> RECOMMEND[Vote: Recommend / Not Recommend]
    RECOMMEND --> SUBMIT[Submit evaluation]
    SUBMIT --> DONE[Assignment marked complete]
    DONE --> QUEUE
```

---

## 7. New Navigation Structure

### Super Admin Navigation (current admin nav + new)
```
Dashboard (global)
├── Upload
├── Submissions (all cohorts)
├── Teams / Cohorts ← NEW
│   ├── All Cohorts
│   ├── Create Cohort
│   └── [Cohort Detail: members, settings]
├── Review Groups
├── Users (global)
├── Judges (system library)
├── Human Review
├── Analytics (global)
├── Settings (global)
└── Shortlist
```

### Admin (Program Lead) Navigation — NEW ROLE
```
Dashboard (cohort)
├── My Cohort ← NEW
│   ├── Entrepreneurs (+ their submission statuses)
│   └── Evaluators (+ their assignment statuses)
├── Submissions (cohort-scoped)
├── Review Groups (cohort-scoped)
├── Human Review (cohort-scoped)
├── Analytics (cohort-scoped) ← SCOPED
├── Settings (cohort preferences only)
└── Shortlist (cohort-scoped)
```

---

## 8. The Admin (Program Lead) Dashboard — Key Views

### 8.1 Cohort Overview Cards
```
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Entrepreneurs  │  │   Evaluators    │  │  Submissions    │  │   Avg Score     │
│      12         │  │       4         │  │      28         │  │     6.4 / 10    │
│  3 not yet sub  │  │  2 have pending │  │  18 evaluated   │  │  Pass rate 61%  │
└─────────────────┘  └─────────────────┘  └─────────────────┘  └─────────────────┘
```

### 8.2 Entrepreneur Status Table
| Entrepreneur | Team | Submissions | Latest Score | Status | Action |
|---|---|---|---|---|---|
| Alice Chen | TechVent | 2 | 7.2 | Evaluated | View |
| Bob Park | MediAI | 1 | — | Pending | Assign |
| Carol Wu | GreenStack | 3 | 5.8 | Evaluated | View |

### 8.3 Evaluator Workload Table
| Evaluator | Assigned | Completed | Pending |
|---|---|---|---|
| Dr. Singh | 8 | 6 | 2 |
| Prof. Chen | 5 | 5 | 0 |

---

## 9. Implementation Phases

### Phase 1 — Database & Auth Foundation
- [ ] Add `super_admin` role value to `profiles.role`
- [ ] Migrate existing `admin` users to `super_admin` in DB
- [ ] Create `cohorts` table
- [ ] Create `cohort_members` table
- [ ] Add `cohort_id` FK to `decks`, `evaluation_jobs`, `comparison_groups`, `assignments`
- [ ] Update RLS policies: admins can only read/write rows where `cohort_id` = their assigned cohort
- [ ] Update `useRequireRole()` and auth middleware to handle `super_admin` vs `admin`

### Phase 2 — Super Admin: Team Management UI
- [ ] New page: `/admin/teams` — list all cohorts
- [ ] New page: `/admin/teams/new` — create cohort form
- [ ] New page: `/admin/teams/[id]` — cohort detail (members, settings, stats)
- [ ] Add "Assign to cohort" to User management page
- [ ] Add cohort invite flow (email invite → auto-join on signup)
- [ ] Add `super_admin` guard to all existing admin pages (no behavior change, just rename)

### Phase 3 — Admin (Program Lead) Role & Dashboard
- [ ] Create new role-based layout for `admin` (program lead)
- [ ] New page: `/admin-dashboard` — cohort overview (or reuse `/admin` with role gating)
- [ ] Cohort entrepreneurs view with submission statuses
- [ ] Cohort evaluators view with assignment workloads
- [ ] Scoped submissions page (filter by cohort)
- [ ] Scoped review groups page (filter by cohort)
- [ ] Scoped human review page (filter by cohort)
- [ ] Scoped shortlist page

### Phase 4 — Scoped Analytics
- [ ] Update analytics page to accept `cohort_id` param
- [ ] Admin (program lead) always sees cohort-filtered analytics
- [ ] Super admin sees global analytics with optional cohort filter dropdown
- [ ] Add cohort comparison view to super admin analytics (side-by-side cohorts)

### Phase 5 — Evaluator & Entrepreneur Cohort Awareness
- [ ] Entrepreneur workspace shows cohort name/branding
- [ ] Evaluator queue scoped to their cohort assignments only
- [ ] Users can only be in one cohort at a time (or optionally multiple — TBD)
- [ ] Settings: cohort-level rubric preferences (admin can set defaults for their cohort)

### Phase 6 — Polish & Permissions
- [ ] Role-based navigation rendering (admin nav vs super_admin nav)
- [ ] Onboarding flow: new admin lands on cohort setup wizard
- [ ] Audit log: who added/removed who from a cohort
- [ ] Email notifications: invite accepted, new submission in cohort, evaluation complete

---

## 9b. Rubric Management for Team Admin

### What Team Admin Can Do with Rubrics

The team admin (program lead) has full control over how their cohort's pitches are evaluated:

1. **Create cohort rubric groups** — Define named sets of evaluation criteria specific to their program (e.g., a MedTech track might weight R&D at 40%)
2. **Activate a rubric** — Set one rubric group as the active default for all evaluations in their cohort
3. **Override LLM provider** — Choose a different AI model for their cohort
4. **Override prompts** — Customize the evaluation and guidance prompts (or inherit from system)
5. **Test PDF before assigning rubric** — Upload any PDF and run a one-off AI evaluation against the current active rubric to see how it scores, before committing to using that rubric for the whole cohort

### Settings Inheritance Chain

```
System default (super_admin manages)
        ↓  if cohort has no override, uses system default
Cohort settings (admin manages)
        ↓  if startup team has no override, uses cohort settings
Startup team settings (entrepreneur manages — existing feature)
```

### PDF Test Runner Flow

```mermaid
flowchart TD
    A([Admin opens Test PDF]) --> B[Upload a PDF file]
    B --> C[Select judge persona from system library]
    C --> D[Click Run Test]
    D --> E[Server: extract PDF text]
    E --> F[Server: load cohort active rubric]
    F --> G[Server: run AI evaluation — ephemeral, not saved]
    G --> H[Show result: score, criterion breakdown, pros/cons]
    H --> I{Happy with rubric?}
    I -->|Yes| J[Rubric stays active for cohort]
    I -->|No| K[Adjust rubric weights/criteria]
    K --> B
```

---

## 10. Open Questions / Decisions Needed

| Question | Options | Recommendation |
|----------|---------|----------------|
| Can an entrepreneur be in multiple cohorts? | Single / Multiple | Start with single; multi-cohort adds complexity |
| Can an evaluator be shared across cohorts? | Cohort-exclusive / Shared | Allow shared evaluators (super admin assigns to multiple) |
| Who can invite entrepreneurs to a cohort? | Super admin only / Admin too | Admin should be able to invite within their cohort |
| Does admin see evaluator feedback in full detail? | Full / Summary only | Full — they are the program lead |
| Can admin create system judges? | Yes / No | No — only super admin manages global judge library |
| Can admin use custom judges for their cohort? | Yes / No | Yes — they should be able to configure evaluation for their cohort |
| Cohort = single program run, or ongoing? | Per-cohort / Ongoing | Per-cohort (e.g., "Spring 2026") with archive capability |
| Naming in UI: "Team" or "Cohort"? | Team / Cohort / Program / Group | Use "Team" in UI for simplicity; "Cohort" in DB to avoid conflict |

---

## 11. Summary of What Changes vs. What Stays the Same

### What stays the same
- All existing admin features work exactly as they do today — just under the `super_admin` role
- Entrepreneur submission flow is unchanged
- Evaluator review flow is unchanged
- AI evaluation engine, judge system, rubrics, comparison groups — all unchanged
- Analytics page works the same — just gains a cohort-scope filter

### What is new
- `cohorts` and `cohort_members` tables
- `admin` (program lead) role with cohort-scoped access
- `/admin/teams` UI for super admin
- Cohort-scoped dashboard for program leads
- Invite/onboarding flow for cohort members
- RLS policy updates for cohort data isolation

### What is renamed
- `admin` role → `super_admin` in database and code
- "Admin" in UI for platform operators → "Super Admin"
- "Admin" in UI for program leads → "Team Admin" or "Program Lead"
