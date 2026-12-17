# Supabase Setup Guide

## 1. Database Setup

Run these SQL commands in your Supabase SQL Editor in order:

```sql
-- 1. Create teams table
CREATE TABLE teams (
  team_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- 2. Create decks table
CREATE TABLE decks (
  deck_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(team_id) ON DELETE CASCADE,
  version VARCHAR(10) NOT NULL CHECK (version IN ('before', 'after')),
  file_url TEXT NOT NULL,
  status VARCHAR(20) DEFAULT 'uploaded'
    CHECK (status IN ('uploaded', 'assigned', 'evaluating', 'completed', 'failed')),
  extracted_text TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- 3. Create judges table
CREATE TABLE judges (
  judge_id VARCHAR(10) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  traits JSONB NOT NULL,
  current_workload INTEGER DEFAULT 0
);

-- 4. Create assignments table
CREATE TABLE assignments (
  assignment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID REFERENCES decks(deck_id) ON DELETE CASCADE,
  judge_id VARCHAR(10) REFERENCES judges(judge_id),
  status VARCHAR(20) DEFAULT 'pending'
    CHECK (status IN ('pending', 'evaluating', 'completed', 'failed')),
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(deck_id, judge_id)
);

-- 5. Create evaluations table
CREATE TABLE evaluations (
  evaluation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID REFERENCES assignments(assignment_id) ON DELETE CASCADE,
  overall_score DECIMAL(3,2) NOT NULL,
  feedback_pros TEXT,
  feedback_cons TEXT,
  feedback_recommendations TEXT,
  pass_fail BOOLEAN NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
```

## 2. Seed Judge Data

```sql
-- Seed judges table with initial data
INSERT INTO judges (judge_id, name, traits, current_workload) VALUES
('J001', 'Sarah Chen', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Fintech", "B2B SaaS"], "experience_level": 5}', 0),
('J002', 'Michael Rodriguez', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "Healthcare"], "experience_level": 4}', 0),
('J003', 'Emily Watson', '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Consumer", "E-commerce"], "experience_level": 5}', 0),
('J004', 'David Park', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Crypto", "Gaming"], "experience_level": 3}', 0),
('J005', 'Lisa Thompson', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Enterprise", "B2B SaaS"], "experience_level": 4}', 0),
('J006', 'Alex Kumar', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "Machine Learning"], "experience_level": 5}', 0),
('J007', 'Rachel Green', '{"strictness": 4, "risk_tolerance": 2, "industry_focus": ["Healthcare", "Biotech"], "experience_level": 4}', 0),
('J008', 'James Wilson', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Consumer", "Mobile"], "experience_level": 3}', 0),
('J009', 'Maria Garcia', '{"strictness": 5, "risk_tolerance": 3, "industry_focus": ["Fintech", "Crypto"], "experience_level": 5}', 0),
('J010', 'Kevin Lee', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["B2B SaaS", "Enterprise"], "experience_level": 4}', 0),
('J011', 'Amanda Foster', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["E-commerce", "Retail"], "experience_level": 4}', 0),
('J012', 'Robert Chang', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Gaming", "Entertainment"], "experience_level": 3}', 0),
('J013', 'Jessica Brown', '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Healthcare", "Digital Health"], "experience_level": 5}', 0),
('J014', 'Daniel Smith', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "Robotics"], "experience_level": 4}', 0),
('J015', 'Sophie Martin', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Consumer", "Social"], "experience_level": 4}', 0),
('J016', 'Chris Taylor', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Crypto", "DeFi"], "experience_level": 3}', 0),
('J017', 'Nicole Davis', '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Fintech", "Payments"], "experience_level": 5}', 0),
('J018', 'Mark Johnson', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["B2B SaaS", "Productivity"], "experience_level": 4}', 0),
('J019', 'Laura White', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Healthcare", "Wellness"], "experience_level": 4}', 0),
('J020', 'Tom Anderson', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Gaming", "VR/AR"], "experience_level": 3}', 0),
('J021', 'Helen Clarke', '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Enterprise", "Security"], "experience_level": 5}', 0),
('J022', 'Ryan Murphy', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "Computer Vision"], "experience_level": 4}', 0),
('J023', 'Grace Liu', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Consumer", "Lifestyle"], "experience_level": 4}', 0),
('J024', 'Ben Mitchell', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Crypto", "Web3"], "experience_level": 3}', 0),
('J025', 'Anna Patel', '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Fintech", "InsurTech"], "experience_level": 5}', 0),
('J026', 'Jake Robinson', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["B2B SaaS", "Analytics"], "experience_level": 4}', 0),
('J027', 'Zoe Adams', '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Healthcare", "MedTech"], "experience_level": 4}', 0),
('J028', 'Matt Cooper', '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Gaming", "Esports"], "experience_level": 3}', 0),
('J029', 'Lily Turner', '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Enterprise", "Cybersecurity"], "experience_level": 5}', 0),
('J030', 'Oscar Hill', '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "NLP"], "experience_level": 4}', 0);
```

## 3. Storage Bucket Setup

**CRITICAL:** You need to create a storage bucket for PDF uploads.

### Step 1: Create Bucket
1. Go to your Supabase dashboard
2. Navigate to **Storage** in the left sidebar
3. Click **"Create a new bucket"**
4. Set bucket name to: `pitch-decks`
5. Leave the bucket **private** (do not tick Public)

### Step 2: Storage Policies
Apply the numbered migrations in `infra/supabase/migrations`. Migration 52 adds
the scoped Storage policies and migration 55 keeps `pitch-decks` private. The
app reads every deck through a short-lived signed link, so no public or
"Allow public download" policy is needed. Never disable RLS on Storage.

## 4. Test the Setup

After completing the setup:

1. Try uploading a PDF file
2. Check that it appears in **Storage** > **pitch-decks**
3. Open it from the app: the link is a signed URL that stops working after a few minutes

## 5. Troubleshooting

**Error: "new row violates row-level security policy"**
- Make sure the storage bucket exists
- Verify migrations 52 and 55 are applied
- Check bucket name is exactly `pitch-decks`

**Error: "Failed to upload file"**
- Ensure the bucket is public
- Check your Supabase project URL and anon key in `.env.local`

## 6. Environment Variables

Make sure your `.env.local` has:
```env
NEXT_PUBLIC_SUPABASE_URL=your_project_url_here
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here
OPENAI_API_KEY=your_openai_key_here
DEEPSEEK_API_KEY=your_deepseek_key_here
JEV_API_KEY=your_typesafe_jev_key_here
```