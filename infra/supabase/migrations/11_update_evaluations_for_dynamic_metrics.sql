-- Update evaluations table to support dynamic metrics
-- Keep old columns for backward compatibility, add new JSON columns

ALTER TABLE evaluations
  -- Add dynamic criterion scores (JSON object)
  ADD COLUMN criterion_scores JSONB DEFAULT '{}'::jsonb,

  -- Add snapshot of metrics configuration used at evaluation time
  ADD COLUMN metrics_config JSONB,

  -- Add snapshot of prompt template used
  ADD COLUMN prompt_used TEXT,

  -- Add LLM model used for this evaluation
  ADD COLUMN llm_model VARCHAR(100);

-- Create index on criterion_scores for faster queries
CREATE INDEX idx_evaluations_criterion_scores ON evaluations USING GIN (criterion_scores);

-- Add comments for documentation
COMMENT ON COLUMN evaluations.criterion_scores IS 'Dynamic scores stored as JSON: {"novelty": 5, "team": 6, ...}';
COMMENT ON COLUMN evaluations.metrics_config IS 'Snapshot of evaluation_metrics from user_settings at time of evaluation';
COMMENT ON COLUMN evaluations.prompt_used IS 'Snapshot of rendered prompt template used for this evaluation';
