-- Ensure each assignment can only have one evaluation
-- Clean up duplicate evaluations before enforcing uniqueness.
-- Keeps the most recent evaluation per assignment (by created_at, then evaluation_id) and deletes the rest.
WITH ranked AS (
  SELECT
    evaluation_id,
    ROW_NUMBER() OVER (
      PARTITION BY assignment_id
      ORDER BY created_at DESC NULLS LAST, evaluation_id DESC
    ) AS rn
  FROM evaluations
)
DELETE FROM evaluations
WHERE evaluation_id IN (
  SELECT evaluation_id FROM ranked WHERE rn > 1
);

ALTER TABLE evaluations
  ADD CONSTRAINT unique_evaluation_per_assignment UNIQUE (assignment_id);

-- Helpful index for conflict handling (optional but keeps planner happy)
CREATE UNIQUE INDEX IF NOT EXISTS idx_evaluations_assignment_id
  ON evaluations(assignment_id);
