BEGIN;

ALTER TABLE judges ADD COLUMN new_judge_id VARCHAR(10);
ALTER TABLE assignments ADD COLUMN new_judge_id VARCHAR(10);

WITH corrected_ids (name, correct_judge_id) AS (
  VALUES
    ('Sarah Chen', 'J1'),
    ('Emma Watson', 'J2'),
    ('James Wilson', 'J3'),
    ('David Park', 'J4'),
    ('Jessica Brown', 'J5'),
    ('Chris Taylor', 'J6'),
    ('Laura White', 'J7'),
    ('Ryan Murphy', 'J8'),
    ('Anna Patel', 'J9'),
    ('Matt Cooper', 'J10'),
    ('David Kim', 'J11'),
    ('Michael Rodriguez', 'J12'),
    ('Kevin Lee', 'J13'),
    ('Amanda Foster', 'J14'),
    ('Daniel Smith', 'J15'),
    ('Nicole Davis', 'J16'),
    ('Tom Anderson', 'J17'),
    ('Grace Liu', 'J18'),
    ('Jake Robinson', 'J19'),
    ('Lily Turner', 'J20'),
    ('Lisa Thompson', 'J21'),
    ('Alex Kumar', 'J22'),
    ('Rachel Green', 'J23'),
    ('Robert Chang', 'J24'),
    ('Sophie Martin', 'J25'),
    ('Mark Johnson', 'J26'),
    ('Helen Clarke', 'J27'),
    ('Ben Mitchell', 'J28'),
    ('Zoe Adams', 'J29'),
    ('Oscar Hill', 'J30')
)
UPDATE judges AS j
SET new_judge_id = c.correct_judge_id
FROM corrected_ids AS c
WHERE j.name = c.name;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM judges WHERE new_judge_id IS NULL) THEN
    RAISE EXCEPTION 'Failed to backfill new_judge_id for all judges';
  END IF;
END $$;

UPDATE assignments AS a
SET new_judge_id = j.new_judge_id
FROM judges AS j
WHERE a.judge_id = j.judge_id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM assignments WHERE new_judge_id IS NULL) THEN
    RAISE EXCEPTION 'Failed to backfill new_judge_id for all assignments';
  END IF;
END $$;

ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_judge_id_fkey;
ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_deck_id_judge_id_key;
ALTER TABLE judges DROP CONSTRAINT IF EXISTS judges_pkey;

ALTER TABLE judges ALTER COLUMN new_judge_id SET NOT NULL;
ALTER TABLE assignments ALTER COLUMN new_judge_id SET NOT NULL;

ALTER TABLE judges RENAME COLUMN judge_id TO judge_id_old;
ALTER TABLE judges RENAME COLUMN new_judge_id TO judge_id;

ALTER TABLE assignments RENAME COLUMN judge_id TO judge_id_old;
ALTER TABLE assignments RENAME COLUMN new_judge_id TO judge_id;

ALTER TABLE judges ADD CONSTRAINT judges_pkey PRIMARY KEY (judge_id);
ALTER TABLE assignments ADD CONSTRAINT assignments_judge_id_fkey FOREIGN KEY (judge_id) REFERENCES judges(judge_id);
ALTER TABLE assignments ADD CONSTRAINT assignments_deck_id_judge_id_key UNIQUE (deck_id, judge_id);

ALTER TABLE judges DROP COLUMN judge_id_old;
ALTER TABLE assignments DROP COLUMN judge_id_old;

COMMIT;
