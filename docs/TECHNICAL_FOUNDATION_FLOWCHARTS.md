# Presentation Flowcharts

Five simple diagrams for the demo deck/PDF.

## 1. Technical Foundation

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

## 2. AI Evaluation Pipeline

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

## 3. Role-Based Workflow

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

## 4. Data Model & Access Control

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

## 5. Why This Architecture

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

