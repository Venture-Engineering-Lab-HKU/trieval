# Founder submit link (migration 56)

A team can take decks from founders through a public link, without accounts.

- Manager: team Overview → "Founder submit link" → Create submit link. Copy it,
  set optional tracks. Deadline = the team's submission dates (Setup).
  "Turn off link" stops it; creating it again makes a new link (the old one dies).
- Founder: `/submit/<token>` → startup name, name, email, track, one PDF
  (≤ 40 MB). The browser uploads straight to Storage with a one-time signed
  upload URL (Vercel's 4.5 MB body limit never applies). The server checks the
  file, then one database call (`competition_save_entry`, service role only)
  writes the startup (`teams`), the `competition_entries` row (name, email,
  sha-256 of the private replace token) and the deck together, or nothing.
  Then it queues scoring. The founder gets `/submit/<token>?entry=<replace token>`; using it
  adds a new deck version to the same startup. The latest deck ranks.
- Settings: `apps/web/src/lib/workspace/competition/config.ts`.
- Shortlist: team → Leaderboard → "Shortlist top N" (kept in the URL as
  `?top=N`, ties at the line stay in). CSV exports every row with founder
  name and email.
- Owner of founder rows: the team's admin (`cohorts.admin_user_id`, else its creator).

## Release
1. Apply `infra/supabase/migrations/56_competition_submit_link.sql` (the team
   page reads `cohorts.submit_token` / `tracks`).
2. Deploy the web app (needs `SUPABASE_SERVICE_ROLE_KEY` on the server).
3. Check: create a link on a test team, submit a small PDF, see it under
   Leaderboard → Not ranked yet (Scoring), then ranked.

Rollback: `infra/supabase/manual/56_rollback_competition_submit_link.sql`
(deletes founders' names/emails; decks and reports stay).
