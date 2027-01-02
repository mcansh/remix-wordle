-- Backfill lowercase emails and trimmed usernames.
-- Case-duplicate accounts are left untouched. This migration fails if any exist.
-- Run scripts/find-email-case-duplicates.ts before deploy.
SET lock_timeout = '5s';

DO $$
DECLARE
	email_dupes integer;
	username_dupes integer;
	blank_usernames integer;
	trim_collisions integer;
BEGIN
	SELECT COUNT(*) INTO email_dupes
	FROM (
		SELECT lower(btrim(email))
		FROM "User"
		GROUP BY lower(btrim(email))
		HAVING COUNT(*) > 1
	) AS duplicates;

	SELECT COUNT(*) INTO username_dupes
	FROM (
		SELECT lower(btrim(username, E' \t\n\r\f\x0B'))
		FROM "User"
		GROUP BY lower(btrim(username, E' \t\n\r\f\x0B'))
		HAVING COUNT(*) > 1
	) AS duplicates;

	SELECT COUNT(*) INTO blank_usernames
	FROM "User"
	WHERE btrim(username, E' \t\n\r\f\x0B') = '';

	SELECT COUNT(*) INTO trim_collisions
	FROM (
		SELECT btrim(username, E' \t\n\r\f\x0B')
		FROM "User"
		GROUP BY btrim(username, E' \t\n\r\f\x0B')
		HAVING COUNT(*) > 1
	) AS duplicates;

	IF email_dupes > 0 OR username_dupes > 0 OR blank_usernames > 0 OR trim_collisions > 0 THEN
		RAISE EXCEPTION
			'identity backfill blocked: % email case-duplicate group(s), % username case-duplicate group(s), % blank username(s), % username trim collision(s). No rows were changed. Run scripts/find-email-case-duplicates.ts and resolve the accounts without deleting or merging them automatically.',
			email_dupes,
			username_dupes,
			blank_usernames,
			trim_collisions;
	END IF;
END $$;

-- The duplicate check above raises before any write. These updates run in one
-- transaction so a failure cannot leave emails lowercased and usernames unchanged.
BEGIN;

UPDATE "User"
SET email = lower(btrim(email))
WHERE email <> lower(btrim(email));

UPDATE "User"
SET username = btrim(username, E' \t\n\r\f\x0B')
WHERE username <> btrim(username, E' \t\n\r\f\x0B');

COMMIT;

RESET lock_timeout;
