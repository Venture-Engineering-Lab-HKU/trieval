# Private deck storage

Uploaded decks, videos and audio live in the Supabase buckets `pitch-decks`
(and the unused `pitch-deck`). Migration 55 makes both private.

## How reading works

- `decks.file_url` keeps the canonical `/storage/v1/object/public/...` address as
  the object's identifier. Nothing fetches it directly.
- Server code (scoring, the Jev material reader, OCR, video, growth context)
  signs a link with the service role: `lib/workspace/material-storage-server.ts`.
- Browser views sign under the signed-in person's own Storage RLS:
  `hooks/use-material-url.ts` and `components/submissions/material-link.tsx`.
- Link lifetimes are in `materialAccessConfig` (`lib/workspace/material-storage.ts`):
  10 minutes for views, 5 for server reads, 15 for OCR/external services.

## Release order

1. Deploy the web code. It signs links and works while the buckets are still
   public.
2. Make sure Vercel has `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`.
3. Apply `infra/supabase/migrations/55_private_deck_storage.sql` (needs 52).
   Old public deck links stop working at once.
4. Check: an old `/object/public/pitch-decks/...` link answers 400/404, and one
   deck still scores and opens from its report.

Emergency switch back: `infra/supabase/manual/55_rollback_private_deck_storage.sql`
(buckets public again; the code keeps working).

## Deleting decks after a competition

- Set `cohorts.decks_delete_after` (PUT `/api/cohorts/[id]` with
  `decks_delete_after`, a future time). No screen sets it yet.
- Vercel Cron calls `GET /api/admin/deck-retention` daily at 03:00 UTC with
  `Authorization: Bearer $CRON_SECRET`. A super admin can POST the same route to
  run it now.
- Each run removes the due decks' files (up to 5 batches of 200 decks), then
  marks `decks.material_deleted_at` and clears deck text copies (extracted
  text, OCR pages, parse markdown, video transcripts). Scores, reports and
  judge comments stay. A file still used by a deck outside a due cohort is kept.
- A file that fails to delete leaves its deck unmarked, so the next run retries.

## Security advisor items in migration 55

- Fixed: mutable search_path on two trigger helpers, signed-out access to every
  SECURITY DEFINER function, `usage_period_counters` with RLS and no policy,
  `evaluation_orchestration_jobs` with RLS off.
- Left as intended: "authenticated can execute SECURITY DEFINER" notices. Those
  functions are the RLS checks themselves and caller-checked workspace RPCs.
- Leaked-password protection is a dashboard setting that needs the Pro plan.
