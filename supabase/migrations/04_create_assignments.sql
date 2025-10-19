-- Create assignments table
CREATE TABLE assignments (
  assignment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID REFERENCES decks(deck_id) ON DELETE CASCADE,
  judge_id VARCHAR(10) REFERENCES judges(judge_id),
  status VARCHAR(20) DEFAULT 'pending'
    CHECK (status IN ('pending', 'evaluating', 'completed', 'failed')),
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(deck_id, judge_id)
);