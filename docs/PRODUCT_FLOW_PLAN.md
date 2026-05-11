# TriEval — Updated Product Flow Plan

> **Status:** Draft — Team Admin signup flow pending manager approval
> **Last updated:** 2026-05-12

---

## 1. Role Definitions

### 1.1 The Four Roles

| Role | Who they are | Key characteristic |
|------|-------------|-------------------|
| **Super Admin** | Platform operators | Global access, largely unchanged |
| **Team Admin** | Program leads, instructors, incubator directors | Creates and manages teams; can also submit their own decks |
| **Entrepreneur** | Startup founders, student teams | Submits decks; can be in multiple teams or none |
| **Evaluator** | Mentors, reviewers, TAs | Reviews assigned decks; can be in multiple teams |

### 1.2 Multi-Role and Multi-Team Rules

- A single user account can belong to **multiple teams simultaneously**
- A user can hold **multiple roles** (e.g., someone who evaluates in one program and pitches in another)
- Role switching is a settings-level action — not a re-registration
- Team Admins can manage multiple teams from one account
- Evaluators are **not part of any team by default** — they only join through admin invitation
- Entrepreneurs can belong to zero teams and still use the platform independently

### 1.3 Signup Roles

At signup users choose from:
- Entrepreneur
- Evaluator
- Team Admin *(self-signup enabled for now — pending manager approval on whether this should become invite-only)*

Super Admin accounts are platform-level only. No self-signup.

---

## 2. Team / Cohort System

### 2.1 What a Team Is

A Team is a scoped workspace that groups people and configuration together.

Each team has:
- One or more **Team Admins** who manage it
- Zero or more **Entrepreneurs** who submit decks
- Zero or more **Evaluators** who review decks
- Its own **active rubric** (custom or system default)
- Its own **judge configuration**
- Its own **evaluation mode setting** (locked or entrepreneur's choice)
- Its own **submission history**

### 2.2 Membership Rules

| Entity | Rule |
|--------|------|
| Admins per team | One or more |
| Entrepreneurs per team | Unlimited |
| Evaluators per team | Unlimited |
| Teams per entrepreneur | Unlimited (0, 1, or many) |
| Teams per evaluator | Unlimited — assigned by admin only |
| Teams per admin | Unlimited |

### 2.3 How Members Join a Team

Team Admins invite members by typing an email address and selecting a role (entrepreneur or evaluator).

- If the person **already has an account** → they join the team (notification sent)
- If the person **does not have an account** → they receive a signup link pre-configured with team and role

Entrepreneurs can also join a team through an invite without changing their existing role.

---

## 3. Rubric Assignment Logic

When an evaluation runs, the rubric is determined by whether the submission is tied to a team:

```
Submission is evaluated
         │
         ▼
   Is it tied to a team?
         │
    ┌────┴────┐
   YES        NO
    │          │
    ▼          ▼
Team's       System
active       default
rubric       rubric
```

- Each team has exactly one **active rubric** at a time
- Rubrics are **snapshotted at evaluation time** — changing the rubric later does not affect past reports
- If an entrepreneur belongs to multiple teams and submits, they choose which team the submission belongs to at creation time

---

## 4. Flowcharts

### 4.1 Signup and Onboarding

```mermaid
flowchart TD
    A[User visits signup] --> B[Name, email, password]
    B --> C{Select role}
    C --> E[Entrepreneur]
    C --> EV[Evaluator]
    C --> TA[Team Admin]

    E --> D{Has invite link?}
    EV --> D
    D -->|Yes| F[Team and role pre-filled\nJoins team on account creation]
    D -->|No| G[Account created\nNo team assigned yet]

    F --> H[Entrepreneur workspace\nTeam visible in sidebar]
    G --> I[Entrepreneur workspace\nNo team — default rubric applies\nCan join a team later via invite]

    EV --> D2{Has invite link?}
    D2 -->|Yes| J[Joins team on account creation]
    D2 -->|No| K[Evaluator queue\nEmpty until assigned to a team by admin]
    J --> L[Evaluator queue\nAssigned team submissions visible]

    TA --> M[Team Admin dashboard\nPrompted to create first team]
```

---

### 4.2 Team Admin — Team Setup and Member Management

```mermaid
flowchart TD
    A[Team Admin logs in] --> B[Dashboard\nList of all managed teams]
    B --> C{Action}

    C -->|Create new team| D[Enter team name and description]
    D --> E[Configure team settings]

    C -->|Select existing team| E

    E --> F[Set active rubric\nPick from library or create new]
    E --> G[Configure judges\nChoose from global library or customize]
    E --> H[Set evaluation mode\nLock to one mode OR let entrepreneur choose]
    E --> I[Set submission window\nOptional open and close dates]

    F & G & H & I --> J[Invite members]

    J --> K[Type email\nSelect role: Entrepreneur or Evaluator]
    K --> L{User exists?}

    L -->|Yes| M[Added to team\nEmail notification sent]
    L -->|No| N[Invite email sent\nSignup link pre-fills team and role]

    M & N --> O[Member in team roster]

    O --> P[Admin can switch between\nmultiple teams from dashboard]
```

---

### 4.3 Team Admin — Uploading PDFs

```mermaid
flowchart TD
    A[Team Admin] --> B{What are they uploading?}

    B -->|On behalf of a team member| C[Admin Batch Upload Page\nSingle or multiple PDFs]
    C --> D[Select target team]
    D --> E[Upload PDFs]
    E --> F[Name each submission]
    F --> G[Optionally assign to a specific entrepreneur]
    G --> H[Submit\nRecords created under that team\nTeam rubric applies]

    B -->|Their own pitch| I[Same flow as Entrepreneur\nSee 4.4\nThey choose a team context like any entrepreneur]
```

---

### 4.4 Entrepreneur — Full Submission Flow

```mermaid
flowchart TD
    A[Entrepreneur logs in] --> B[Workspace\nAll submissions across all teams shown]
    B --> C[New Submission]

    C --> D{Member of any team?}
    D -->|One team| E[Team auto-selected]
    D -->|Multiple teams| F[Choose which team this belongs to]
    D -->|No team| G[No team selected\nDefault system rubric will apply]

    E & F & G --> H[Name the submission]
    H --> H2[Name the first version\nEntrepreneur chooses — not auto-named]
    H2 --> I[Upload PDF]

    I --> J{Team has locked evaluation mode?}
    J -->|Yes — mode is fixed| K[Mode shown to entrepreneur\nCannot change]
    J -->|No — entrepreneur chooses| L[Select mode\nAI / Human / Hybrid]

    K & L --> M[Add context notes for judges\nOptional]
    M --> N[Submit]

    N --> O{Which mode?}

    O -->|AI or Hybrid| P[Evaluation Setup\nAuto-select judges or manual pick]
    P --> Q[Start evaluation]
    Q --> R[Real-time progress screen]
    R --> S{Result}
    S -->|Completed| T[View Report]
    S -->|Failed| U[Retry\nDiagnostic reason shown]

    O -->|Human| V[Queued for evaluator assignment\nEntrepreneur sees: Pending human review]
    V --> W[Team admin assigns an evaluator]
    W --> X[Entrepreneur notified\nEvaluator reviews and submits]
    X --> T

    O -->|Hybrid| P2[AI runs immediately\nHuman queued in parallel]
    P2 --> T

    T --> Y{Iterate?}
    Y -->|Yes| Z[Add new version\nCustom version name\nInherits team context\nChoose mode again]
    Z --> J
    Y -->|No| AA[Done]
```

---

### 4.5 Evaluator — Review Flow

```mermaid
flowchart TD
    A[Evaluator logs in] --> B[Review Queue\nFiltered to teams they belong to]

    B --> C{Any assignments?}
    C -->|No| D[Empty state\nShows which teams they are in\nContact info for team admin]
    C -->|Yes| E[Assignment list\nTeam name, company name\nDeadline if set, status]

    E --> F[Open an assignment]
    F --> G[Split-screen view\nPDF viewer on left\nScoring form on right]

    G --> H[Rubric overview panel\nAll criteria visible before scoring begins]
    H --> I[Score each criterion\nSlider or segmented visual input\nNot a raw number box]
    I --> J[Write structured feedback\nStrengths / Weaknesses / Recommendations]
    J --> K[Single pass-fail decision]

    K --> L{Action}
    L -->|Save draft| M[Saved — return anytime\nQueue shows In Progress]
    L -->|Submit| N[Review submitted]

    M --> F

    N --> O[Can now see other evaluators'\nreviews on the same submission]
    O --> P{Update own review?}
    P -->|Yes — no time restriction| Q[Edit and resubmit\nPrevious version logged]
    P -->|No| R[Done — back to queue]
```

---

### 4.6 Submission Visibility by Role

```mermaid
flowchart TD
    A[User opens submissions] --> B{Role}

    B -->|Entrepreneur| C[Own submissions only\nAcross all teams they are in\nOptional filter by team]
    B -->|Evaluator| D[Submissions assigned to them\nAcross all their teams\nCan see co-evaluators' reviews after submitting own]
    B -->|Team Admin| E[All submissions in their teams\nAll entrepreneurs' work\nFilter by team / status / entrepreneur]
    B -->|Super Admin| F[Everything\nAll teams, all submissions, all evaluations]

    C --> G[Can view own report only]
    D --> H[Can view assigned submissions\nCan see all reviews on same deck]
    E --> I[Can view any report\nCan assign evaluators\nCan trigger evaluations\nCan shortlist]
    F --> J[Full access]
```

---

### 4.7 Role Switching

```mermaid
flowchart TD
    A[User in account settings] --> B[Current roles shown]

    B --> C{Has multiple roles?}
    C -->|Yes| D[Active view selector in nav\nEntrepreneur view / Evaluator view]
    C -->|No| E[Option to add a role]

    E --> F[Select role to add\nEntrepreneur or Evaluator]
    F --> G[Role added instantly]
    G --> D

    D --> H[Navigation adapts to active view\nData scoped accordingly]
```

---

## 5. Feature Matrix

### 5.1 Entrepreneur

| Feature | Available | Notes |
|---------|-----------|-------|
| Submit a pitch PDF | ✅ | |
| Name the first version | ✅ | No longer auto-named "Initial pitch" |
| Choose team context on submit | ✅ | If in one or more teams |
| Submit without a team | ✅ | Default rubric applies |
| Choose evaluation mode | ✅ | Unless team admin has locked it |
| Add new versions | ✅ | Any time; custom name each time |
| New version inherits team context | ✅ | Mode is re-selectable |
| Run AI evaluation | ✅ | |
| Request human review | ✅ | Queued for admin assignment |
| View evaluation report | ✅ | Score, criteria, feedback |
| See pass/fail outcome | ✅ | |
| Compare two versions | ✅ | Side-by-side scores per criterion |
| See which rubric applies | ✅ | Read-only view |
| See their team memberships | ✅ | Visible in workspace |
| See program deadlines | ✅ | If set by team admin |
| Change password | ✅ | Account settings |
| Change display name | ✅ | Account settings |
| Switch to evaluator view | ✅ | If they also hold the evaluator role |
| Export their own report | ✅ | |
| Delete a submission | ✅ | Only before first evaluation starts |
| Edit rubric | ❌ | Team admin only |
| Create custom judges | ❌ | Team admin only |
| Edit prompts | ❌ | Super admin only |
| See other entrepreneurs' work | ❌ | |
| See individual judge/evaluator identity | ❌ | Company-level feedback only |

---

### 5.2 Evaluator

| Feature | Available | Notes |
|---------|-----------|-------|
| Review queue filtered to their teams | ✅ | |
| Filter queue by status and team | ✅ | |
| Split-screen: PDF alongside scoring form | ✅ | Not a separate tab |
| Rubric criteria overview before scoring | ✅ | |
| Visual score input | ✅ | Slider or segmented scale |
| Structured feedback fields | ✅ | Strengths / Weaknesses / Recommendations |
| Single pass/fail decision | ✅ | Replaces redundant dual fields |
| Save draft | ✅ | |
| Submit review | ✅ | |
| Update submitted review | ✅ | Any time — no restriction |
| See other evaluators' reviews | ✅ | Only after submitting their own review |
| Personal review history | ✅ | All past submissions |
| Personal scoring stats | ✅ | Reviews done, avg score given, pass rate |
| Switch to entrepreneur view | ✅ | If they also hold the entrepreneur role |
| Decline an assignment | ❌ | Not in current scope |
| See entrepreneur contact info | ❌ | Team name and submission only |
| Access program-level analytics | ❌ | Team admin only |

---

### 5.3 Team Admin

| Feature | Available | Notes |
|---------|-----------|-------|
| Create teams | ✅ | Multiple per account |
| Manage multiple teams | ✅ | Switch from dashboard |
| Invite entrepreneurs by email | ✅ | |
| Invite evaluators by email | ✅ | |
| Remove members | ✅ | |
| Batch upload PDFs for team | ✅ | Admin upload page |
| Submit their own pitch | ✅ | Uses entrepreneur flow |
| Set active rubric per team | ✅ | |
| Create and customize rubrics | ✅ | Per-team |
| Configure judges per team | ✅ | From global library or customized |
| Lock or unlock evaluation mode | ✅ | Per-team setting |
| Set submission window dates | ✅ | Optional |
| See all submissions in their teams | ✅ | |
| Assign evaluators to submissions | ✅ | Human review queue |
| Trigger or re-trigger evaluations | ✅ | On any submission in their teams |
| View any report in their teams | ✅ | |
| Monitor evaluator workload | ✅ | Assigned vs completed |
| Cohort-level analytics | ✅ | Avg score, pass rate, criteria weakness map |
| Shortlist teams for next stage | ✅ | Quota-based ranking |
| Export results to CSV | ✅ | |
| Edit global judge library | ❌ | Super admin only |
| Edit LLM prompts | ❌ | Super admin only |
| See other teams' data | ❌ | Scoped to own teams only |

---

## 6. Open Questions — Pending Decisions

| # | Question | Status |
|---|----------|--------|
| 1 | Should Team Admin be available at signup or require an invite? | **Pending manager approval** |
| 2 | Can a Team Admin also be an evaluator within their own team? | **TBD** |
| 3 | Should entrepreneurs see evaluator identity in their report? | **TBD** |
| 4 | What happens to independent submissions if the default rubric changes? | **TBD** |
| 5 | Can entrepreneurs see the rubric criteria before submitting (so they know what they'll be judged on)? | **TBD** |
| 6 | Should evaluators see a comparison of their score vs the panel average after all reviews are in? | **TBD** |

---

## 7. Implementation Notes — Built to Change

These notes are written so that pending decisions (especially #1 — Team Admin signup) can be changed with minimal code impact.

### 7.1 Role Storage

Store roles as an **array** on the user record, not a single string enum. This allows multi-role users without a schema migration when requirements change.

```
user.roles = ['entrepreneur']
user.roles = ['entrepreneur', 'evaluator']
user.roles = ['team_admin', 'entrepreneur']
```

### 7.2 Team Admin Signup Toggle

Visibility of "Team Admin" in the signup role selector should be controlled by a **feature flag** — a single config value. When the decision changes (self-signup vs invite-only), it is a config change, not a code change.

### 7.3 Invitation System First

Build invitations as the primary path for all team membership — even when self-signup is also allowed. Invites must:
- Pre-fill role and team
- Work for both existing accounts and new signups
- Be revocable by the team admin
- Support bulk invite (multiple emails at once)

### 7.4 Rubric Snapshots

Every evaluation run must record:
- The rubric ID and the exact rubric content at evaluation time
- The team context (`team_id` or null)

Reports must always be reproducible and must not change when the rubric is updated.

### 7.5 Submission Team Scoping

Every submission record has an optional `team_id`. Null means independent. This field drives:
- Which rubric is used
- Who can see the submission
- Which analytics it contributes to

---

## 8. What Changes from the Current Product

| Current | New |
|---------|-----|
| Signup: entrepreneur or evaluator only | Signup: entrepreneur, evaluator, or team admin |
| Single role per user | Multiple roles per user; view switcher in nav |
| Evaluators cannot update submitted reviews | Evaluators can update any time |
| Evaluators cannot see co-evaluator scores | Evaluators see co-evaluator scores after submitting own |
| Team admin has no real dashboard | Team admin has a full management dashboard |
| Admin upload and entrepreneur upload are separate systems | Unified — admin upload is a superset of entrepreneur upload |
| Submissions not linked to user who created them | All submissions track creator |
| No invitation system | Email invitation for all team memberships |
| Entrepreneurs do not know their team | Team memberships visible in workspace |
| First version always named "Initial pitch" | Entrepreneur names every version including the first |
| New versions hardcoded to AI mode | New versions inherit team default or re-selectable |
| Rubric editing in entrepreneur settings | Rubric editing in team admin only |
| Custom judge creation in entrepreneur settings | Custom judge creation in team admin only |
| Score inputs are plain number fields | Score inputs are sliders or segmented visual scales |
| Redundant pass/fail + recommend vote fields for evaluators | Single pass/fail decision per review |
| PDF opens in a separate tab for evaluators | Split-screen: PDF alongside scoring form |
| Evaluator sees "before"/"after" as version label | Evaluator sees the actual version name set by the entrepreneur |
| No account settings for any role | Password change, name change, role management for all roles |
