# TriEval Current System: Final Technical Documentation

Scope: current Team Lead, Entrepreneur, and Evaluator system only.

This document is based on the current code paths used by the demo system. It intentionally excludes legacy admin screens, comparison-group architecture, OCR test routes, and unused provider-selection paths.

Date: 2026-05-15

## 1. Executive Summary

TriEval is a role-based pitch evaluation platform built on Next.js and Supabase. Entrepreneurs submit PDF or video pitches. Team Leads manage teams/cohorts, rubrics, AI evaluators, human evaluator assignments, and analytics. Evaluators review assigned human-evaluation work. The AI evaluation path uses an evidence-first pipeline: Gemini extracts pitch evidence from PDFs/videos, optional Tavily research enriches that evidence, and DeepSeek scores the pitch through a panel of AI reviewer personas.

Current production-relevant technology:

| Area | Current implementation |
|---|---|
| Frontend | Next.js App Router, React, TypeScript |
| Auth | Supabase Auth plus `profiles` role metadata |
| Database | Supabase Postgres |
| Storage | Supabase Storage bucket `pitch-decks` |
| PDF evidence extraction | Gemini PDF/File API path |
| Video evidence extraction | Gemini video analysis path |
| Video speech-to-text | YouTube captions, Loom VTT transcript, or Whisper from extracted uploaded audio |
| Whisper providers | Groq Whisper by default, OpenAI Whisper when configured or as fallback |
| External research | Tavily only in research mode and only when configured |
| AI scoring | DeepSeek `deepseek-chat` reviewer panel |
| Human review | Supabase-backed evaluator assignments, drafts, and final reviews |

Important naming distinction:

| Product concept | Database table | Meaning |
|---|---|---|
| Team / cohort | `cohorts` | Product workspace managed by a Team Lead |
| Startup submission | `teams` | Founder/startup entity |
| Pitch version | `decks` | PDF or video version belonging to a startup submission |

## 2. Diagram 1: Technical Foundation

```mermaid
flowchart TD
  Users[Team Lead / Entrepreneur / Evaluator] --> Next[Next.js App Router<br/>React + TypeScript]
  Next --> Auth[Supabase Auth<br/>Profiles + Roles]
  Next --> API[Next.js API Routes]

  API --> DB[(Supabase Postgres<br/>Teams, Decks, Jobs, Reports)]
  Next --> Storage[(Supabase Storage<br/>PDFs, Videos, Extracted Audio)]

  API --> PDF[PDF Decks]
  API --> Video[Video Pitches]

  PDF --> GeminiPDF[Gemini<br/>PDF Evidence Extraction]

  Video --> VideoSources{Video Source}
  VideoSources --> YouTube[YouTube Captions]
  VideoSources --> Loom[Loom Transcript + CDN]
  VideoSources --> Upload[Uploaded Video]
  Upload --> FFmpeg[ffmpeg.wasm<br/>Extract MP3 Audio]
  FFmpeg --> Whisper[Whisper STT<br/>Groq default / OpenAI fallback]
  YouTube --> GeminiVideo[Gemini Video Analysis]
  Loom --> GeminiVideo
  Whisper --> GeminiVideo
  VideoSources --> GeminiVideo

  GeminiPDF --> Evidence[Structured Pitch Evidence]
  GeminiVideo --> Evidence

  Evidence --> Research{Advanced Research?}
  Research -->|Yes| Tavily[Tavily Search]
  Research -->|No| ReviewerPanel[AI Reviewer Panel]
  Tavily --> ReviewerPanel

  ReviewerPanel --> DeepSeek[DeepSeek<br/>deepseek-chat]
  DeepSeek --> Reports[Evaluation Reports]
  Reports --> DB
```

### Diagram Details

This architecture separates five responsibilities:

| Responsibility | Current implementation |
|---|---|
| User workspaces | Role-specific Next.js pages under `/team-admin`, `/entrepreneur`, and `/evaluator` |
| Authentication | Supabase session plus `profiles.role`, `profiles.roles`, and `profiles.active_role` |
| Persistence | Supabase Postgres for users, teams, submissions, jobs, assignments, reports |
| File handling | Supabase Storage for uploaded PDFs, uploaded videos, and extracted MP3 audio |
| AI processing | Gemini for evidence, Tavily for optional research, DeepSeek for scoring |

The foundation is evidence-first. The reviewer panel does not directly score arbitrary uploaded files. First, the system turns the pitch into structured evidence. Then reviewers score that evidence using the active rubric.

## 3. Diagram 2: AI Evaluation Pipeline

```mermaid
flowchart TD
  Start[Entrepreneur Starts Evaluation] --> Access[Role + Deck Access Check]
  Access --> Settings[Load Effective Rubric<br/>Cohort or Default]
  Settings --> Judges[Select 3 AI Reviewers<br/>System or Custom Judges]
  Judges --> Job[Create evaluation_jobs Record]

  Job --> Content{Pitch Type}
  Content -->|PDF| ReadPDF[Gemini Reads PDF]
  Content -->|Video| ReadVideo[Video Pipeline<br/>Captions / Loom / Whisper + Gemini]

  ReadPDF --> Evidence[Save evaluation_evidence]
  ReadVideo --> Evidence

  Evidence --> Research{Research Mode?}
  Research -->|Yes| Tavily[Tavily Market Research]
  Research -->|No| Package[Sanitized Evidence Package]
  Tavily --> Package

  Package --> Reviewers[DeepSeek Reviewer Panel]
  Reviewers --> Scores[Criterion Scores + Feedback]
  Scores --> Aggregate[Aggregate Panel Report]
  Aggregate --> Save[Save evaluation_reports<br/>Save reviewer_evaluations]
  Save --> Complete[Deck + Job Completed]
```

### Pipeline Details

Current API entry point:

| Step | Current code |
|---|---|
| Start evaluation | `POST /api/entrepreneur/versions/[versionId]/evaluate` |
| Job orchestration | `src/lib/evaluation-agent/job-runner.ts` |
| Job persistence | `src/lib/evaluation-agent/persistence.ts` |
| Reviewer panel | `src/lib/evaluation-agent/reviewer-panel.ts` |

AI evaluation records:

| Table | Purpose |
|---|---|
| `evaluation_jobs` | Job state, selected reviewers, rubric snapshot, prompt snapshot |
| `evaluation_job_events` | Progress events for the UI |
| `evaluation_evidence` | Structured evidence package generated from PDF/video |
| `evaluation_reports` | Aggregate panel-level score and decision |
| `reviewer_evaluations` | Individual AI reviewer outputs |

Current models/providers:

| Stage | Provider/model |
|---|---|
| PDF evidence | Gemini, default `gemini-3.1-pro-preview` through `EVALUATION_AGENT_VISION_MODEL` fallback |
| Video evidence | Gemini, default `gemini-2.5-flash` through `GEMINI_VIDEO_MODEL` fallback |
| Advanced research | Tavily Search API |
| AI reviewer scoring | DeepSeek `deepseek-chat` |

## 4. Diagram 3: Role-Based Workflow

```mermaid
flowchart LR
  TeamLead[Team Lead] --> ManageTeam[Manage Team / Cohort]
  TeamLead --> Invite[Invite Entrepreneurs + Evaluators]
  TeamLead --> Settings[Configure Rubric + AI Judges]
  TeamLead --> Assign[Assign Human Evaluators]
  TeamLead --> Analytics[View Team Analytics]

  Entrepreneur[Entrepreneur] --> Submit[Submit PDF or Video]
  Entrepreneur --> ChooseMode[Choose AI / Human / Hybrid]
  Entrepreneur --> RunAI[Run AI Evaluation]
  Entrepreneur --> Versions[Upload New Versions]
  Entrepreneur --> Reports[View Reports]

  Evaluator[Evaluator] --> Queue[View Assigned Reviews]
  Evaluator --> OpenDeck[Open Pitch Deck]
  Evaluator --> Score[Score Rubric Criteria]
  Evaluator --> Draft[Save Draft]
  Evaluator --> Final[Submit Final Review]

  Submit --> Reports
  RunAI --> Reports
  Final --> Reports
  Assign --> Queue
```

### Role Details

| Role | Current route | What they do |
|---|---|---|
| Team Lead | `/team-admin` | Manages cohorts, members, settings, human assignments, team analytics |
| Entrepreneur | `/entrepreneur` | Creates submissions, adds pitch versions, starts AI evaluations, views reports |
| Evaluator | `/evaluator` | Completes assigned human reviews with rubric scores and structured feedback |

Team Lead workflow:

| Action | Main data touched |
|---|---|
| Invite members | `team_invitations`, then `cohort_members` on acceptance |
| Configure team settings | `cohort_evaluation_settings`, `rubric_groups`, `custom_judges` |
| Assign human evaluator | `assignments` with `assignment_type = 'human'` |
| View analytics | Reads reports, reviewer outputs, decks, members |

Entrepreneur workflow:

| Action | Main data touched |
|---|---|
| Create submission | `teams`, `decks` |
| Upload PDF | Supabase Storage + `decks` |
| Upload video | Supabase Storage + `decks` + `video_assets` |
| Run AI evaluation | `evaluation_jobs`, `evaluation_evidence`, `evaluation_reports`, `reviewer_evaluations` |
| Add new version | New `decks` row under the same startup `teams` row |

Evaluator workflow:

| Action | Main data touched |
|---|---|
| Open queue | Reads `assignments` scoped to evaluator user ID |
| Save draft | `human_evaluation_drafts` |
| Submit final review | `evaluations`, `assignments.status`, sometimes `decks.status` |

## 5. Diagram 4: Data Model & Access Control

```mermaid
flowchart TD
  Profile[profiles<br/>role, roles, active_role] --> AuthCheck[requireRole]
  AuthCheck --> Role{User Role}

  Role -->|Team Lead| CohortAccess[Can access managed cohorts only]
  Role -->|Entrepreneur| OwnerAccess[Can access own submissions only]
  Role -->|Evaluator| AssignmentAccess[Can access assigned reviews only]

  CohortAccess --> Cohorts[cohorts<br/>Product Teams]
  Cohorts --> Members[cohort_members<br/>Entrepreneurs + Evaluators]
  Cohorts --> Settings[cohort_evaluation_settings<br/>Rubrics + Prompts]
  Cohorts --> Decks[decks<br/>Pitch Versions]

  OwnerAccess --> Startup[teams<br/>Startup Submission]
  Startup --> Decks

  AssignmentAccess --> Assignments[assignments<br/>Human Review Work]
  Assignments --> Evaluations[evaluations<br/>Human Review Results]

  Decks --> Jobs[evaluation_jobs]
  Jobs --> Evidence[evaluation_evidence]
  Jobs --> Reports[evaluation_reports]
  Reports --> ReviewerResults[reviewer_evaluations]

  Decks --> VideoAssets[video_assets]
  VideoAssets --> VideoAnalysis[video_analyses]
```

### Access Control Details

Current authorization is enforced in two layers:

| Layer | Mechanism |
|---|---|
| API layer | `requireRole()`, `assertCohortOwnership()`, `canAccessDeck()` |
| Database layer | Supabase RLS helper functions and policies |

Access rules:

| Actor | Access boundary |
|---|---|
| Team Lead | Cohorts they manage through `cohorts.admin_user_id`, `cohorts.created_by`, or `cohort_admins` |
| Entrepreneur | Own submissions where `decks.submitted_by_user_id` matches their user ID |
| Evaluator | Human assignments where `assignments.evaluator_user_id` matches their user ID |

Core data model:

| Table | Meaning |
|---|---|
| `profiles` | User role metadata |
| `cohorts` | Product team/workspace |
| `cohort_admins` | Team Lead membership |
| `cohort_members` | Entrepreneur/evaluator membership |
| `teams` | Startup submission entity |
| `decks` | Pitch versions |
| `video_assets` | Video source metadata |
| `video_analyses` | Gemini/video transcript analysis output |
| `assignments` | Human review assignments |
| `evaluations` | Human review results |
| `evaluation_jobs` | AI evaluation jobs |
| `evaluation_evidence` | Structured pitch evidence |
| `evaluation_reports` | AI aggregate reports |
| `reviewer_evaluations` | Individual AI reviewer results |

## 6. Diagram 5: Why This Architecture

```mermaid
flowchart TD
  Goal[Goal: Reliable Pitch Evaluation Platform] --> Separation[Separate Role Workspaces]
  Goal --> EvidenceFirst[Evidence-First AI Evaluation]
  Goal --> Hybrid[Supports AI + Human Review]
  Goal --> Iteration[Supports Pitch Versions]
  Goal --> Isolation[Team/Cohort Data Isolation]

  Separation --> UX[Clear workflows for<br/>Team Lead, Entrepreneur, Evaluator]
  EvidenceFirst --> LowerRisk[Models score extracted evidence<br/>not raw untrusted files directly]
  Hybrid --> Trust[Fast AI feedback + human credibility]
  Iteration --> Progress[Founders can improve and compare versions]
  Isolation --> Security[Each role sees only allowed data]

  UX --> DemoReady[Demo-ready system]
  LowerRisk --> DemoReady
  Trust --> DemoReady
  Progress --> DemoReady
  Security --> DemoReady
```

### Architecture Rationale

| Design choice | Why it matters |
|---|---|
| Role-specific workspaces | Keeps Team Lead, Entrepreneur, and Evaluator workflows simple and separate |
| Cohort-scoped data | Supports program/team isolation without giving Team Leads global access |
| Evidence-first AI | Reduces risk from noisy files and prompt injection by converting pitches into structured evidence |
| Separate AI and human review storage | Allows fast AI reports and rubric-backed human reviews to coexist |
| Versioned pitch submissions | Entrepreneurs can improve decks and compare versions over time |
| Snapshot evaluation jobs | Rubric, prompt, model, and selected reviewers are preserved at evaluation time |

## 7. Video Processing Deep Dive

The current video system is not just "Gemini reads video." It has a speech channel and a visual channel.

```mermaid
flowchart TD
  Video[Video Pitch] --> Source{Source}

  Source -->|Upload| Browser[Browser File]
  Browser --> Extract[ffmpeg.wasm extracts MP3 audio]
  Browser --> StoreVideo[Store video in Supabase Storage]
  Extract --> StoreAudio[Store extracted MP3 in Supabase Storage]

  Source -->|YouTube URL| YT[Fetch captions using youtube-transcript]
  Source -->|Loom URL| Loom[Fetch Loom VTT transcript + CDN URL]
  Source -->|Direct URL| Direct[Use URL as video source]

  StoreAudio --> Whisper[Whisper STT<br/>Groq default / OpenAI fallback]
  YT --> Transcript[Transcript]
  Loom --> Transcript
  Whisper --> Transcript

  StoreVideo --> Gemini[Gemini video analysis]
  Direct --> Gemini
  Transcript --> Gemini

  Gemini --> Analysis[Normalized video analysis]
  Analysis --> Persist[video_analyses + decks.extracted_text]
  Persist --> Evidence[DeckEvidence used by AI reviewers]
```

Video path details:

| Source | Speech handling | Visual/video handling |
|---|---|---|
| Uploaded video | Browser extracts MP3 using `ffmpeg.wasm`; server can transcribe MP3 with Whisper | Gemini analyzes video |
| YouTube URL | Attempts YouTube captions | Gemini can use YouTube URL directly |
| Loom URL | Attempts Loom VTT transcript and fetches CDN URL | Gemini analyzes Loom CDN video |
| Direct URL | No special transcript unless audio path exists | Gemini analyzes uploaded/fetched video |

Whisper behavior:

| Case | Behavior |
|---|---|
| `WHISPER_PROVIDER` unset | Uses Groq Whisper first |
| `WHISPER_PROVIDER=groq` | Uses Groq Whisper first |
| `WHISPER_PROVIDER=openai` | Uses OpenAI Whisper first |
| Primary Whisper provider fails | Falls back to the other provider |

Gemini behavior:

| Transcript available? | Gemini behavior |
|---|---|
| Yes | Runs visual-only analysis, then synthesis using transcript + visual evidence |
| No | Runs combined video/audio analysis directly |

Persisted video output:

| Field/table | Meaning |
|---|---|
| `video_assets` | Source URL, storage path, audio path, provider metadata |
| `video_analyses.normalized_output` | Structured video pitch evidence |
| `video_analyses.transcript_text` | Captions/Loom/Whisper transcript when available |
| `video_analyses.transcript_provider` | `youtube-captions`, `loom-native`, `groq-whisper`, `openai-whisper`, or `none` |
| `video_analyses.model_used` | Gemini video model |
| `decks.extracted_text` | Evidence text synchronized for downstream use |

## 8. Human Evaluation Deep Dive

Human review is separate from the AI reviewer panel.

```mermaid
flowchart TD
  TeamLead[Team Lead] --> Assign[Assign evaluator to deck]
  Assign --> Assignment[assignments row<br/>human + pending]
  Assignment --> Queue[Evaluator queue]
  Queue --> Review[Evaluator review form]
  Review --> Draft{Save or Submit}
  Draft -->|Save| DraftTable[human_evaluation_drafts]
  Draft -->|Submit| Validate[Validate rubric scores + feedback]
  Validate --> Score[Weighted score]
  Score --> EvalRow[evaluations row<br/>evaluation_source=human]
  EvalRow --> Complete[Assignment completed]
  Complete --> Report[Visible in report workspace]
```

Manual review details:

| Feature | Current implementation |
|---|---|
| Assignment source | Team Lead creates `assignments` row |
| Evaluator visibility | Evaluator sees only own `evaluator_user_id` assignments |
| Draft support | `human_evaluation_drafts` |
| Final result | `evaluations` with `evaluation_source = 'human'` |
| Score calculation | Weighted rubric scores using current effective metrics |
| Feedback fields | Strengths, weaknesses, recommendations |
| Decision | Pass/fail plus `recommend_vote` |

## 9. API Reference For Current System

Team Lead APIs:

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/cohorts` | List managed teams |
| POST | `/api/cohorts` | Create team |
| GET/PUT | `/api/cohorts/[id]/settings` | Read/update team settings |
| GET/POST | `/api/cohorts/[id]/members` | Read/add team members |
| POST | `/api/cohorts/[id]/invitations` | Invite entrepreneurs/evaluators |
| GET/POST | `/api/cohorts/[id]/rubric-groups` | Manage rubrics |
| POST | `/api/cohorts/[id]/rubric-groups/[gid]/activate` | Activate rubric |
| GET/POST/PATCH | `/api/cohorts/[id]/ai-evaluators` | Manage custom AI evaluators |
| GET/POST | `/api/admin/human-assignments` | Current Team Lead human assignment workflow |
| GET | `/api/admin/evaluators` | Current Team Lead evaluator list |

Entrepreneur APIs:

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/api/entrepreneur/submissions` | List/create PDF submissions |
| POST | `/api/entrepreneur/submissions/video` | Create video submissions |
| GET | `/api/entrepreneur/submissions/[id]` | Load submission, versions, reports |
| GET/POST | `/api/entrepreneur/submissions/[id]/versions` | List/add PDF versions |
| GET | `/api/entrepreneur/team-contexts` | Load available teams |
| GET | `/api/entrepreneur/reviewers` | Load AI reviewer personas |
| POST | `/api/entrepreneur/versions/[versionId]/evaluate` | Start current AI evaluation |
| GET | `/api/entrepreneur/evaluation-jobs/[jobId]` | Poll AI progress |
| POST | `/api/entrepreneur/evaluation-jobs/[jobId]/retry` | Retry failed AI job |

Evaluator APIs:

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/evaluator/assignments` | Assignment queue |
| GET | `/api/evaluator/assignments/[id]` | Assignment detail, rubric, draft |
| POST | `/api/evaluator/assignments/[id]` | Save draft or submit final review |

## 10. Environment Variables

| Variable | Current role |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase client/server connection |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase client/server auth |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side privileged operations and background jobs; required to sign deck links once the deck buckets are private (migration 55) |
| `CRON_SECRET` | Vercel Cron bearer token for the daily deck clean-up (`/api/admin/deck-retention`); without it the cron call is refused |
| `GEMINI_API_KEY` | PDF evidence and video analysis |
| `EVALUATION_AGENT_VISION_MODEL` | Optional PDF evidence model override |
| `GEMINI_VIDEO_MODEL` | Optional video model override |
| `DEEPSEEK_API_KEY` | Writes judge comments and recommendations for default Pitch Deck scoring (Jev question panel); AI reviewer panel; DeepSeek reader and recommendation writer in the fact-sheet judge lab |
| `ANTHROPIC_API_KEY` | Claude reader in the fact-sheet judge lab (`/admin/quality-lab/fact-judges`) |
| `JEV_API_KEY` | Required for default Pitch Deck scoring: TypeSafe's Jev answers the judges' questions (Jev question panel, `scoring-config.ts`); also settles disputed facts in the fact-sheet judge lab |
| `TAVILY_API_KEY` | Optional research mode |
| `WHISPER_PROVIDER` | Optional uploaded-video STT provider selection |
| `GROQ_API_KEY` | Groq Whisper |
| `OPENAI_API_KEY` | OpenAI Whisper fallback or configured primary |

## 11. Current Implementation Boundaries

Included:

| Included area | Reason |
|---|---|
| Team Lead, Entrepreneur, Evaluator role flows | Current requested system |
| PDF submission and AI evaluation | Current entrepreneur path |
| Video submission and analysis | Current entrepreneur path |
| YouTube/Loom/Whisper transcript branches | Current video pipeline |
| Human evaluator assignments and reviews | Current evaluator path |
| Cohort-scoped access control | Current Team Lead security model |

Excluded:

| Excluded area | Reason |
|---|---|
| Super Admin pages | Outside requested current system |
| Legacy provider-switching evaluation generator | Not the current `/api/entrepreneur/versions/:id/evaluate` path |
| Comparison groups | Separate workflow outside this current role documentation |
| OCR test/comparison routes | Diagnostic/testing area, not main current demo system |

## 12. Presentation Notes

Use the five diagrams in sections 2-6 as slide visuals. Use the deeper sections after them as speaker notes or appendix material.

Recommended slide sequence:

| Slide | Content |
|---|---|
| 1 | Current System Summary |
| 2 | Technical Foundation diagram |
| 3 | AI Evaluation Pipeline diagram |
| 4 | Role-Based Workflow diagram |
| 5 | Data Model & Access Control diagram |
| 6 | Why This Architecture diagram |
| Appendix | Video processing, human review, API reference, environment variables |

