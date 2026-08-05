-- Migration 40: Add first-class image/infographic submission support.
-- This keeps existing PDF/video behavior intact while allowing PNG/JPEG/WEBP
-- infographic files to move through upload, preview, and evaluation flows.

ALTER TABLE public.decks
  DROP CONSTRAINT IF EXISTS chk_decks_content_type;

ALTER TABLE public.decks
  ADD CONSTRAINT chk_decks_content_type
  CHECK (content_type IN ('pdf', 'image', 'video'));

ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS assignment_type VARCHAR(30) NOT NULL DEFAULT 'pitch_deck';

ALTER TABLE public.decks
  DROP CONSTRAINT IF EXISTS chk_decks_assignment_type;

ALTER TABLE public.decks
  ADD CONSTRAINT chk_decks_assignment_type
  CHECK (assignment_type IN ('pitch_deck', 'infographic'));

CREATE INDEX IF NOT EXISTS idx_decks_assignment_type_created_at
  ON public.decks(assignment_type, created_at DESC);

COMMENT ON COLUMN public.decks.content_type IS
  'Uploaded material type: pdf, image, or video.';

COMMENT ON COLUMN public.decks.assignment_type IS
  'Semantic evaluation workflow. pitch_deck is the existing default; infographic is used for course infographic grading.';
