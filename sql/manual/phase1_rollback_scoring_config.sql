-- Phase 1 rollback script (manual)
-- Purpose: restore ALL team settings and defaults from latest backup snapshot.

BEGIN;

DO $$
DECLARE
  backup_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO backup_count
  FROM user_settings_backup_phase1_20260308;

  IF backup_count = 0 THEN
    RAISE EXCEPTION 'No matching backup rows found in user_settings_backup_phase1_20260308.';
  END IF;
END $$;

WITH latest_backup AS (
  SELECT DISTINCT ON (b.team_id)
    b.team_id,
    b.evaluation_metrics,
    b.evaluation_prompt_template,
    b.visual_analysis_prompt_template,
    b.backed_up_at
  FROM user_settings_backup_phase1_20260308 b
  ORDER BY b.team_id, b.backed_up_at DESC
)
UPDATE user_settings u
SET
  evaluation_metrics = lb.evaluation_metrics,
  evaluation_prompt_template = lb.evaluation_prompt_template,
  visual_analysis_prompt_template = lb.visual_analysis_prompt_template,
  updated_at = NOW()
FROM latest_backup lb
WHERE u.team_id = lb.team_id;

DO $$
DECLARE
  metrics_default TEXT;
  prompt_default TEXT;
BEGIN
  SELECT
    b.evaluation_metrics_default,
    b.evaluation_prompt_template_default
  INTO metrics_default, prompt_default
  FROM user_settings_defaults_backup_phase1_20260308 b
  ORDER BY b.backed_up_at DESC
  LIMIT 1;

  IF metrics_default IS NULL OR prompt_default IS NULL THEN
    RAISE EXCEPTION 'No default backup found in user_settings_defaults_backup_phase1_20260308.';
  END IF;

  EXECUTE format('ALTER TABLE user_settings ALTER COLUMN evaluation_metrics SET DEFAULT %s', metrics_default);
  EXECUTE format('ALTER TABLE user_settings ALTER COLUMN evaluation_prompt_template SET DEFAULT %s', prompt_default);
END $$;

COMMIT;

-- Verification query
SELECT
  COUNT(*) AS teams_restored,
  MIN(updated_at) AS min_updated_at,
  MAX(updated_at) AS max_updated_at
FROM user_settings;
