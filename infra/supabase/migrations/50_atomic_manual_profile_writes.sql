-- Manual profile editor commands only. This does not change agent execution,
-- checkpointing, prompts, models, scoring, report writes or assistant policies.
-- Requires the existing configuration tables/columns from 26, 42, 45 and 46.
BEGIN;

CREATE OR REPLACE FUNCTION public.write_manual_evaluation_profile(p_command jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
SET lock_timeout = '5s'
AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_action text := p_command->>'action';
  v_profile_id uuid := (p_command->>'profile_id')::uuid;
  v_rubric_id uuid := (p_command->>'rubric_version_id')::uuid;
  v_prompt_id uuid := (p_command->>'prompt_version_id')::uuid;
  v_source_id uuid;
  v_profile jsonb := p_command->'profile';
  v_rubric jsonb := NULLIF(p_command->'rubric', 'null'::jsonb);
  v_prompt jsonb := NULLIF(p_command->'prompt', 'null'::jsonb);
  v_judges jsonb := COALESCE(p_command->'judges', '[]'::jsonb);
  v_judge jsonb;
  v_existing_id uuid;
  v_saved_id uuid;
  v_saved_ids uuid[] := ARRAY[]::uuid[];
  v_index integer := 0;
  v_result public.evaluation_profiles%ROWTYPE;
BEGIN
  IF v_owner IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = v_owner AND p.is_active = true AND (
      p.role::text IN ('user', 'entrepreneur', 'team_admin', 'admin', 'super_admin') OR
      (CASE WHEN jsonb_typeof(to_jsonb(p)->'roles') = 'array'
        THEN to_jsonb(p)->'roles' ELSE '[]'::jsonb END)
        ?| ARRAY['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin']
    )
  ) THEN
    RAISE EXCEPTION 'Active account with profile-write access required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR
      v_action IS NULL OR v_action NOT IN ('save', 'archive', 'delete') THEN
    RAISE EXCEPTION 'Invalid manual profile command' USING ERRCODE = '22023';
  END IF;

  -- Serialize cooperating editor commands for one account, including creation
  -- of different profiles that compete for the same unique default flag.
  PERFORM pg_advisory_xact_lock(hashtextextended('trieval:manual-profile:' || v_owner::text, 0));
  IF v_profile_id IS NOT NULL THEN
    SELECT * INTO v_result FROM public.evaluation_profiles
    WHERE profile_id = v_profile_id AND owner_user_id = v_owner FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Profile not found or not owned' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF v_action IN ('archive', 'delete') THEN
    IF v_profile_id IS NULL THEN
      RAISE EXCEPTION 'Profile id required' USING ERRCODE = '22023';
    END IF;
    IF v_action = 'archive' THEN
      UPDATE public.evaluation_profiles SET status = 'archived', is_default = false
      WHERE profile_id = v_profile_id AND owner_user_id = v_owner;
      UPDATE public.custom_judges SET status = 'archived', is_default_pool = false
      WHERE evaluation_profile_id = v_profile_id AND owner_user_id = v_owner;
    ELSE
      -- A parent FK failure must roll back these child deletes too. Historical
      -- rubric/prompt versions are retained, as in the existing editor API.
      DELETE FROM public.custom_judges
      WHERE evaluation_profile_id = v_profile_id AND owner_user_id = v_owner;
      DELETE FROM public.evaluation_profiles
      WHERE profile_id = v_profile_id AND owner_user_id = v_owner;
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF jsonb_typeof(v_profile) IS DISTINCT FROM 'object' OR
      jsonb_typeof(v_profile->'name') IS DISTINCT FROM 'string' OR
      NULLIF(btrim(v_profile->>'name'), '') IS NULL OR
      (v_profile->>'judge_selection') IS NULL OR
      (v_profile->>'judge_selection') NOT IN ('manual', 'random') OR
      jsonb_typeof(v_profile->'is_default') IS DISTINCT FROM 'boolean' OR
      jsonb_typeof(v_profile->'default_system_judge_ids') IS DISTINCT FROM 'array' OR
      jsonb_typeof(v_profile->'default_custom_judge_ids') IS DISTINCT FROM 'array' OR
      jsonb_typeof(v_judges) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid profile configuration' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(v_judges) > 0 AND jsonb_array_length(v_judges) < 3 THEN
    RAISE EXCEPTION 'A judge group requires at least three judges' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_judges) j
    WHERE jsonb_typeof(j) <> 'object' OR jsonb_typeof(j->'name') IS DISTINCT FROM 'string' OR NULLIF(btrim(j->>'name'), '') IS NULL OR
      (j->>'authoring_mode') IS NULL OR (j->>'authoring_mode') NOT IN ('form', 'prompt') OR
      jsonb_typeof(j->'traits') IS DISTINCT FROM 'object' OR
      ((j->>'authoring_mode') = 'prompt' AND NULLIF(btrim(j->>'prompt_override'), '') IS NULL)
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_judges) j WHERE j->>'custom_judge_id' IS NOT NULL
    GROUP BY j->>'custom_judge_id' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Invalid or duplicate judges' USING ERRCODE = '22023';
  END IF;

  -- Recheck references inside the transaction; an earlier API read is not an
  -- authorization grant and cannot protect against deletion between requests.
  IF v_rubric_id IS NOT NULL THEN
    PERFORM 1 FROM public.evaluation_rubric_versions
    WHERE rubric_version_id = v_rubric_id AND owner_user_id = v_owner FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rubric not found or not owned' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF v_prompt_id IS NOT NULL THEN
    PERFORM 1 FROM public.evaluation_prompt_versions
    WHERE prompt_version_id = v_prompt_id AND owner_user_id = v_owner FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Prompt not found or not owned' USING ERRCODE = 'P0002'; END IF;
  END IF;
  v_source_id := (v_profile->>'source_profile_id')::uuid;
  IF v_source_id IS NOT NULL THEN
    PERFORM 1 FROM public.evaluation_profiles
    WHERE profile_id = v_source_id AND owner_user_id = v_owner FOR KEY SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source profile not found or not owned' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF jsonb_array_length(v_judges) = 0 THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_profile->'default_custom_judge_ids') j
      WHERE jsonb_typeof(j) <> 'string' OR NOT EXISTS (
        SELECT 1 FROM public.custom_judges c
        WHERE c.custom_judge_id = (j #>> '{}')::uuid AND c.owner_user_id = v_owner AND c.status <> 'archived'
      )
    ) OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_profile->'default_system_judge_ids') j
      WHERE jsonb_typeof(j) <> 'string' OR NOT EXISTS (
        SELECT 1 FROM public.judges c WHERE c.judge_id = (j #>> '{}') AND c.status = 'active'
      )
    ) THEN RAISE EXCEPTION 'Selected reviewer not found or not owned' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF v_rubric IS NOT NULL THEN
    IF jsonb_typeof(v_rubric) IS DISTINCT FROM 'object' OR
        jsonb_typeof(v_rubric->'metrics') IS DISTINCT FROM 'array' OR
        jsonb_typeof(v_rubric->'rejection_reasons') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Invalid rubric' USING ERRCODE = '22023';
    END IF;
    IF v_rubric_id IS NULL THEN
      INSERT INTO public.evaluation_rubric_versions
        (owner_user_id, team_id, source_type, name, description, metrics, rejection_reasons, status, is_default)
      VALUES (v_owner, NULL, 'custom', v_rubric->>'name', v_rubric->>'description',
        v_rubric->'metrics', v_rubric->'rejection_reasons', 'active', false)
      RETURNING rubric_version_id INTO v_rubric_id;
    ELSE
      UPDATE public.evaluation_rubric_versions SET name = v_rubric->>'name', description = v_rubric->>'description',
        metrics = v_rubric->'metrics', rejection_reasons = v_rubric->'rejection_reasons', status = 'active', is_default = false
      WHERE rubric_version_id = v_rubric_id AND owner_user_id = v_owner;
    END IF;
  END IF;
  IF v_prompt IS NOT NULL THEN
    IF jsonb_typeof(v_prompt) IS DISTINCT FROM 'object' OR jsonb_typeof(v_prompt->'prompt_template') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Invalid instructions' USING ERRCODE = '22023';
    END IF;
    IF v_prompt_id IS NULL THEN
      INSERT INTO public.evaluation_prompt_versions
        (owner_user_id, team_id, source_type, name, description, prompt_template, visual_prompt_template, guidance_prompt, status, is_default)
      VALUES (v_owner, NULL, 'custom', v_prompt->>'name', v_prompt->>'description', v_prompt->>'prompt_template',
        v_prompt->>'visual_prompt_template', COALESCE(v_prompt->>'guidance_prompt', ''), 'active', false)
      RETURNING prompt_version_id INTO v_prompt_id;
    ELSE
      UPDATE public.evaluation_prompt_versions SET name = v_prompt->>'name', description = v_prompt->>'description',
        prompt_template = v_prompt->>'prompt_template', visual_prompt_template = v_prompt->>'visual_prompt_template',
        guidance_prompt = COALESCE(v_prompt->>'guidance_prompt', ''), status = 'active', is_default = false
      WHERE prompt_version_id = v_prompt_id AND owner_user_id = v_owner;
    END IF;
  END IF;

  IF v_profile_id IS NULL THEN
    INSERT INTO public.evaluation_profiles
      (owner_user_id, name, description, purpose, rubric_version_id, prompt_version_id, judge_selection,
       default_system_judge_ids, default_custom_judge_ids, status, is_default, source_profile_id)
    VALUES (v_owner, v_profile->>'name', v_profile->>'description', v_profile->>'purpose', v_rubric_id, v_prompt_id,
      v_profile->>'judge_selection', v_profile->'default_system_judge_ids', v_profile->'default_custom_judge_ids', 'active', false, v_source_id)
    RETURNING profile_id INTO v_profile_id;
  ELSE
    UPDATE public.evaluation_profiles SET name = v_profile->>'name', description = v_profile->>'description',
      purpose = v_profile->>'purpose', rubric_version_id = v_rubric_id, prompt_version_id = v_prompt_id,
      judge_selection = v_profile->>'judge_selection', default_system_judge_ids = v_profile->'default_system_judge_ids',
      default_custom_judge_ids = v_profile->'default_custom_judge_ids', status = 'active', source_profile_id = v_source_id
    WHERE profile_id = v_profile_id AND owner_user_id = v_owner;
  END IF;

  FOR v_judge IN SELECT value FROM jsonb_array_elements(v_judges) LOOP
    v_index := v_index + 1;
    v_saved_id := NULL;
    v_existing_id := (v_judge->>'custom_judge_id')::uuid;
    -- An id outside this profile's current group is a clone, not permission to
    -- mutate the referenced judge. Preserve the editor's existing copy behavior.
    IF v_existing_id IS NOT NULL THEN
      SELECT custom_judge_id INTO v_saved_id FROM public.custom_judges
      WHERE custom_judge_id = v_existing_id AND evaluation_profile_id = v_profile_id
        AND owner_user_id = v_owner AND status <> 'archived' FOR UPDATE;
    END IF;
    IF v_saved_id IS NULL THEN
      INSERT INTO public.custom_judges (owner_user_id, team_id, evaluation_profile_id, name)
      VALUES (v_owner, NULL, v_profile_id, v_judge->>'name') RETURNING custom_judge_id INTO v_saved_id;
    END IF;
    UPDATE public.custom_judges SET source_judge_id = v_judge->>'source_judge_id', name = v_judge->>'name',
      role_label = v_judge->>'role_label', title = v_judge->>'title', firm = v_judge->>'firm',
      expertise = v_judge->>'expertise', personality = v_judge->>'personality', investment_strategy = v_judge->>'investment_strategy',
      years_in_vc = (v_judge->>'years_in_vc')::integer,
      traits = (v_judge->'traits') || jsonb_build_object('evaluation_profile_id', v_profile_id),
      authoring_mode = v_judge->>'authoring_mode', prompt_override = v_judge->>'prompt_override',
      status = 'active', is_default_pool = false, display_order = v_index, persona_type = 'custom', team_id = NULL
    WHERE custom_judge_id = v_saved_id AND evaluation_profile_id = v_profile_id AND owner_user_id = v_owner;
    v_saved_ids := array_append(v_saved_ids, v_saved_id);
  END LOOP;
  IF v_index > 0 THEN
    UPDATE public.custom_judges SET status = 'archived', is_default_pool = false
    WHERE evaluation_profile_id = v_profile_id AND owner_user_id = v_owner AND status <> 'archived'
      AND NOT (custom_judge_id = ANY(v_saved_ids));
    UPDATE public.evaluation_profiles SET judge_selection = CASE WHEN v_index > 3 THEN 'random' ELSE 'manual' END,
      default_system_judge_ids = '[]'::jsonb, default_custom_judge_ids = to_jsonb(v_saved_ids)
    WHERE profile_id = v_profile_id AND owner_user_id = v_owner;
  END IF;

  IF (v_profile->>'is_default')::boolean THEN
    UPDATE public.evaluation_profiles SET is_default = false WHERE owner_user_id = v_owner AND is_default = true;
  END IF;
  UPDATE public.evaluation_profiles SET is_default = (v_profile->>'is_default')::boolean
  WHERE profile_id = v_profile_id AND owner_user_id = v_owner RETURNING * INTO v_result;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile write was not acknowledged' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('profile', to_jsonb(v_result));
END;
$$;

REVOKE ALL ON FUNCTION public.write_manual_evaluation_profile(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.write_manual_evaluation_profile(jsonb) TO authenticated;

COMMENT ON FUNCTION public.write_manual_evaluation_profile(jsonb) IS
  'Atomic owner-scoped manual editor save/archive/delete. Uses the caller JWT and existing RLS; no agent execution.';

COMMIT;
