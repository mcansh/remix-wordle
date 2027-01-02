SET lock_timeout = '5s';

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1
		FROM pg_index AS idx
		JOIN pg_class AS cls ON cls.oid = idx.indexrelid
		WHERE cls.relname = 'User_email_lower_key'
			AND idx.indisunique
			AND idx.indisvalid
	) THEN
		RAISE EXCEPTION 'User_email_lower_key is missing or invalid';
	END IF;

	IF NOT EXISTS (
		SELECT 1
		FROM pg_index AS idx
		JOIN pg_class AS cls ON cls.oid = idx.indexrelid
		WHERE cls.relname = 'User_username_lower_key'
			AND idx.indisunique
			AND idx.indisvalid
	) THEN
		RAISE EXCEPTION 'User_username_lower_key is missing or invalid';
	END IF;

	IF NOT EXISTS (
		SELECT 1
		FROM pg_index AS idx
		JOIN pg_class AS cls ON cls.oid = idx.indexrelid
		WHERE cls.relname = 'Guess_gameId_idx'
			AND idx.indisvalid
	) THEN
		RAISE EXCEPTION 'Guess_gameId_idx is missing or invalid';
	END IF;
END $$;

RESET lock_timeout;
