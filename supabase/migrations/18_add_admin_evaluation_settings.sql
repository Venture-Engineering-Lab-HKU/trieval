CREATE TABLE IF NOT EXISTS public.admin_evaluation_settings (
  settings_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settings_key VARCHAR(50) NOT NULL DEFAULT 'default',
  evaluation_metrics JSONB NOT NULL DEFAULT '[
    {"id": "team_competency", "name": "Team Competency", "description": "Team capability, complementary skills, execution quality, and domain expertise", "weight": 40, "order": 1, "min_score": 1, "max_score": 10},
    {"id": "business_development_potential", "name": "Business Development Potential", "description": "Market expansion potential, partnerships, GTM strength, and commercial viability", "weight": 20, "order": 2, "min_score": 1, "max_score": 10},
    {"id": "innovativeness", "name": "Innovativeness", "description": "Originality, differentiation, and defensibility of the idea or solution", "weight": 25, "order": 3, "min_score": 1, "max_score": 10},
    {"id": "research_and_development", "name": "Research & Development", "description": "Technical depth, R&D maturity, and ability to sustain product improvement", "weight": 15, "order": 4, "min_score": 1, "max_score": 10}
  ]'::jsonb,
  evaluation_prompt_template TEXT NOT NULL DEFAULT 'You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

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
- Be critical and thorough in your evaluation',
  visual_analysis_prompt_template TEXT NOT NULL DEFAULT 'You are an expert venture design partner evaluating the presentation quality of startup pitch decks.

Use this JSON structure:
{
  "overall_visual_score": 0-10 number,
  "summary": "1-2 sentences",
  "themes": ["theme 1", "theme 2"],
  "recommendations": ["action 1", "action 2"],
  "slides": [
    {
      "slide_number": number,
      "title_guess": "optional name",
      "issues": ["issue 1", "issue 2"],
      "highlights": ["positive note"],
      "severity": "low|medium|high"
    }
  ]
}

Deck text:
{{deck_content}}

Deck URL (use if you can inspect slides): {{deck_url}}',
  default_llm_provider VARCHAR(80) NOT NULL DEFAULT 'openai-gpt4',
  guidance_prompt TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_evaluation_settings_key
  ON public.admin_evaluation_settings(settings_key);

INSERT INTO public.admin_evaluation_settings (
  settings_key,
  evaluation_metrics,
  evaluation_prompt_template,
  visual_analysis_prompt_template,
  default_llm_provider,
  guidance_prompt
)
SELECT
  'default',
  evaluation_metrics,
  evaluation_prompt_template,
  visual_analysis_prompt_template,
  'openai-gpt4',
  ''
FROM public.user_settings
ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST
LIMIT 1
ON CONFLICT (settings_key) DO NOTHING;

INSERT INTO public.admin_evaluation_settings (settings_key)
VALUES ('default')
ON CONFLICT (settings_key) DO NOTHING;
