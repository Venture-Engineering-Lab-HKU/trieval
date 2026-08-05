# TriEval — Product Document

> **Status:** Living document. Updated as the product evolves.
> **Last updated:** 2026-05-10

---

## 1. What Is TriEval?

TriEval is an AI-assisted pitch evaluation platform built for **startup accelerators, university incubators, and innovation programs**. It lets program directors and course instructors manage cohorts of entrepreneurs, run structured evaluations of startup pitch decks (PDF and video), and track progress — all from a single workspace.

The platform bridges three groups who have historically operated in silos:

| Group | Who they are | What they do here |
|-------|-------------|-------------------|
| **Entrepreneurs** | Startup founders, student teams | Submit pitch decks, track feedback, iterate |
| **Evaluators** | Mentors, judges, teaching assistants | Review assigned pitches, score and provide structured feedback |
| **Program Leads** | Course instructors, incubator directors | Oversee their cohort, monitor progress, run evaluations |
| **Platform Admins** | System operators | Manage all programs, settings, judges, infrastructure |

---

## 2. Core Problem Being Solved

Running a startup pitch program is operationally painful:

- **Fragmented feedback**: Judges send scores via email, Google Forms, or spreadsheets. There is no single view of a team's overall evaluation.
- **Inconsistent scoring**: Without a shared rubric and calibrated judge personas, evaluations are subjective and incomparable across cohorts.
- **AI is underutilized**: Most programs use human judges only. AI can provide instant, structured, 24/7 pre-screening before human reviewers even open a deck.
- **No visibility for directors**: Program leads cannot easily see which entrepreneurs are struggling, which evaluators are behind, or how their cohort compares.
- **No iteration support**: Entrepreneurs rarely know *what* to fix. TriEval provides structured criterion-by-criterion feedback and supports before/after version comparisons.

---

## 3. What TriEval Does

### 3.1 Evaluation Engine
- Entrepreneurs submit a pitch deck (PDF or video).
- AI judges (customizable personas simulating VC profiles) evaluate using a weighted rubric.
- Human evaluators optionally add structured reviews.
- The system aggregates all scores into a final report with a pass/fail decision and specific strengths and concerns.

### 3.2 Versioning & A/B Comparison
- Entrepreneurs can submit multiple versions (before/after) of the same pitch.
- The platform tracks progress across versions and compares scores.
- Program leads can run batch comparisons across entire cohorts.

### 3.3 Judge Persona System
- A library of AI judge personas (e.g., a risk-averse healthcare VC, a deep-tech angel investor) each evaluate from a different lens.
- Admins can create custom judge personas via form or raw prompt.
- Judge assignments can be fixed, flexible (auto-assigned), or exhaustive (all judges evaluate).

### 3.4 Cohort Analytics
- Program leads see aggregate and per-entrepreneur analytics: average scores, pass rates, criteria weaknesses, evaluation pipeline health.
- Entrepreneurs see their own progress dashboard.
- Platform admins see global analytics across all cohorts.

### 3.5 Evaluation Modes
| Mode | Description |
|------|-------------|
| AI Only | Fully automated evaluation by selected judge personas |
| Human Only | Manual evaluation by assigned human reviewers |
| Hybrid | Both AI and human evaluations combined |
| Research Mode | AI evaluation augmented with external research and evidence gathering |

---

## 4. User Journeys

### Entrepreneur
1. Sign up → join a cohort (program/team)
2. Upload pitch deck (PDF or video)
3. Choose evaluation mode and options
4. Wait for evaluation to complete (AI is near-instant; human takes longer)
5. View detailed report: overall score, criteria breakdown, AI judge consensus, human reviewer notes
6. Iterate, upload a new version, compare scores
7. Export or share final report

### Evaluator (Human Reviewer)
1. Assigned to a cohort by the program lead
2. Receives deck assignments in their queue
3. Opens deck PDF/video, scores each criterion, writes structured feedback
4. Submits evaluation — feeds into the aggregate report

### Program Lead (Team Admin — *new role being introduced*)
1. Created by Super Admin and assigned a cohort
2. Invites or assigns entrepreneurs and evaluators to the cohort
3. Monitors submission status of all entrepreneurs
4. Triggers batch evaluations via comparison groups
5. Views cohort-level analytics: who's behind, who's excelling, pipeline health
6. Exports results for program reporting

### Super Admin (Platform Operator)
1. Manages all programs/cohorts across the platform
2. Creates cohorts, appoints program leads
3. Manages the global judge library and system settings
4. Views platform-wide analytics
5. Configures evaluation rubrics, prompts, and LLM providers

---

## 5. Current Roles (Before Team System)

```
super_admin  →  Global: everything
evaluator    →  Review assigned decks
entrepreneur →  Submit decks, view own results
```

---

## 6. Target Role Architecture (After Team System)

```
super_admin   →  Global: all cohorts, settings, judges, infrastructure
admin         →  Cohort-scoped: own team's entrepreneurs + evaluators + analytics
evaluator     →  Assigned to a cohort: review assigned decks
entrepreneur  →  Member of a cohort: submit decks, view own results
```

See [team-system-plan.md](plans/team-system-plan.md) for the full design and implementation plan.

---

## 7. Key Differentiators

1. **Multi-persona AI evaluation** — not a single AI score, but a panel of simulated judges with distinct investment philosophies
2. **Cohort management built-in** — designed for programs running 10–100+ teams, not just individual submissions
3. **Hybrid AI + Human** — combines speed of AI with credibility of human review
4. **Before/After versioning** — explicitly supports pitch iteration, not just one-shot evaluation
5. **Configurable rubrics** — each program can weight criteria differently (e.g., a med-tech program weights R&D higher)
6. **Research mode** — AI can gather external context (market size, competitor landscape) before scoring

---

## 8. Target Users

| Segment | Example |
|---------|---------|
| University incubators | Business school startup competitions |
| Accelerator programs | Cohort-based 12-week programs |
| Innovation challenges | Corporate or government-run pitch competitions |
| Venture studios | Internal deal screening and evaluation |
| Angel networks | Early-stage deal flow management |

---

## 9. What We Are Building Next

The immediate next milestone is the **Team System** — introducing the `admin` (program lead) role that sits between `entrepreneur`/`evaluator` and `super_admin`. This unlocks the core use case: a course instructor or incubator director managing their own cohort independently, without needing platform-level access.

See `plans/team-system-plan.md` for the full specification, flowcharts, and implementation phases.
