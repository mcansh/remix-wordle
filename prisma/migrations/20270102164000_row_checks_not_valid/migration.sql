-- Add row checks as NOT VALID so existing rows are not scanned under ACCESS EXCLUSIVE.
-- The next migration reports violating rows and validates these constraints.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "User"
	ADD CONSTRAINT "User_email_normalized"
	CHECK (email = lower(btrim(email)) AND email <> '')
	NOT VALID;

ALTER TABLE "User"
	ADD CONSTRAINT "User_username_trimmed"
	CHECK (
		username = btrim(username, E' \t\n\r\f\x0B')
		AND btrim(username, E' \t\n\r\f\x0B') <> ''
	)
	NOT VALID;

ALTER TABLE "Game"
	ADD CONSTRAINT "Game_word_format"
	CHECK (word ~ '^[a-z]{5}$')
	NOT VALID;

ALTER TABLE "Guess"
	ADD CONSTRAINT "Guess_guess_format"
	CHECK (guess ~ '^[a-z]{5}$')
	NOT VALID;

COMMIT;
