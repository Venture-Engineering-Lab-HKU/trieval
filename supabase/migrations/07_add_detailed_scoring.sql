-- Add detailed scoring criteria to evaluations table
ALTER TABLE evaluations ADD COLUMN score_novelty DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN score_usefulness DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN score_team DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN score_market DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN score_traction DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN score_financials DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN score_story_design DECIMAL(3,2);
ALTER TABLE evaluations ADD COLUMN duration_sec INTEGER;

-- Create rubrics table
CREATE TABLE rubrics (
  rubric_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  criteria JSONB NOT NULL,
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Insert default rubric
INSERT INTO rubrics (name, criteria, is_active) VALUES (
  'Default VC Evaluation Rubric',
  '{
    "novelty": {"weight": 0.15, "description": "Innovation and uniqueness of the solution"},
    "usefulness": {"weight": 0.15, "description": "Practical value and problem-solving potential"},
    "team": {"weight": 0.20, "description": "Team experience, skills, and track record"},
    "market": {"weight": 0.15, "description": "Market size, timing, and opportunity"},
    "traction": {"weight": 0.15, "description": "Current progress, growth, and validation"},
    "financials": {"weight": 0.10, "description": "Business model, revenue, and projections"},
    "story_design": {"weight": 0.10, "description": "Presentation quality and storytelling"}
  }',
  true
);