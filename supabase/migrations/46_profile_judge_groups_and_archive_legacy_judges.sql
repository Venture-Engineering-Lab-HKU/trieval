-- Profile judge groups use custom_judges owned by an evaluation profile.
-- Legacy system judges are archived so only the 10 Gemini-era official judges remain active.

ALTER TABLE public.custom_judges
  ADD COLUMN IF NOT EXISTS evaluation_profile_id UUID REFERENCES public.evaluation_profiles(profile_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_custom_judges_evaluation_profile
  ON public.custom_judges(evaluation_profile_id, status, display_order);

UPDATE public.judges
SET
  status = 'archived',
  is_default_pool = false,
  persona_type = 'legacy'
WHERE judge_id NOT IN ('J101', 'J102', 'J103', 'J104', 'J105', 'J106', 'J107', 'J108', 'J109', 'J110');

UPDATE public.judges
SET
  status = 'active',
  is_default_pool = true,
  persona_type = 'synthetic'
WHERE judge_id IN ('J101', 'J102', 'J103', 'J104', 'J105', 'J106', 'J107', 'J108', 'J109', 'J110');
