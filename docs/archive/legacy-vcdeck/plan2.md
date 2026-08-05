C Pitch Deck Evaluator — Project Brief
1) Goal & Users
Build a web app where founders upload pitch decks (PDF), select simulated VC judges (J1–J30), and trigger structured evaluations: numeric scores, qualitative feedback, and a pass/fail decision for next-round advancement. Designed for research (DiD) and accelerator-style triage.
Primary users:
Founder (uploader)
Admin/Researcher (manages judges, rubrics, exports, quality control)
Simulated Judge Engine (uses our 30 synthetic judges + behavior params to generate scores/feedback)

2) Core Features (MVP)
1.Secure Upload
oAccept PDF only (max 50MB). Virus scan + file-type validation.
oAuto-create a “submission” record (team_id, deck_version: before/after, timestamp).
2.Judge Selection & Assignment
oChoose any subset of simulated judges (J1–J30) or use “Auto-Assign 5 per deck.”
oEnforce constraint: a judge cannot evaluate both before and after for the same team.
oWorkload balancer (try to keep 55–56 per judge overall).
3.Evaluation Rubric
oDefault numeric criteria (1–7): Novelty, Usefulness, Team, Market, Traction, Financials, Story/Design, plus overall score.
oFree-text feedback (Pros, Cons, Recommendations).
oPass/Fail toggle (advance to next round).
4.Simulated Judge Engine
oUses judge traits & behavior params (strictness, variability, novelty/usefulness bias, expertise match bonus/penalty, fatigue, speed).
oGenerates: per-criterion scores, overall score, qualitative feedback (templated + stochastic), decision.
oOptional: “Human override” mode off by default (this MVP is simulation-only).
5.Results & Exports
oDeck-level dashboard: average scores, distribution, judge comments, pass rate.
oCSV/XLSX export for analysis (includes judge IDs, traits, parameters, timestamps).
oIRR tools: per-criterion ICC/Cronbach’s alpha; judge z-score normalization toggle.
6.Admin Console
oJudge pool view (J1–J30 profiles).
oRubric editor (add/remove criteria, weights).
oAssignment monitor (conflict flags, quota controls).
oData quality checks (missing ratings, outliers, time-on-task sanity).

3) Nice-to-Have (Phase 2)
A/B rubrics (e.g., shorter vs. longer).
Multi-round pipeline (Round 1 triage → Round 2 deep dive).
Custom judge sets (e.g., Fintech panel).
API webhook for sending results to Slack/Email.
Founder portal to view feedback and upload revisions.

4) Data Model (proposed)
users (id, role, email, org)
teams (team_id, metadata)
decks (deck_id, team_id, version {before|after}, file_url, upload_ts)
judges (judge_id, traits JSON, params JSON) — preloaded 30 synthetic profiles
assignments (assignment_id, deck_id, judge_id, assigned_ts)
evaluations (evaluation_id, assignment_id, per-criterion scores JSON, overall_score, pass_fail, feedback_text, duration_sec, created_ts)
rubrics (rubric_id, criteria array with weights, active_flag)
audit_logs (actor, action, entity, ts)

5) Key Logic
Auto-assign: random subject to constraints (5 judges/deck; no judge rates both versions of same team).
Scoring generation:
score = base + judge.strictness 
        + design*judge.design_sensitivity 
        - jargon*judge.jargon_penalty
        + domainMatch*judge.expertise_match_bonus 
        - domainMismatch*judge.expertise_mismatch_penalty
        + noveltyVsUsefulness interaction 
        + fatigue(order_index) 
        + ε * judge.variability
Then clip to rubric scale [1..7]; compute overall via weighted average.
Normalization option: z-score within judge before averaging across judges.
IRR: compute and display reliability metrics per criterion.

6) Pages & UX
Landing / Upload
oDrag-and-drop PDF; choose team; tag as before/after; select sector tags (fintech, AI, etc.).
Judge Selection
oManual multi-select or “Auto-Assign 5”; conflict warnings in real time.
Submission Summary
oShows assigned judges, ETA (simulated), and “Generate Evaluations” button.
Results Dashboard
oScores by criterion, violin/bar charts, pass/fail, top comments, export buttons.
Admin Console
oJudges (cards with traits), Rubric editor, Assignment monitor, Data exports.
Accessibility
oWCAG AA: keyboard nav, alt text, high-contrast mode, ARIA labels.

7) Tech Stack (suggested)
Frontend: Next.js + React, TypeScript, Tailwind, shadcn/ui.
Backend: Node.js (NestJS/Express) or Python (FastAPI).
DB: Postgres (with JSONB for judge params).
Storage: S3-compatible for PDFs.
Auth: Clerk/Auth0 (email magic link).
Jobs: BullMQ/Celery for async evaluation generation.
Infra: Vercel (FE) + AWS/GCP (BE).
Testing: Playwright (e2e), Jest/PyTest (unit).
Analytics: basic event logging + audit logs.

8) Security & Compliance
JWT-based auth; RBAC (founder/admin).
PDF content scanning; signed URLs; limited TTL.
PII minimization; audit logs for all admin actions.
Rate limiting & input validation; file-type whitelisting.

9) Acceptance Criteria (MVP)
Upload a PDF and create a deck record.
Auto-assign 5 judges without violating the before/after constraint.
Click Generate Evaluations → produce 5 full evaluations (scores + feedback + pass/fail).
Display aggregate results and export CSV/XLSX with all fields.
Admin can edit rubric (labels, weights), re-run scoring, and download logs.

10) Sample API Endpoints
POST /api/decks (upload metadata; get signed URL)
POST /api/assignments/auto (deck_id → 5 judges)
POST /api/evaluations/generate (deck_id)
GET /api/decks/{deck_id}/results
GET /api/exports/evaluations?format=xlsx
GET /api/admin/judges
PUT /api/admin/rubric

11) Deliverables
1.Deployed MVP with the pages above + admin console.
2.Preloaded 30 simulated judges with traits and behavior params.
3.XLSX/CSV exports matching our analysis schema.
4.Documentation: data dictionary, API spec, assignment rules, and simulation math.
5.Basic test suite and error monitoring.

12) Future Extensions
Human judge accounts (replace/augment simulation).
Multi-round tournaments with reviewer calibration.
Founder Q&A thread per evaluation.
Sector-specific rubrics and LLM-assisted comment expansion.
