-- Create decks table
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