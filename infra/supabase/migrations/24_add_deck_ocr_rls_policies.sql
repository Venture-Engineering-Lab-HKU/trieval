-- RLS policies for OCR parse jobs and page-level OCR output.
-- These policies are required if RLS is enabled on the project.

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::text
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION public.owns_deck(p_deck_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.decks d
    WHERE d.deck_id = p_deck_id
      AND d.submitted_by_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.assigned_to_deck(p_deck_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.assignments a
    WHERE a.deck_id = p_deck_id
      AND a.evaluator_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_deck_ocr(p_deck_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin()
    OR public.owns_deck(p_deck_id)
    OR public.assigned_to_deck(p_deck_id);
$$;

CREATE OR REPLACE FUNCTION public.can_write_deck_ocr(p_deck_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin()
    OR public.owns_deck(p_deck_id);
$$;

CREATE OR REPLACE FUNCTION public.ocr_job_matches_deck(p_job_id UUID, p_deck_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deck_parse_jobs j
    WHERE j.job_id = p_job_id
      AND j.deck_id = p_deck_id
  );
$$;

GRANT EXECUTE ON FUNCTION public.current_app_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owns_deck(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assigned_to_deck(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_deck_ocr(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_write_deck_ocr(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ocr_job_matches_deck(UUID, UUID) TO anon, authenticated, service_role;

ALTER TABLE public.deck_parse_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deck_ocr_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_deck_parse_jobs_admin_all ON public.deck_parse_jobs;
DROP POLICY IF EXISTS p_deck_parse_jobs_owner_select ON public.deck_parse_jobs;
DROP POLICY IF EXISTS p_deck_parse_jobs_evaluator_select ON public.deck_parse_jobs;
DROP POLICY IF EXISTS p_deck_parse_jobs_owner_insert ON public.deck_parse_jobs;
DROP POLICY IF EXISTS p_deck_parse_jobs_owner_update ON public.deck_parse_jobs;

CREATE POLICY p_deck_parse_jobs_admin_all
ON public.deck_parse_jobs
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_deck_parse_jobs_owner_select
ON public.deck_parse_jobs
FOR SELECT
USING (public.owns_deck(deck_id));

CREATE POLICY p_deck_parse_jobs_evaluator_select
ON public.deck_parse_jobs
FOR SELECT
USING (public.assigned_to_deck(deck_id));

CREATE POLICY p_deck_parse_jobs_owner_insert
ON public.deck_parse_jobs
FOR INSERT
WITH CHECK (public.can_write_deck_ocr(deck_id));

CREATE POLICY p_deck_parse_jobs_owner_update
ON public.deck_parse_jobs
FOR UPDATE
USING (public.can_write_deck_ocr(deck_id))
WITH CHECK (public.can_write_deck_ocr(deck_id));

DROP POLICY IF EXISTS p_deck_ocr_pages_admin_all ON public.deck_ocr_pages;
DROP POLICY IF EXISTS p_deck_ocr_pages_owner_select ON public.deck_ocr_pages;
DROP POLICY IF EXISTS p_deck_ocr_pages_evaluator_select ON public.deck_ocr_pages;
DROP POLICY IF EXISTS p_deck_ocr_pages_owner_insert ON public.deck_ocr_pages;

CREATE POLICY p_deck_ocr_pages_admin_all
ON public.deck_ocr_pages
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_deck_ocr_pages_owner_select
ON public.deck_ocr_pages
FOR SELECT
USING (public.owns_deck(deck_id));

CREATE POLICY p_deck_ocr_pages_evaluator_select
ON public.deck_ocr_pages
FOR SELECT
USING (public.assigned_to_deck(deck_id));

CREATE POLICY p_deck_ocr_pages_owner_insert
ON public.deck_ocr_pages
FOR INSERT
WITH CHECK (
  public.can_write_deck_ocr(deck_id)
  AND public.ocr_job_matches_deck(job_id, deck_id)
);
