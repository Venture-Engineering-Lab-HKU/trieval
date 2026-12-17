# Scoring queue

Every AI evaluation (one deck, a multi-deck submission, a re-evaluation, a
retry or a comparison group run) is a row in `evaluation_jobs` that waits with
status `queued` until a worker starts it. Settings live in
`EVALUATION_QUEUE_CONFIG` in
`apps/web/src/lib/evaluation-agent/scoring-config.ts`:

- At most `maxRunning` (5) evaluations run at once, across all servers.
- A failed try is retried after 1 minute, then 5 minutes, up to `maxAttempts`
  (3) tries, unless the error says a retry cannot help (for example a PDF with
  no readable text, or a 4xx client error).
- A running job with no progress for `staleAfterMinutes` (10) was killed (a
  Vercel function stops after 300 s). It is queued again, or failed on its
  last try.

## How work starts

1. An evaluation endpoint creates the job, marks its deck `evaluating` and adds
   a "waiting for a free slot" progress event.
2. The same request starts a worker run after its response (`after()`), so a
   single deck starts at once.
3. Supabase pg_cron calls `public.evaluation_queue_wake()` every minute. Only
   while a queued job is ready (or a running job is stale) it posts to
   `POST /api/evaluations/queue` with the bearer token kept in Supabase Vault.
   That endpoint starts a worker run.

A worker run recovers stale jobs, claims free slots through
`public.evaluation_queue_claim` (an advisory lock makes the limit exact), runs
each job with the normal job runner, starts more jobs during its first
`startNewForSeconds` (60 s), and closes comparison group runs whose jobs have
all ended.

## Setup (once per Supabase project)

1. Apply `infra/supabase/migrations/54_evaluation_queue.sql` before deploying
   the web code that uses it. It adds the queue columns and functions, creates
   the Vault token, enables `pg_cron` and `pg_net`, schedules the wake-up, and
   closes jobs the old runner left `queued`/`running` for over an hour (as
   failed, without re-running them).
2. Point the wake-up at the deployed site:

   ```sql
   select vault.create_secret('https://<site>/api/evaluations/queue', 'evaluation_queue_url');
   ```

   To change it later: `update vault.secrets set secret = '<new url>' where name = 'evaluation_queue_url';`

No Vercel environment variable is needed: the endpoint checks the token
against Vault through the service role.

## Watching it

```sql
-- Waiting, running and failed jobs
select status, count(*), min(created_at) from evaluation_jobs
where status in ('queued', 'running', 'failed') group by status;

-- Jobs waiting for a retry, and why the last try failed
select job_id, attempts, next_attempt_at, last_error from evaluation_jobs
where status = 'queued' and attempts > 0;

-- The last wake-ups and the worker's answers
select start_time, status, return_message from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'trieval-evaluation-queue')
order by start_time desc limit 10;
select created, status_code, content from net._http_response order by created desc limit 10;
```

Rollback: deploy code without the queue first, then run
`infra/supabase/manual/evaluation_queue_rollback.sql`.

Local development: the local server starts its own worker runs after each
queued deck. pg_cron calls the deployed site, so with a shared database the
deployed worker may also pick up jobs queued locally.
