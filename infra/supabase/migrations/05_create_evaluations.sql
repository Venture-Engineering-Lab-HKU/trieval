-- Create evaluations table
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