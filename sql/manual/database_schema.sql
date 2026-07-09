-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.admin_evaluation_settings (
  settings_id uuid NOT NULL DEFAULT gen_random_uuid(),
  settings_key character varying NOT NULL DEFAULT 'default'::character varying,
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
  visual_analysis_prompt_template text NOT NULL DEFAULT 'You are an expert venture design partner evaluating the presentation quality of startup pitch decks.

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

Deck URL (use if you can inspect slides): {{deck_url}}'::text,
  default_llm_provider character varying NOT NULL DEFAULT 'openai-gpt4'::character varying,
  guidance_prompt text NOT NULL DEFAULT ''::text,
  created_at timestamp without time zone DEFAULT now(),
  updated_at timestamp without time zone DEFAULT now(),
  active_rubric_group_id uuid,
  CONSTRAINT admin_evaluation_settings_pkey PRIMARY KEY (settings_id),
  CONSTRAINT admin_evaluation_settings_active_rubric_group_id_fkey FOREIGN KEY (active_rubric_group_id) REFERENCES public.rubric_groups(group_id)
);
CREATE TABLE public.assignments (
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid,
  status character varying DEFAULT 'pending'::character varying CHECK (status::text = ANY (ARRAY['pending'::character varying, 'evaluating'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  created_at timestamp without time zone DEFAULT now(),
  judge_id character varying,
  panel_name character varying,
  assignment_type character varying NOT NULL DEFAULT 'ai'::character varying CHECK (assignment_type::text = ANY (ARRAY['ai'::character varying, 'human'::character varying]::text[])),
  evaluator_user_id uuid,
  assigned_by_user_id uuid,
  assigned_at timestamp with time zone NOT NULL DEFAULT now(),
  cohort_id uuid,
  CONSTRAINT assignments_pkey PRIMARY KEY (assignment_id),
  CONSTRAINT assignments_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id),
  CONSTRAINT assignments_judge_id_fkey FOREIGN KEY (judge_id) REFERENCES public.judges(judge_id),
  CONSTRAINT assignments_evaluator_user_id_fkey FOREIGN KEY (evaluator_user_id) REFERENCES auth.users(id),
  CONSTRAINT assignments_assigned_by_user_id_fkey FOREIGN KEY (assigned_by_user_id) REFERENCES auth.users(id),
  CONSTRAINT assignments_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id)
);
CREATE TABLE public.evaluation_profiles (
  profile_id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  purpose text,
  rubric_version_id uuid,
  prompt_version_id uuid,
  judge_selection text NOT NULL DEFAULT 'random'::text CHECK (judge_selection = ANY (ARRAY['random'::text, 'manual'::text])),
  default_system_judge_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  default_custom_judge_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'active'::text CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'archived'::text])),
  is_default boolean NOT NULL DEFAULT false,
  source_profile_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_profiles_pkey PRIMARY KEY (profile_id),
  CONSTRAINT evaluation_profiles_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id),
  CONSTRAINT evaluation_profiles_rubric_version_id_fkey FOREIGN KEY (rubric_version_id) REFERENCES public.evaluation_rubric_versions(rubric_version_id),
  CONSTRAINT evaluation_profiles_prompt_version_id_fkey FOREIGN KEY (prompt_version_id) REFERENCES public.evaluation_prompt_versions(prompt_version_id),
  CONSTRAINT evaluation_profiles_source_profile_id_fkey FOREIGN KEY (source_profile_id) REFERENCES public.evaluation_profiles(profile_id)
);
CREATE TABLE public.cohort_evaluation_settings (
  settings_id uuid NOT NULL DEFAULT gen_random_uuid(),
  cohort_id uuid NOT NULL UNIQUE,
  evaluation_metrics jsonb,
  evaluation_prompt_template text,
  visual_analysis_prompt_template text,
  default_llm_provider character varying,
  guidance_prompt text,
  active_rubric_group_id uuid,
  evaluation_profile_id uuid,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT cohort_evaluation_settings_pkey PRIMARY KEY (settings_id),
  CONSTRAINT cohort_evaluation_settings_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id),
  CONSTRAINT cohort_evaluation_settings_active_rubric_group_id_fkey FOREIGN KEY (active_rubric_group_id) REFERENCES public.rubric_groups(group_id),
  CONSTRAINT cohort_evaluation_settings_evaluation_profile_id_fkey FOREIGN KEY (evaluation_profile_id) REFERENCES public.evaluation_profiles(profile_id)
);
CREATE TABLE public.cohort_members (
  cohort_member_id uuid NOT NULL DEFAULT gen_random_uuid(),
  cohort_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role = ANY (ARRAY['entrepreneur'::text, 'evaluator'::text])),
  joined_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT cohort_members_pkey PRIMARY KEY (cohort_member_id),
  CONSTRAINT cohort_members_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id),
  CONSTRAINT cohort_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(user_id)
);
CREATE TABLE public.cohorts (
  cohort_id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  program_type text CHECK (program_type = ANY (ARRAY['incubator'::text, 'course'::text, 'accelerator'::text, 'competition'::text, 'other'::text])),
  created_by uuid NOT NULL,
  admin_user_id uuid,
  status text NOT NULL DEFAULT 'active'::text CHECK (status = ANY (ARRAY['active'::text, 'archived'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT cohorts_pkey PRIMARY KEY (cohort_id),
  CONSTRAINT cohorts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(user_id),
  CONSTRAINT cohorts_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES public.profiles(user_id)
);
CREATE TABLE public.comparison_group_judges (
  comparison_group_judge_id uuid NOT NULL DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL,
  judge_id character varying NOT NULL,
  panel_name character varying NOT NULL,
  position smallint NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT comparison_group_judges_pkey PRIMARY KEY (comparison_group_judge_id),
  CONSTRAINT comparison_group_judges_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.comparison_groups(group_id),
  CONSTRAINT comparison_group_judges_judge_id_fkey FOREIGN KEY (judge_id) REFERENCES public.judges(judge_id)
);
CREATE TABLE public.comparison_groups (
  group_id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  status character varying NOT NULL DEFAULT 'draft'::character varying CHECK (status::text = ANY (ARRAY['draft'::character varying, 'running'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  llm_provider character varying NOT NULL DEFAULT 'openai-gpt4'::character varying,
  created_by_user_id uuid,
  started_at timestamp with time zone,
  completed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  track character varying NOT NULL DEFAULT 'Others'::character varying CHECK (track::text = ANY (ARRAY['AI'::character varying, 'Med'::character varying, 'Others'::character varying]::text[])),
  judge_assignment_mode character varying NOT NULL DEFAULT 'fixed'::character varying CHECK (judge_assignment_mode::text = ANY (ARRAY['fixed'::character varying, 'flexible'::character varying, 'all'::character varying]::text[])),
  cohort_id uuid,
  CONSTRAINT comparison_groups_pkey PRIMARY KEY (group_id),
  CONSTRAINT comparison_groups_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES auth.users(id),
  CONSTRAINT comparison_groups_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id)
);
CREATE TABLE public.custom_judges (
  custom_judge_id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  team_id uuid,
  evaluation_profile_id uuid,
  source_judge_id character varying,
  name text NOT NULL,
  role_label text,
  title text,
  firm text,
  expertise text,
  personality text,
  investment_strategy text,
  years_in_vc integer,
  traits jsonb NOT NULL DEFAULT '{}'::jsonb,
  authoring_mode text NOT NULL DEFAULT 'form'::text CHECK (authoring_mode = ANY (ARRAY['form'::text, 'prompt'::text])),
  prompt_override text,
  status text NOT NULL DEFAULT 'active'::text CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'archived'::text])),
  is_default_pool boolean NOT NULL DEFAULT true,
  display_order integer,
  persona_type text NOT NULL DEFAULT 'custom'::text CHECK (persona_type = ANY (ARRAY['custom'::text, 'synthetic'::text, 'imported'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT custom_judges_pkey PRIMARY KEY (custom_judge_id),
  CONSTRAINT custom_judges_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id),
  CONSTRAINT custom_judges_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id),
  CONSTRAINT custom_judges_evaluation_profile_id_fkey FOREIGN KEY (evaluation_profile_id) REFERENCES public.evaluation_profiles(profile_id),
  CONSTRAINT custom_judges_source_judge_id_fkey FOREIGN KEY (source_judge_id) REFERENCES public.judges(judge_id)
);
CREATE TABLE public.deck_ocr_pages (
  page_id uuid NOT NULL DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL,
  deck_id uuid NOT NULL,
  page_number integer NOT NULL CHECK (page_number >= 1),
  ocr_markdown text NOT NULL DEFAULT ''::text,
  raw_output jsonb NOT NULL DEFAULT '{}'::jsonb,
  confidence numeric,
  image_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT deck_ocr_pages_pkey PRIMARY KEY (page_id),
  CONSTRAINT deck_ocr_pages_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.deck_parse_jobs(job_id),
  CONSTRAINT deck_ocr_pages_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id)
);
CREATE TABLE public.deck_parse_jobs (
  job_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL,
  provider character varying NOT NULL DEFAULT 'modal-deepseek-ocr'::character varying,
  provider_job_id text,
  status character varying NOT NULL DEFAULT 'queued'::character varying CHECK (status::text = ANY (ARRAY['queued'::character varying, 'running'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  page_count integer,
  combined_markdown text,
  error_message text,
  started_at timestamp with time zone,
  completed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT deck_parse_jobs_pkey PRIMARY KEY (job_id),
  CONSTRAINT deck_parse_jobs_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id)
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
  submitted_by_user_id uuid,
  requested_evaluation_mode character varying DEFAULT 'ai'::character varying CHECK (requested_evaluation_mode::text = ANY (ARRAY['ai'::character varying, 'human'::character varying, 'hybrid'::character varying]::text[])),
  request_notes text,
  requested_at timestamp with time zone DEFAULT now(),
  requested_human_evaluators integer NOT NULL DEFAULT 1 CHECK (requested_human_evaluators >= 1 AND requested_human_evaluators <= 10),
  comparison_group_id uuid,
  content_type character varying NOT NULL DEFAULT 'pdf'::character varying CHECK (content_type::text = ANY (ARRAY['pdf'::character varying, 'video'::character varying]::text[])),
  source_type character varying NOT NULL DEFAULT 'upload'::character varying CHECK (source_type::text = ANY (ARRAY['upload'::character varying, 'external_url'::character varying]::text[])),
  branch_name text NOT NULL DEFAULT 'Main branch'::text,
  branch_notes text,
  branch_order integer NOT NULL DEFAULT 1,
  branch_created_from_deck_id uuid,
  cohort_id uuid,
  CONSTRAINT decks_pkey PRIMARY KEY (deck_id),
  CONSTRAINT decks_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id),
  CONSTRAINT decks_submitted_by_user_id_fkey FOREIGN KEY (submitted_by_user_id) REFERENCES auth.users(id),
  CONSTRAINT decks_comparison_group_id_fkey FOREIGN KEY (comparison_group_id) REFERENCES public.comparison_groups(group_id),
  CONSTRAINT decks_branch_created_from_deck_id_fkey FOREIGN KEY (branch_created_from_deck_id) REFERENCES public.decks(deck_id),
  CONSTRAINT decks_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id)
);
CREATE TABLE public.evaluation_evidence (
  evidence_id uuid NOT NULL DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL UNIQUE,
  deck_id uuid NOT NULL,
  deck_summary text,
  structured_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  research_evidence jsonb,
  research_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  sanitized_evidence_text text NOT NULL DEFAULT ''::text,
  prompt_injection_findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_model_output jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_evidence_pkey PRIMARY KEY (evidence_id),
  CONSTRAINT evaluation_evidence_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.evaluation_jobs(job_id),
  CONSTRAINT evaluation_evidence_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id)
);
CREATE TABLE public.evaluation_job_events (
  event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL,
  step text NOT NULL CHECK (step = ANY (ARRAY['preparing'::text, 'reading_deck'::text, 'researching'::text, 'reviewing'::text, 'building_report'::text, 'completed'::text, 'failed'::text])),
  status text NOT NULL DEFAULT 'running'::text CHECK (status = ANY (ARRAY['pending'::text, 'running'::text, 'completed'::text, 'failed'::text])),
  message text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_job_events_pkey PRIMARY KEY (event_id),
  CONSTRAINT evaluation_job_events_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.evaluation_jobs(job_id)
);
CREATE TABLE public.evaluation_jobs (
  job_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL,
  team_id uuid NOT NULL,
  created_by_user_id uuid NOT NULL,
  mode text NOT NULL DEFAULT 'standard'::text CHECK (mode = ANY (ARRAY['standard'::text, 'research'::text])),
  evaluation_depth text NOT NULL DEFAULT 'fast'::text CHECK (evaluation_depth = ANY (ARRAY['fast'::text, 'detailed'::text])),
  status text NOT NULL DEFAULT 'queued'::text CHECK (status = ANY (ARRAY['queued'::text, 'running'::text, 'completed'::text, 'failed'::text, 'partial'::text])),
  current_step text NOT NULL DEFAULT 'preparing'::text CHECK (current_step = ANY (ARRAY['preparing'::text, 'reading_deck'::text, 'researching'::text, 'reviewing'::text, 'building_report'::text, 'completed'::text, 'failed'::text])),
  selected_judge_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  avoid_previous_judges boolean NOT NULL DEFAULT false,
  user_notes text,
  rubric_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  prompt_snapshot text,
  evaluation_profile_id uuid,
  evaluation_profile_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  model_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  started_at timestamp with time zone,
  completed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  cohort_id uuid,
  CONSTRAINT evaluation_jobs_pkey PRIMARY KEY (job_id),
  CONSTRAINT evaluation_jobs_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id),
  CONSTRAINT evaluation_jobs_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id),
  CONSTRAINT evaluation_jobs_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES auth.users(id),
  CONSTRAINT evaluation_jobs_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id),
  CONSTRAINT evaluation_jobs_evaluation_profile_id_fkey FOREIGN KEY (evaluation_profile_id) REFERENCES public.evaluation_profiles(profile_id)
);
CREATE TABLE public.evaluation_prompt_versions (
  prompt_version_id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  team_id uuid,
  source_type text NOT NULL DEFAULT 'custom'::text CHECK (source_type = ANY (ARRAY['system'::text, 'clone'::text, 'custom'::text])),
  name text NOT NULL,
  description text,
  prompt_template text NOT NULL,
  visual_prompt_template text,
  guidance_prompt text NOT NULL DEFAULT ''::text,
  status text NOT NULL DEFAULT 'draft'::text CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'archived'::text])),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_prompt_versions_pkey PRIMARY KEY (prompt_version_id),
  CONSTRAINT evaluation_prompt_versions_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id),
  CONSTRAINT evaluation_prompt_versions_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id)
);
CREATE TABLE public.evaluation_reports (
  report_id uuid NOT NULL DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL UNIQUE,
  deck_id uuid NOT NULL,
  team_id uuid NOT NULL,
  average_score numeric NOT NULL DEFAULT 0,
  pass_count integer NOT NULL DEFAULT 0,
  reviewer_count integer NOT NULL DEFAULT 0,
  pass_rate numeric NOT NULL DEFAULT 0,
  decision text NOT NULL DEFAULT 'not_recommended'::text CHECK (decision = ANY (ARRAY['recommended'::text, 'not_recommended'::text, 'partial'::text])),
  criteria_averages jsonb NOT NULL DEFAULT '{}'::jsonb,
  strengths jsonb NOT NULL DEFAULT '[]'::jsonb,
  concerns jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommendations jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_reports_pkey PRIMARY KEY (report_id),
  CONSTRAINT evaluation_reports_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.evaluation_jobs(job_id),
  CONSTRAINT evaluation_reports_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id),
  CONSTRAINT evaluation_reports_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id)
);
CREATE TABLE public.evaluation_rubric_versions (
  rubric_version_id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  team_id uuid,
  source_type text NOT NULL DEFAULT 'custom'::text CHECK (source_type = ANY (ARRAY['system'::text, 'clone'::text, 'custom'::text])),
  source_rubric_group_id uuid,
  name text NOT NULL,
  description text,
  metrics jsonb NOT NULL DEFAULT '[]'::jsonb,
  rejection_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft'::text CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'archived'::text])),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_rubric_versions_pkey PRIMARY KEY (rubric_version_id),
  CONSTRAINT evaluation_rubric_versions_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id),
  CONSTRAINT evaluation_rubric_versions_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id),
  CONSTRAINT evaluation_rubric_versions_source_rubric_group_id_fkey FOREIGN KEY (source_rubric_group_id) REFERENCES public.rubric_groups(group_id)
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
  evaluation_source character varying NOT NULL DEFAULT 'ai'::character varying CHECK (evaluation_source::text = ANY (ARRAY['ai'::character varying, 'human'::character varying]::text[])),
  evaluator_user_id uuid,
  submitted_at timestamp with time zone NOT NULL DEFAULT now(),
  comments text,
  rejection_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT evaluations_pkey PRIMARY KEY (evaluation_id),
  CONSTRAINT evaluations_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.assignments(assignment_id),
  CONSTRAINT evaluations_evaluator_user_id_fkey FOREIGN KEY (evaluator_user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.judges (
  name character varying NOT NULL,
  role_label text,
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
  comparison_tracks ARRAY NOT NULL DEFAULT ARRAY['Others'::text] CHECK (cardinality(comparison_tracks) >= 1 AND comparison_tracks <@ ARRAY['AI'::text, 'Med'::text, 'Others'::text]),
  status text NOT NULL DEFAULT 'active'::text CHECK (status = ANY (ARRAY['active'::text, 'archived'::text])),
  is_default_pool boolean NOT NULL DEFAULT false,
  display_order integer,
  persona_type text NOT NULL DEFAULT 'legacy'::text CHECK (persona_type = ANY (ARRAY['synthetic'::text, 'imported'::text, 'legacy'::text])),
  CONSTRAINT judges_pkey PRIMARY KEY (judge_id)
);
CREATE TABLE public.profiles (
  user_id uuid NOT NULL,
  role USER-DEFINED NOT NULL DEFAULT 'entrepreneur'::app_role,
  full_name text,
  organization text,
  expertise text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT profiles_pkey PRIMARY KEY (user_id),
  CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.reviewer_evaluations (
  reviewer_evaluation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  job_id uuid NOT NULL,
  judge_id text,
  overall_score numeric NOT NULL DEFAULT 0,
  pass_fail boolean NOT NULL DEFAULT false,
  recommend_vote text CHECK (recommend_vote = ANY (ARRAY['Y'::text, 'N'::text])),
  criterion_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  criterion_reasoning jsonb NOT NULL DEFAULT '{}'::jsonb,
  comments text,
  pros jsonb NOT NULL DEFAULT '[]'::jsonb,
  cons jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommendations jsonb NOT NULL DEFAULT '[]'::jsonb,
  rejection_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  prompt_used text,
  raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  custom_judge_id uuid,
  judge_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT reviewer_evaluations_pkey PRIMARY KEY (reviewer_evaluation_id),
  CONSTRAINT reviewer_evaluations_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.evaluation_reports(report_id),
  CONSTRAINT reviewer_evaluations_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.evaluation_jobs(job_id),
  CONSTRAINT reviewer_evaluations_judge_id_fkey FOREIGN KEY (judge_id) REFERENCES public.judges(judge_id),
  CONSTRAINT reviewer_evaluations_custom_judge_id_fkey FOREIGN KEY (custom_judge_id) REFERENCES public.custom_judges(custom_judge_id)
);
CREATE TABLE public.rubric_groups (
  group_id uuid NOT NULL DEFAULT gen_random_uuid(),
  name character varying NOT NULL,
  description text,
  metrics jsonb NOT NULL DEFAULT '[]'::jsonb,
  rejection_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  cohort_id uuid,
  CONSTRAINT rubric_groups_pkey PRIMARY KEY (group_id),
  CONSTRAINT rubric_groups_cohort_id_fkey FOREIGN KEY (cohort_id) REFERENCES public.cohorts(cohort_id)
);
CREATE TABLE public.rubrics (
  rubric_id uuid NOT NULL DEFAULT gen_random_uuid(),
  name character varying NOT NULL,
  criteria jsonb NOT NULL,
  is_active boolean DEFAULT false,
  created_at timestamp without time zone DEFAULT now(),
  CONSTRAINT rubrics_pkey PRIMARY KEY (rubric_id)
);
CREATE TABLE public.team_evaluation_preferences (
  preference_id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_id uuid,
  owner_user_id uuid NOT NULL,
  default_rubric_version_id uuid,
  default_prompt_version_id uuid,
  advanced_research_default boolean NOT NULL DEFAULT false,
  reviewer_selection_default text NOT NULL DEFAULT 'random'::text CHECK (reviewer_selection_default = ANY (ARRAY['random'::text, 'manual'::text])),
  default_system_judge_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  default_custom_judge_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  avoid_previous_judges_default boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT team_evaluation_preferences_pkey PRIMARY KEY (preference_id),
  CONSTRAINT team_evaluation_preferences_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(team_id),
  CONSTRAINT team_evaluation_preferences_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id),
  CONSTRAINT team_evaluation_preferences_default_rubric_version_id_fkey FOREIGN KEY (default_rubric_version_id) REFERENCES public.evaluation_rubric_versions(rubric_version_id),
  CONSTRAINT team_evaluation_preferences_default_prompt_version_id_fkey FOREIGN KEY (default_prompt_version_id) REFERENCES public.evaluation_prompt_versions(prompt_version_id)
);
CREATE TABLE public.teams (
  team_id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_name character varying NOT NULL,
  created_at timestamp without time zone DEFAULT now(),
  track character varying DEFAULT 'General'::character varying,
  owner_user_id uuid,
  CONSTRAINT teams_pkey PRIMARY KEY (team_id),
  CONSTRAINT teams_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id)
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
CREATE TABLE public.video_analyses (
  video_analysis_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL UNIQUE,
  provider character varying NOT NULL DEFAULT 'gemini'::character varying,
  model_used character varying NOT NULL,
  status character varying NOT NULL DEFAULT 'queued'::character varying CHECK (status::text = ANY (ARRAY['queued'::character varying, 'processing'::character varying, 'completed'::character varying, 'failed'::character varying]::text[])),
  prompt_used text,
  raw_response jsonb,
  normalized_output jsonb,
  evidence_text text,
  summary text,
  gemini_file_name character varying,
  gemini_file_uri text,
  error_message text,
  created_at timestamp without time zone DEFAULT now(),
  updated_at timestamp without time zone DEFAULT now(),
  completed_at timestamp without time zone,
  CONSTRAINT video_analyses_pkey PRIMARY KEY (video_analysis_id),
  CONSTRAINT video_analyses_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id)
);
CREATE TABLE public.video_assets (
  video_asset_id uuid NOT NULL DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL UNIQUE,
  source_type character varying NOT NULL CHECK (source_type::text = ANY (ARRAY['upload'::character varying, 'external_url'::character varying]::text[])),
  source_url text NOT NULL,
  normalized_source_url text NOT NULL,
  storage_bucket character varying,
  storage_path text,
  original_filename text,
  mime_type character varying,
  size_bytes bigint,
  provider character varying,
  created_at timestamp without time zone DEFAULT now(),
  updated_at timestamp without time zone DEFAULT now(),
  CONSTRAINT video_assets_pkey PRIMARY KEY (video_asset_id),
  CONSTRAINT video_assets_deck_id_fkey FOREIGN KEY (deck_id) REFERENCES public.decks(deck_id)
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
