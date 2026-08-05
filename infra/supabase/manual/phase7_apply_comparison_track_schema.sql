-- Phase 7 apply script (manual)
-- Purpose: add track-aware comparison metadata for group-level judge matching.
-- Safety: additive schema only; keeps existing comparison-group flows intact.

BEGIN;

-- 1) Comparison group track
ALTER TABLE public.comparison_groups
  ADD COLUMN IF NOT EXISTS track VARCHAR(20) NOT NULL DEFAULT 'Others';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_comparison_groups_track'
  ) THEN
    ALTER TABLE public.comparison_groups
      ADD CONSTRAINT chk_comparison_groups_track
      CHECK (track IN ('AI', 'Med', 'Others'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_comparison_groups_track_created_at
  ON public.comparison_groups(track, created_at DESC);

-- 2) Judge comparison tracks
ALTER TABLE public.judges
  ADD COLUMN IF NOT EXISTS comparison_tracks TEXT[] NOT NULL DEFAULT ARRAY['Others']::TEXT[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_judges_comparison_tracks_allowed'
  ) THEN
    ALTER TABLE public.judges
      ADD CONSTRAINT chk_judges_comparison_tracks_allowed
      CHECK (
        cardinality(comparison_tracks) >= 1
        AND comparison_tracks <@ ARRAY['AI', 'Med', 'Others']::TEXT[]
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_judges_comparison_tracks
  ON public.judges USING GIN (comparison_tracks);

-- 3) Backfill track tags from existing expertise/traits text for current rows
-- Rule:
--   AI if profile mentions AI/ML keywords
--   Med if profile mentions healthcare/biotech keywords
--   Others if neither AI nor Med was detected
UPDATE public.judges AS j
SET comparison_tracks = inferred.tracks
FROM (
  SELECT
    s.judge_id,
    (
      CASE WHEN s.is_ai THEN ARRAY['AI']::TEXT[] ELSE ARRAY[]::TEXT[] END
      || CASE WHEN s.is_med THEN ARRAY['Med']::TEXT[] ELSE ARRAY[]::TEXT[] END
      || CASE WHEN NOT s.is_ai AND NOT s.is_med THEN ARRAY['Others']::TEXT[] ELSE ARRAY[]::TEXT[] END
    ) AS tracks
  FROM (
    SELECT
      judge_id,
      (
        lower(COALESCE(expertise, '')) ~ '(\\mai\\M|machine learning|\\mml\\M|nlp|computer vision|robotics|automation|deep tech)'
        OR lower(COALESCE(traits::TEXT, '')) ~ '(\\mai\\M|machine learning|\\mml\\M|nlp|computer vision|robotics|automation|deep tech)'
      ) AS is_ai,
      (
        lower(COALESCE(expertise, '')) ~ '(\\mmed\\M|health|healthcare|medtech|biotech|pharma|wellness|life science|digital health)'
        OR lower(COALESCE(traits::TEXT, '')) ~ '(\\mmed\\M|health|healthcare|medtech|biotech|pharma|wellness|life science|digital health)'
      ) AS is_med
    FROM public.judges
  ) AS s
) AS inferred
WHERE j.judge_id = inferred.judge_id
  AND (
    j.comparison_tracks IS NULL
    OR cardinality(j.comparison_tracks) = 0
    OR j.comparison_tracks = ARRAY['Others']::TEXT[]
  );

COMMIT;

-- 4) Post-apply verification
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'comparison_groups'
  AND column_name = 'track';

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'judges'
  AND column_name = 'comparison_tracks';

WITH required AS (
  SELECT unnest(ARRAY['AI', 'Med', 'Others']) AS track
),
counts AS (
  SELECT track, COUNT(DISTINCT judge_id) AS judge_count
  FROM (
    SELECT judge_id, unnest(comparison_tracks) AS track
    FROM public.judges
  ) t
  GROUP BY track
)
SELECT
  required.track,
  COALESCE(counts.judge_count, 0) AS judge_count,
  (COALESCE(counts.judge_count, 0) >= 3) AS meets_minimum
FROM required
LEFT JOIN counts
  ON counts.track = required.track
ORDER BY required.track;
