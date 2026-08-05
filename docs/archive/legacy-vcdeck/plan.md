VC Pitch Deck Evaluator - Simplified Prototype Plan
Executive Summary
A web application that simulates venture capital pitch deck evaluations using 30 synthetic VC judges powered by LLMs (OpenAI and DeepSeek, with potential for Grok or Claude later). Designed for research purposes to study pitch deck effectiveness using Difference-in-Differences methodology.
Timeline: 6 weeks (Prototype)
Team Size: 1-2 Full-time Developers
Budget Estimate: $200-500 (LLM API costs for testing)

1. Problem Statement
Research Context
Researchers need a consistent, reproducible system to evaluate startup pitch decks that mimics real VC behavior. The system must:

Simulate 30 different VC judges with unique personalities, biases, and evaluation styles
Prevent evaluation bias by ensuring no judge evaluates both "before" and "after" versions of the same team's deck
Generate quantitative scores and qualitative feedback for research analysis
Support Difference-in-Differences (DiD) statistical analysis

Core Challenge
Create an evaluation engine that combines:

Deterministic scoring algorithms (based on judge traits/parameters)
LLM-generated qualitative feedback (natural language pros/cons/recommendations)
Statistical rigor (inter-rater reliability, normalization, workload balancing)


2. User Roles
Founders (Primary Users)

Upload pitch deck PDFs
Tag decks as "before" or "after" revision
View aggregate evaluation results
Export feedback for analysis

Admin/Researchers

Manage 30 simulated judge profiles
Configure evaluation rubrics
Monitor assignment conflicts
Export data for statistical analysis
Run quality control checks

Simulated Judge Engine (System)

Auto-assign judges to decks
Generate evaluations using LLM APIs
Apply behavioral parameters to scores
Produce pass/fail decisions


3. Website Structure (Simplified: 8 Pages)
Public/Founder Pages
3.1 Landing/Home Page (/)
Purpose: Entry point and navigation hub
Components:

Hero section with platform description
"Upload New Deck" CTA button
Recent submissions list (if logged in)

Actions:

Navigate to Upload page
View submission history
Access admin console (if admin role)


3.2 Upload Page (/upload)
Purpose: Submit new pitch deck for evaluation
Form Fields:

Drag-and-drop PDF upload (max 50MB)
Team name (text input)
Deck version (radio buttons: "Before" / "After")
Industry sector tags (multi-select: Fintech, AI, Healthcare, B2B SaaS, Consumer, etc.)

Validation:

PDF file type only
File size < 50MB
Team name required
Version selection required

Actions:

Upload to Supabase storage
Create team record (if new)
Create deck record
Redirect to Judge Selection page


3.3 Judge Selection Page (/decks/[id]/assign)
Purpose: Assign simulated judges to evaluate the deck
Layout:

Header: Deck details (team, version, upload date)
Auto-Assign (Primary)

Button: "Auto-Assign 5 Judges"
Displays conflict checks


Manual Selection (Optional)

List of 30 judges with checkboxes
Show traits, workload, conflict warnings



Validation Rules:

Exactly 5 judges selected
No judge on both versions of same team
Warn if workload exceeds 60 for any judge

Actions:

Confirm assignment
Create assignment records
Redirect to Summary page


3.4 Submission Summary Page (/decks/[id]/summary)
Purpose: Review assignments before evaluation
Display Sections:

Deck info (team, version, date)
Assigned judges list
Status: "Ready to Evaluate"

Actions:

"Generate Evaluations" Button

Triggers LLM calls (async)


Redirect to Results after completion


3.5 Results Dashboard (/decks/[id]/results)
Purpose: Display evaluation results
Sections:

Overview: Pass rate, average score
Scores by criterion: Simple table or bars
Qualitative feedback: Pros/Cons/Recommendations per judge
Basic stats (inter-rater reliability)

Actions:

Export to CSV


3.6 All Submissions Page (/submissions)
Purpose: Browse submitted decks
Table:

Team, Version, Date, Status, Avg Score, Actions

Filters:

Search by team
Filter by version/status

Actions:

View Results
Delete


Admin Pages
3.7 Admin Console (/admin)
Purpose: Admin hub
Components:

Links to Judges, Rubric, Assignments, Quality
Basic stats (total decks, evaluations)


3.8 Admin: Judge Pool (/admin/judges)
Purpose: Manage judges
Layout:

List of 30 judges with traits, workload

Actions:

View profile


4. Database Schema (Using Supabase PostgreSQL)
Table 1: users
sqlCREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('founder', 'admin', 'researcher')),
  name VARCHAR(255),
  created_at TIMESTAMP DEFAULT NOW()
);
Table 2: teams
sqlCREATE TABLE teams (
  team_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name VARCHAR(255) NOT NULL,
  industry_sector VARCHAR(100),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW()
);
Table 3: decks
sqlCREATE TABLE decks (
  deck_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(team_id) ON DELETE CASCADE,
  version VARCHAR(10) NOT NULL CHECK (version IN ('before', 'after')),
  file_url TEXT NOT NULL,
  sector_tags TEXT[] DEFAULT '{}',
  upload_timestamp TIMESTAMP DEFAULT NOW(),
  status VARCHAR(20) DEFAULT 'uploaded' 
    CHECK (status IN ('uploaded', 'assigned', 'evaluating', 'completed', 'failed')),
  extracted_text TEXT
);
Table 4: judges
sqlCREATE TABLE judges (
  judge_id VARCHAR(10) PRIMARY KEY,
  name VARCHAR(100),
  expertise_areas TEXT[],
  traits JSONB NOT NULL,
  params JSONB NOT NULL,
  current_workload INTEGER DEFAULT 0
);
Table 5: assignments
sqlCREATE TABLE assignments (
  assignment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID REFERENCES decks(deck_id) ON DELETE CASCADE,
  judge_id VARCHAR(10) REFERENCES judges(judge_id),
  assigned_timestamp TIMESTAMP DEFAULT NOW(),
  status VARCHAR(20) DEFAULT 'pending',
  UNIQUE(deck_id, judge_id)
);
Table 6: evaluations
sqlCREATE TABLE evaluations (
  evaluation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID REFERENCES assignments(assignment_id) ON DELETE CASCADE,
  score_novelty DECIMAL(3,2),
  score_usefulness DECIMAL(3,2),
  score_team DECIMAL(3,2),
  score_market DECIMAL(3,2),
  score_traction DECIMAL(3,2),
  score_financials DECIMAL(3,2),
  score_story_design DECIMAL(3,2),
  overall_score DECIMAL(3,2),
  feedback_pros TEXT,
  feedback_cons TEXT,
  feedback_recommendations TEXT,
  pass_fail BOOLEAN NOT NULL,
  llm_provider VARCHAR(20),
  created_timestamp TIMESTAMP DEFAULT NOW()
);
Table 7: rubrics
sqlCREATE TABLE rubrics (
  rubric_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  criteria JSONB NOT NULL,
  is_active BOOLEAN DEFAULT false
);

5. Database Relationships
users (1) ─→ teams
users (1) ─→ decks
teams (1) ─→ decks
decks (1) ─→ assignments
judges (1) ─→ assignments
assignments (1) ─→ evaluations
Key Constraints:

No judge on both versions
Unique assignments


6. Core Algorithms (Simplified)
6.1 Auto-Assignment
pythondef auto_assign_judges(deck_id: str, num_judges: int = 5):
    deck = supabase.table('decks').select('*').eq('deck_id', deck_id).execute()
    # Get blacklisted judges from other version
    # Filter and sort by workload
    # Assign top 5, update workload
6.2 Scoring
pythondef generate_score(judge, deck, criterion):
    # Base from LLM
    # Apply traits: strictness, expertise match, etc.
    # Clip to 1-7
6.3 LLM Evaluation
pythonasync def generate_evaluation(assignment_id: str):
    # Load data from Supabase
    # Extract PDF text using pdf-parse
    # Build prompt
    # Call OpenAI or DeepSeek (fallback)
    # Save to Supabase
6.4 Prompt Template
Simplified version of original, using JSON format.
6.5 LLM Calls
Use OpenAI and DeepSeek APIs only.
pythonasync def call_llm(prompt: str):
    try:
        # OpenAI first
    except:
        # DeepSeek fallback

7. API Endpoints (Using Supabase Edge Functions or Next.js API)
Simplified to core:

POST /api/decks (upload)
GET /api/decks (list)
POST /api/assignments/auto
POST /api/evaluations/generate
GET /api/decks/{id}/results


8. Technology Stack (Simplified for Prototype)
Frontend

Next.js 14 (TypeScript)
Tailwind CSS
Supabase Client for auth, DB, storage

Backend

Next.js API Routes
Supabase Edge Functions (for async tasks)

Database & Storage

Supabase PostgreSQL
Supabase Storage for PDFs

Authentication

Supabase Auth (email/magic link)

LLM APIs

OpenAI (primary)
DeepSeek (fallback)

PDF Processing

pdf-parse (client-side or edge)

Infrastructure

Vercel for hosting


9. Implementation Timeline (Simplified)
Week 1-2: Setup

Next.js + Supabase setup
Auth and basic pages
DB schema + seed judges

Week 3-4: Core

Upload + assign
LLM integration (OpenAI/DeepSeek)
Evaluation generation

Week 5: Results

Dashboard + export
Admin views

Week 6: Test

Basic testing
Deploy


10. Cost Estimates
Infrastructure (Monthly)

Supabase (Hobby): Free (up to limits)

LLM

Testing: $200-500 (OpenAI/DeepSeek for 250 evals)