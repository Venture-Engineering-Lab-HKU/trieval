-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.assignments (
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid,
  status character varying DEFAULT 'pending'::character varying CHECK (status::text = ANY (ARRAY['pending'::character varying, 'evaluating'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  created_at timestamp without time zone DEFAULT now(),
  judge_id character varying NOT NULL,
  panel_name character varying,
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
  enable_visual_analysis boolean NOT NULL DEFAULT false,
  CONSTRAINT decks_pkey PRIMARY KEY (deck_id),
  CONSTRAINT decks_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id)
);
CREATE TABLE public.evaluations (
  evaluation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  assignment_id uuid UNIQUE,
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
  recommend_vote character varying CHECK ((recommend_vote::text = ANY (ARRAY['Y'::character varying, 'N'::character varying]::text[])) OR recommend_vote IS NULL),
  CONSTRAINT evaluations_pkey PRIMARY KEY (evaluation_id),
  CONSTRAINT evaluations_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.assignments(assignment_id)
);
CREATE TABLE public.judges (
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
  judge_id character varying NOT NULL,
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
  track character varying DEFAULT 'General'::character varying,
  CONSTRAINT teams_pkey PRIMARY KEY (team_id)
);
CREATE TABLE public.user_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_id uuid,
  evaluation_metrics jsonb NOT NULL DEFAULT '[{"id": "team_competency", "name": "Team Competency", "order": 1, "weight": 40, "max_score": 10, "min_score": 1, "description": "Team capability, complementary skills, execution quality, and domain expertise"}, {"id": "business_development_potential", "name": "Business Development Potential", "order": 2, "weight": 20, "max_score": 10, "min_score": 1, "description": "Market expansion potential, partnerships, GTM strength, and commercial viability"}, {"id": "innovativeness", "name": "Innovativeness", "order": 3, "weight": 25, "max_score": 10, "min_score": 1, "description": "Originality, differentiation, and defensibility of the idea or solution"}, {"id": "research_and_development", "name": "Research & Development", "order": 4, "weight": 15, "max_score": 10, "min_score": 1, "description": "Technical depth, R&D maturity, and ability to sustain product improvement"}]'::jsonb,
  evaluation_prompt_template text NOT NULL DEFAULT 'You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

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
- Be critical and thorough in your evaluation'::text,
  created_at timestamp without time zone DEFAULT now(),
  updated_at timestamp without time zone DEFAULT now(),
  visual_analysis_prompt_template text NOT NULL DEFAULT 'You are an expert venture design partner who evaluates the visual quality of startup pitch decks. Review the following pitch deck content and provide a JSON response with overall design feedback and slide-by-slide issues. Focus on readability, layout consistency, storytelling flow, branding, typography, use of visuals, and data presentation.

Response JSON format:
{
  "overall_visual_score": 0-10 number,
  "summary": "2-3 bullet sentences summarizing the biggest wins and gaps",
  "themes": ["short theme 1", "short theme 2"],
  "slides": [
    {
      "slide_number": number,
      "title_guess": "optional short name for the slide",
      "issues": ["bullet issue 1", "issue 2"],
      "highlights": ["optional positive note"],
      "severity": "low|medium|high"
    }
  ],
  "recommendations": ["action 1", "action 2"]
}

Always include at least the first 3 slides and any other slides that stand out (max 8 total).'::text,
  CONSTRAINT user_settings_pkey PRIMARY KEY (id),
  CONSTRAINT user_settings_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id)
);
CREATE TABLE public.user_settings_backup_phase1_20260308 (
  backup_id bigint NOT NULL DEFAULT nextval('user_settings_backup_phase1_20260308_backup_id_seq'::regclass),
  backed_up_at timestamp with time zone NOT NULL DEFAULT now(),
  team_id uuid NOT NULL,
  evaluation_metrics jsonb NOT NULL,
  evaluation_prompt_template text NOT NULL,
  visual_analysis_prompt_template text,
  CONSTRAINT user_settings_backup_phase1_20260308_pkey PRIMARY KEY (backup_id)
);
CREATE TABLE public.user_settings_defaults_backup_phase1_20260308 (
  backup_id bigint NOT NULL DEFAULT nextval('user_settings_defaults_backup_phase1_20260308_backup_id_seq'::regclass),
  backed_up_at timestamp with time zone NOT NULL DEFAULT now(),
  evaluation_metrics_default text,
  evaluation_prompt_template_default text,
  CONSTRAINT user_settings_defaults_backup_phase1_20260308_pkey PRIMARY KEY (backup_id)
);
CREATE TABLE public.visual_analyses (
  visual_analysis_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL,
  model_used character varying NOT NULL,
  prompt_used text,
  summary text,
  themes jsonb DEFAULT '[]'::jsonb,
  recommendations jsonb DEFAULT '[]'::jsonb,
  slide_findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  overall_visual_score numeric,
  created_at timestamp without time zone DEFAULT now(),
  CONSTRAINT visual_analyses_pkey PRIMARY KEY (visual_analysis_id),
  CONSTRAINT visual_analyses_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id)
);