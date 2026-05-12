-- Migration 36: Allow cohort members to SELECT their own cohort
-- Without this policy entrepreneurs cannot see cohort rows via the !inner join
-- in cohort_members queries, so team-contexts returns an empty list.

DROP POLICY IF EXISTS p_cohorts_member_select ON public.cohorts;
CREATE POLICY p_cohorts_member_select
  ON public.cohorts FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.cohort_members
      WHERE cohort_members.cohort_id = cohorts.cohort_id
        AND cohort_members.user_id = auth.uid()
    )
  );
