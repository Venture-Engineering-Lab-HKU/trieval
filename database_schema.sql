-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.assignments (
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid,
  judge_id character varying,
  status character varying DEFAULT 'pending'::character varying CHECK (status::text = ANY (ARRAY['pending'::character varying, 'evaluating'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  created_at timestamp without time zone DEFAULT now(),
  CONSTRAINT assignments_pkey PRIMARY KEY (assignment_id),
  CONSTRAINT assignments_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id),
  CONSTRAINT assignments_judge_id_fkey FOREIGN KEY (judge_id) REFERENCES public.judges(judge_id)
);
CREATE TABLE public.decks (
  deck_id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_id uuid,
  version character varying NOT NULL CHECK (version::text = ANY (ARRAY['before'::character varying, 'after'::character varying]::text[])),
  file_url text NOT NULL,
  status character varying DEFAULT 'uploaded'::character varying CHECK (status::text = ANY (ARRAY['uploaded'::character varying, 'assigned'::character varying, 'evaluating'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  extracted_text text,
  created_at timestamp without time zone DEFAULT now(),
  CONSTRAINT decks_pkey PRIMARY KEY (deck_id),
  CONSTRAINT decks_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id)
);
CREATE TABLE public.evaluations (
  evaluation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  assignment_id uuid,
  overall_score numeric NOT NULL,
  feedback_pros text,
  feedback_cons text,
  feedback_recommendations text,
  pass_fail boolean NOT NULL,
  created_at timestamp without time zone DEFAULT now(),
  score_novelty numeric,
  score_usefulness numeric,
  score_team numeric,
  score_market numeric,
  score_traction numeric,
  score_financials numeric,
  score_story_design numeric,
  duration_sec integer,
  criterion_scores jsonb DEFAULT '{}'::jsonb,
  metrics_config jsonb,
  prompt_used text,
  llm_model character varying,
  CONSTRAINT evaluations_pkey PRIMARY KEY (evaluation_id),
  CONSTRAINT unique_evaluation_per_assignment UNIQUE (assignment_id),
  CONSTRAINT evaluations_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.assignments(assignment_id)
);
CREATE TABLE public.judges (
  judge_id character varying NOT NULL,
  name character varying NOT NULL,
  traits jsonb NOT NULL,
  current_workload integer DEFAULT 0,
  gender character varying,
  age integer,
  years_in_vc integer,
  education text,
  corporate_exp boolean DEFAULT false,
  founder_exp boolean DEFAULT false,
  family_status text,
  personality text,
  title text,
  firm text,
  expertise text,
  investment_strategy text,
  strictness_sd numeric,
  variability_sd_multiplier numeric,
  novelty_usefulness_bias_sd numeric,
  design_sensitivity_persd numeric,
  jargon_penalty_persd numeric,
  fatigue_rate_per50decks numeric,
  speed_mean_min_per_deck numeric,
  speed_sd_min numeric,
  expertise_match_bonus_sd numeric,
  expertise_mismatch_penalty_sd numeric,
  CONSTRAINT judges_pkey PRIMARY KEY (judge_id)
);
CREATE TABLE public.rubrics (
  rubric_id uuid NOT NULL DEFAULT gen_random_uuid(),
  name character varying NOT NULL,
  criteria jsonb NOT NULL,
  is_active boolean DEFAULT false,
  created_at timestamp without time zone DEFAULT now(),
  CONSTRAINT rubrics_pkey PRIMARY KEY (rubric_id)
);
CREATE TABLE public.teams (
  team_id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_name character varying NOT NULL,
  created_at timestamp without time zone DEFAULT now(),
  CONSTRAINT teams_pkey PRIMARY KEY (team_id)
);
CREATE TABLE public.user_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_id uuid,
  evaluation_metrics jsonb NOT NULL DEFAULT '[{"id": "novelty", "name": "Novelty", "order": 1, "weight": 15, "description": "Innovation, uniqueness, and competitive differentiation"}, {"id": "usefulness", "name": "Usefulness", "order": 2, "weight": 15, "description": "Practical value and problem-solving potential"}, {"id": "team", "name": "Team", "order": 3, "weight": 20, "description": "Team experience, skills, and track record"}, {"id": "market", "name": "Market", "order": 4, "weight": 15, "description": "Market size, timing, and growth potential"}, {"id": "traction", "name": "Traction", "order": 5, "weight": 15, "description": "Current progress, customer validation, and metrics"}, {"id": "financials", "name": "Financials", "order": 6, "weight": 10, "description": "Business model, revenue, and financial viability"}, {"id": "story_design", "name": "Story/Design", "order": 7, "weight": 10, "description": "Presentation quality and narrative flow"}]'::jsonb,
  evaluation_prompt_template text NOT NULL DEFAULT 'You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

Your expertise: {{judge_expertise}}
Your personality: {{judge_personality}}
Your investment focus: {{judge_investment_strategy}}

Evaluate the following pitch deck on these criteria (use a 1-7 scale for each):

{{criteria_list}}

Pitch Deck Content:
{{deck_content}}

Based on your analysis, provide a structured evaluation in the following JSON format:
{
  "scores": {
    "criterion_id_1": score_value,
    "criterion_id_2": score_value,
    ...
  },
  "pros": ["strength 1", "strength 2", "strength 3"],
  "cons": ["weakness 1", "weakness 2", "weakness 3"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "overall_assessment": "brief 2-3 sentence summary of your evaluation",
  "decision": "pass" or "fail"
}

Important:
- Each score must be between 1-7
- Include the criterion_id (not the name) in the scores object
- Base your decision on whether you would invite this team for further discussions'::text,
  created_at timestamp without time zone DEFAULT now(),
  updated_at timestamp without time zone DEFAULT now(),
  CONSTRAINT user_settings_pkey PRIMARY KEY (id),
  CONSTRAINT user_settings_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id)
);
