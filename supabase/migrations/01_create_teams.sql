-- Create teams table
CREATE TABLE teams (
  team_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);