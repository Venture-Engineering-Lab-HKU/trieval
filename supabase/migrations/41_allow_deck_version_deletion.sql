-- Migration 41: Allow authorized users to delete deck versions safely.
-- This lets the app remove an accidental version with the normal user-scoped
-- Supabase client instead of using the service-role key in the API route.

-- If a version is deleted, later versions that pointed to it should stay valid.
ALTER TABLE public.decks
  DROP CONSTRAINT IF EXISTS decks_branch_created_from_deck_id_fkey;

ALTER TABLE public.decks
  ADD CONSTRAINT decks_branch_created_from_deck_id_fkey
  FOREIGN KEY (branch_created_from_deck_id)
  REFERENCES public.decks(deck_id)
  ON DELETE SET NULL;

-- Agent evaluation tables should clean themselves up when their deck/job/report
-- is removed. Older migrations created these references without cascade rules.
ALTER TABLE public.evaluation_evidence
  DROP CONSTRAINT IF EXISTS evaluation_evidence_job_id_fkey,
  DROP CONSTRAINT IF EXISTS evaluation_evidence_deck_id_fkey;

ALTER TABLE public.evaluation_evidence
  ADD CONSTRAINT evaluation_evidence_job_id_fkey
  FOREIGN KEY (job_id)
  REFERENCES public.evaluation_jobs(job_id)
  ON DELETE CASCADE,
  ADD CONSTRAINT evaluation_evidence_deck_id_fkey
  FOREIGN KEY (deck_id)
  REFERENCES public.decks(deck_id)
  ON DELETE CASCADE;

ALTER TABLE public.evaluation_job_events
  DROP CONSTRAINT IF EXISTS evaluation_job_events_job_id_fkey;

ALTER TABLE public.evaluation_job_events
  ADD CONSTRAINT evaluation_job_events_job_id_fkey
  FOREIGN KEY (job_id)
  REFERENCES public.evaluation_jobs(job_id)
  ON DELETE CASCADE;

ALTER TABLE public.evaluation_reports
  DROP CONSTRAINT IF EXISTS evaluation_reports_job_id_fkey,
  DROP CONSTRAINT IF EXISTS evaluation_reports_deck_id_fkey;

ALTER TABLE public.evaluation_reports
  ADD CONSTRAINT evaluation_reports_job_id_fkey
  FOREIGN KEY (job_id)
  REFERENCES public.evaluation_jobs(job_id)
  ON DELETE CASCADE,
  ADD CONSTRAINT evaluation_reports_deck_id_fkey
  FOREIGN KEY (deck_id)
  REFERENCES public.decks(deck_id)
  ON DELETE CASCADE;

ALTER TABLE public.reviewer_evaluations
  DROP CONSTRAINT IF EXISTS reviewer_evaluations_report_id_fkey,
  DROP CONSTRAINT IF EXISTS reviewer_evaluations_job_id_fkey;

ALTER TABLE public.reviewer_evaluations
  ADD CONSTRAINT reviewer_evaluations_report_id_fkey
  FOREIGN KEY (report_id)
  REFERENCES public.evaluation_reports(report_id)
  ON DELETE CASCADE,
  ADD CONSTRAINT reviewer_evaluations_job_id_fkey
  FOREIGN KEY (job_id)
  REFERENCES public.evaluation_jobs(job_id)
  ON DELETE CASCADE;

ALTER TABLE public.evaluation_jobs
  DROP CONSTRAINT IF EXISTS evaluation_jobs_deck_id_fkey;

ALTER TABLE public.evaluation_jobs
  ADD CONSTRAINT evaluation_jobs_deck_id_fkey
  FOREIGN KEY (deck_id)
  REFERENCES public.decks(deck_id)
  ON DELETE CASCADE;

-- Entrepreneurs can delete their own non-running uploaded versions.
DROP POLICY IF EXISTS p_decks_owner_delete ON public.decks;
CREATE POLICY p_decks_owner_delete
  ON public.decks FOR DELETE
  USING (
    submitted_by_user_id = auth.uid()
    AND status <> 'evaluating'
  );

-- Team admins can delete non-running versions inside teams they administer.
DROP POLICY IF EXISTS p_decks_cohort_admin_delete ON public.decks;
CREATE POLICY p_decks_cohort_admin_delete
  ON public.decks FOR DELETE
  USING (
    public.is_team_admin()
    AND cohort_id IS NOT NULL
    AND public.is_cohort_admin(cohort_id)
    AND status <> 'evaluating'
  );
