-- Report rows that violate the new checks, then validate.
-- VALIDATE takes SHARE UPDATE EXCLUSIVE and does not block reads or writes.
SET lock_timeout = '5s';

DO $$
DECLARE
	bad_emails text;
	bad_usernames text;
	bad_words text;
	bad_guesses text;
BEGIN
	SELECT string_agg(id, ', ' ORDER BY id) INTO bad_emails
	FROM (
		SELECT id FROM "User"
		WHERE email <> lower(btrim(email)) OR email = ''
		ORDER BY id
		LIMIT 20
	) AS rows;

	SELECT string_agg(id, ', ' ORDER BY id) INTO bad_usernames
	FROM (
		SELECT id FROM "User"
		WHERE username <> btrim(username, E' \t\n\r\f\x0B')
			OR btrim(username, E' \t\n\r\f\x0B') = ''
		ORDER BY id
		LIMIT 20
	) AS rows;

	SELECT string_agg(id, ', ' ORDER BY id) INTO bad_words
	FROM (
		SELECT id FROM "Game"
		WHERE word !~ '^[a-z]{5}$'
		ORDER BY id
		LIMIT 20
	) AS rows;

	SELECT string_agg(id, ', ' ORDER BY id) INTO bad_guesses
	FROM (
		SELECT id FROM "Guess"
		WHERE guess !~ '^[a-z]{5}$'
		ORDER BY id
		LIMIT 20
	) AS rows;

	IF bad_emails IS NOT NULL OR bad_usernames IS NOT NULL OR bad_words IS NOT NULL OR bad_guesses IS NOT NULL THEN
		RAISE EXCEPTION
			'row check validation blocked. email user ids: %. username user ids: %. game ids: %. guess ids: %.',
			COALESCE(bad_emails, 'none'),
			COALESCE(bad_usernames, 'none'),
			COALESCE(bad_words, 'none'),
			COALESCE(bad_guesses, 'none');
	END IF;
END $$;

-- VALIDATE runs after the report. One transaction keeps a later failure from
-- leaving some constraints validated and others not. VALIDATE is safe to repeat.
BEGIN;

ALTER TABLE "User" VALIDATE CONSTRAINT "User_email_normalized";
ALTER TABLE "User" VALIDATE CONSTRAINT "User_username_trimmed";
ALTER TABLE "Game" VALIDATE CONSTRAINT "Game_word_format";
ALTER TABLE "Guess" VALIDATE CONSTRAINT "Guess_guess_format";

COMMIT;

RESET lock_timeout;
