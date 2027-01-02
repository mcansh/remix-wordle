-- Add row checks as NOT VALID so existing rows are not scanned under ACCESS EXCLUSIVE.
-- The next migration reports violating rows and validates these constraints.
-- Each constraint is added only when it is missing, so a retry after a recorded failure is safe.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1
		FROM pg_constraint
		WHERE conname = 'User_email_normalized'
			AND conrelid = '"User"'::regclass
	) THEN
		ALTER TABLE "User"
			ADD CONSTRAINT "User_email_normalized"
			CHECK (email = lower(btrim(email)) AND email <> '')
			NOT VALID;
	END IF;

	IF NOT EXISTS (
		SELECT 1
		FROM pg_constraint
		WHERE conname = 'User_username_trimmed'
			AND conrelid = '"User"'::regclass
	) THEN
		ALTER TABLE "User"
			ADD CONSTRAINT "User_username_trimmed"
			CHECK (
				username = btrim(username, E' \t\n\r\f\x0B')
				AND btrim(username, E' \t\n\r\f\x0B') <> ''
			)
			NOT VALID;
	END IF;

	IF NOT EXISTS (
		SELECT 1
		FROM pg_constraint
		WHERE conname = 'Game_word_format'
			AND conrelid = '"Game"'::regclass
	) THEN
		ALTER TABLE "Game"
			ADD CONSTRAINT "Game_word_format"
			CHECK (word ~ '^[a-z]{5}$')
			NOT VALID;
	END IF;

	IF NOT EXISTS (
		SELECT 1
		FROM pg_constraint
		WHERE conname = 'Guess_guess_format'
			AND conrelid = '"Guess"'::regclass
	) THEN
		ALTER TABLE "Guess"
			ADD CONSTRAINT "Guess_guess_format"
			CHECK (guess ~ '^[a-z]{5}$')
			NOT VALID;
	END IF;
END $$;

COMMIT;
