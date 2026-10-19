-- Create user_settings table for dynamic evaluation configuration
CREATE TABLE user_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(team_id) ON DELETE CASCADE,

  -- Evaluation Metrics Configuration (JSON array)
  evaluation_metrics JSONB NOT NULL DEFAULT '[
    {"id": "novelty", "name": "Novelty", "description": "Innovation, uniqueness, and competitive differentiation", "weight": 15, "order": 1},
    {"id": "usefulness", "name": "Usefulness", "description": "Practical value and problem-solving potential", "weight": 15, "order": 2},
    {"id": "team", "name": "Team", "description": "Team experience, skills, and track record", "weight": 20, "order": 3},
    {"id": "market", "name": "Market", "description": "Market size, timing, and growth potential", "weight": 15, "order": 4},
    {"id": "traction", "name": "Traction", "description": "Current progress, customer validation, and metrics", "weight": 15, "order": 5},
    {"id": "financials", "name": "Financials", "description": "Business model, revenue, and financial viability", "weight": 10, "order": 6},
    {"id": "story_design", "name": "Story/Design", "description": "Presentation quality and narrative flow", "weight": 10, "order": 7}
  ]'::jsonb,

  -- Custom Evaluation Prompt Template
  evaluation_prompt_template TEXT NOT NULL DEFAULT 'You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

Your expertise: {{judge_expertise}}
Your personality: {{judge_personality}}
Your investment focus: {{judge_investment_strategy}}

Evaluate the following pitch deck on these criteria (use a 1-7 scale for each):

{{criteria_list}}

Pitch Deck Content:
{{deck_content}}

Based on your analysis, provide a structured evaluation in the following JSON format:
{{example_scores_json}}

Important:
- Each score must be between 1-7
- Use the EXACT criterion IDs shown in the example above (not the criterion names)
- Provide specific, actionable feedback in pros, cons, and recommendations
- Base your decision on whether you would invite this team for further discussions
- Be critical and thorough in your evaluation',

  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Unique constraint: one settings row per team
CREATE UNIQUE INDEX idx_user_settings_team ON user_settings(team_id);

-- Create default settings for existing teams
INSERT INTO user_settings (team_id)
SELECT team_id FROM teams
ON CONFLICT (team_id) DO NOTHING;

-- Add trigger to auto-create settings for new teams
CREATE OR REPLACE FUNCTION public.create_default_user_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_settings (team_id)
  VALUES (NEW.team_id)
  ON CONFLICT (team_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trigger_create_user_settings
AFTER INSERT ON teams
FOR EACH ROW
EXECUTE FUNCTION public.create_default_user_settings();
