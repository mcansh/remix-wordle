-- Normalize email and username on write so the previous app release cannot store
-- mixed-case or padded identities after the backfill and before the new release starts.
-- CREATE OR REPLACE and DROP TRIGGER IF EXISTS make a retry safe.
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION normalize_user_identity() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	NEW.email = lower(btrim(NEW.email));
	NEW.username = btrim(NEW.username, E' \t\n\r\f\x0B');
	RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "User_normalize_identity" ON "User";
CREATE TRIGGER "User_normalize_identity"
BEFORE INSERT OR UPDATE OF email, username ON "User"
FOR EACH ROW
EXECUTE FUNCTION normalize_user_identity();

RESET lock_timeout;
