-- Phase 1 apply script (manual)
-- Purpose: apply new 4-criterion, 1-10 rubric to ALL teams for FUTURE evaluations.
-- Safety: this script does NOT modify historical rows in decks/evaluations/assignments.

BEGIN;

-- Optional: if you need a subset rollout, uncomment this temp table + WHERE usage below.
-- CREATE TEMP TABLE tmp_target_teams (
--   team_id UUID PRIMARY KEY
-- ) ON COMMIT DROP;
-- INSERT INTO tmp_target_teams(team_id) VALUES ('<TEAM_ID>'::uuid);

-- 1) Backup current per-team settings for rollback
CREATE TABLE IF NOT EXISTS user_settings_backup_phase1_20260308 (
  backup_id BIGSERIAL PRIMARY KEY,
  backed_up_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  team_id UUID NOT NULL,
  evaluation_metrics JSONB NOT NULL,
  evaluation_prompt_template TEXT NOT NULL,
  visual_analysis_prompt_template TEXT
);

INSERT INTO user_settings_backup_phase1_20260308 (
  team_id,
  evaluation_metrics,
  evaluation_prompt_template,
  visual_analysis_prompt_template
)
SELECT
  u.team_id,
  u.evaluation_metrics,
  u.evaluation_prompt_template,
  u.visual_analysis_prompt_template
FROM user_settings u
;

-- 2) Backup existing table defaults so future-team behavior can be rolled back
CREATE TABLE IF NOT EXISTS user_settings_defaults_backup_phase1_20260308 (
  backup_id BIGSERIAL PRIMARY KEY,
  backed_up_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  evaluation_metrics_default TEXT,
  evaluation_prompt_template_default TEXT
);

INSERT INTO user_settings_defaults_backup_phase1_20260308 (
  evaluation_metrics_default,
  evaluation_prompt_template_default
)
SELECT
  (
    SELECT pg_get_expr(ad.adbin, ad.adrelid)
    FROM pg_attrdef ad
    JOIN pg_class c ON c.oid = ad.adrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ad.adnum
    WHERE n.nspname = 'public'
      AND c.relname = 'user_settings'
      AND a.attname = 'evaluation_metrics'
  ) AS evaluation_metrics_default,
  (
    SELECT pg_get_expr(ad.adbin, ad.adrelid)
    FROM pg_attrdef ad
    JOIN pg_class c ON c.oid = ad.adrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ad.adnum
    WHERE n.nspname = 'public'
      AND c.relname = 'user_settings'
      AND a.attname = 'evaluation_prompt_template'
  ) AS evaluation_prompt_template_default;

-- 3) Apply new rubric to ALL current teams (future evaluations only)
UPDATE user_settings u
SET
  evaluation_metrics = '[
    {"id":"team_competency","name":"Team Competency","description":"Team capability, complementary skills, execution quality, and domain expertise","weight":40,"order":1,"min_score":1,"max_score":10},
    {"id":"business_development_potential","name":"Business Development Potential","description":"Market expansion potential, partnerships, GTM strength, and commercial viability","weight":20,"order":2,"min_score":1,"max_score":10},
    {"id":"innovativeness","name":"Innovativeness","description":"Originality, differentiation, and defensibility of the idea or solution","weight":25,"order":3,"min_score":1,"max_score":10},
    {"id":"research_and_development","name":"Research & Development","description":"Technical depth, R&D maturity, and ability to sustain product improvement","weight":15,"order":4,"min_score":1,"max_score":10}
  ]'::jsonb,
  evaluation_prompt_template = CASE
    WHEN u.evaluation_prompt_template ILIKE '%1-7 scale%'
      OR u.evaluation_prompt_template ILIKE '%between 1-7%'
    THEN REPLACE(
      REPLACE(u.evaluation_prompt_template, '1-7 scale', '1-10 scale'),
      'between 1-7',
      'between 1-10'
    )
    ELSE u.evaluation_prompt_template
  END,
  updated_at = NOW()
;

-- 4) Update defaults for NEW teams created later
ALTER TABLE user_settings
  ALTER COLUMN evaluation_metrics SET DEFAULT '[
    {"id":"team_competency","name":"Team Competency","description":"Team capability, complementary skills, execution quality, and domain expertise","weight":40,"order":1,"min_score":1,"max_score":10},
    {"id":"business_development_potential","name":"Business Development Potential","description":"Market expansion potential, partnerships, GTM strength, and commercial viability","weight":20,"order":2,"min_score":1,"max_score":10},
    {"id":"innovativeness","name":"Innovativeness","description":"Originality, differentiation, and defensibility of the idea or solution","weight":25,"order":3,"min_score":1,"max_score":10},
    {"id":"research_and_development","name":"Research & Development","description":"Technical depth, R&D maturity, and ability to sustain product improvement","weight":15,"order":4,"min_score":1,"max_score":10}
  ]'::jsonb;

ALTER TABLE user_settings
  ALTER COLUMN evaluation_prompt_template SET DEFAULT 'You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

Your expertise: {{judge_expertise}}
Your personality: {{judge_personality}}
Your investment focus: {{judge_investment_strategy}}

Evaluate the following pitch deck on these criteria (use a 1-10 scale for each):

{{criteria_list}}

Pitch Deck Content:
{{deck_content}}

Based on your analysis, provide a structured evaluation in the following JSON format:
{{example_scores_json}}

Important:
- Each score must be between 1-10
- Use the EXACT criterion IDs shown in the example above (not the criterion names)
- Provide specific, actionable feedback in pros, cons, and recommendations
- Base your decision on whether you would invite this team for further discussions
- Be critical and thorough in your evaluation';

COMMIT;

-- 5) Verification queries
SELECT
  COUNT(*) AS teams_updated,
  MIN(updated_at) AS min_updated_at,
  MAX(updated_at) AS max_updated_at
FROM user_settings;

SELECT
  team_id,
  updated_at,
  evaluation_metrics
FROM user_settings
ORDER BY updated_at DESC
LIMIT 20;
