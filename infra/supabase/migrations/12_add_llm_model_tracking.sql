-- Add LLM model tracking to evaluations table
-- This allows us to track which AI model was used for each evaluation

ALTER TABLE evaluations
  ADD COLUMN IF NOT EXISTS llm_model VARCHAR(100);

-- Add comment for documentation
COMMENT ON COLUMN evaluations.llm_model IS 'LLM model used for this evaluation (e.g., "openai-gpt4", "deepseek", "groq-mixtral")';

-- Create index for filtering by model
CREATE INDEX IF NOT EXISTS idx_evaluations_llm_model ON evaluations(llm_model);
