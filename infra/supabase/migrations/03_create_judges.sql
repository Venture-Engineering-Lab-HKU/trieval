-- Create judges table
CREATE TABLE judges (
  judge_id VARCHAR(10) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  traits JSONB NOT NULL,
  current_workload INTEGER DEFAULT 0
);