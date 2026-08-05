-- Add customer-facing branch metadata to deck records.
-- Existing deck rows become branches under their team/submission, preserving all files,
-- assignments, evaluations, and comparison group links.
ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS branch_name TEXT,
  ADD COLUMN IF NOT EXISTS branch_notes TEXT,
  ADD COLUMN IF NOT EXISTS branch_order INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS branch_created_from_deck_id UUID REFERENCES public.decks(deck_id);

WITH ordered_decks AS (
  SELECT
    deck_id,
    row_number() OVER (
      PARTITION BY team_id
      ORDER BY created_at ASC, deck_id ASC
    ) AS row_index
  FROM public.decks
)
UPDATE public.decks AS decks
SET
  branch_order = ordered_decks.row_index,
  branch_name = COALESCE(
    decks.branch_name,
    CASE
      WHEN ordered_decks.row_index = 1 THEN 'Main branch'
      ELSE 'Branch ' || ordered_decks.row_index::text
    END
  )
FROM ordered_decks
WHERE decks.deck_id = ordered_decks.deck_id;

ALTER TABLE public.decks
  ALTER COLUMN branch_name SET DEFAULT 'Main branch';

UPDATE public.decks
SET branch_name = 'Main branch'
WHERE branch_name IS NULL OR btrim(branch_name) = '';

ALTER TABLE public.decks
  ALTER COLUMN branch_name SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_decks_team_branch_order
  ON public.decks(team_id, branch_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_decks_branch_created_from
  ON public.decks(branch_created_from_deck_id);
