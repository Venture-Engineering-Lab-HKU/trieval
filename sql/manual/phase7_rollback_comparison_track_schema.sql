-- Phase 7 rollback script (manual)
-- Purpose: disable track-aware comparison metadata while preserving historical data.

BEGIN;

DROP INDEX IF EXISTS public.idx_judges_comparison_tracks;
DROP INDEX IF EXISTS public.idx_comparison_groups_track_created_at;

ALTER TABLE public.judges
  DROP CONSTRAINT IF EXISTS chk_judges_comparison_tracks_allowed;

ALTER TABLE public.comparison_groups
  DROP CONSTRAINT IF EXISTS chk_comparison_groups_track;

COMMIT;
