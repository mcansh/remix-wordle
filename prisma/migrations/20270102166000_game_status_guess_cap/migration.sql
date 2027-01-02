-- Enforce the six-guess cap and status consistency with deferred constraint triggers.
-- Past COMPLETE games may have fewer than six guesses, so COMPLETE only requires that the game was not won.
-- Production already has WON games with zero guesses. Those rows stay as stored.
-- This migration does not rewrite them. A WON game that has guesses but no winning guess still stops the deploy.
-- New WON rows, and changes that turn another status into WON, still need a winning guess.
-- An existing WON game with zero guesses may stay in that state. Adding a non-winning guess to it is rejected.
-- CREATE OR REPLACE and DROP TRIGGER IF EXISTS make a retry safe if a previous run stopped after creating objects.
SET lock_timeout = '5s';

DO $$
DECLARE
	violations text;
BEGIN
	SELECT string_agg(id, ', ' ORDER BY id) INTO violations
	FROM (
		SELECT game.id
		FROM "Game" AS game
		LEFT JOIN "Guess" AS guess ON guess."gameId" = game.id
		GROUP BY game.id, game.status, game.word
		HAVING COUNT(guess.id) > 6
			OR (
				game.status = 'WON'
				AND NOT COALESCE(BOOL_OR(guess.guess = game.word), false)
				AND COUNT(guess.id) <> 0
			)
			OR (game.status <> 'WON' AND COALESCE(BOOL_OR(guess.guess = game.word), false))
			OR (game.status = 'EMPTY' AND COUNT(guess.id) <> 0)
			OR (game.status = 'IN_PROGRESS' AND (COUNT(guess.id) < 1 OR COUNT(guess.id) > 5))
		ORDER BY game.id
		LIMIT 20
	) AS rows;

	IF violations IS NOT NULL THEN
		RAISE EXCEPTION
			'game status or guess-cap validation blocked. game ids: %.',
			violations;
	END IF;
END $$;

CREATE OR REPLACE FUNCTION assert_game_guess_state(target_id text) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
	game_status "GameStatus";
	game_word text;
	guess_count integer;
	has_win boolean;
BEGIN
	SELECT status, word INTO game_status, game_word
	FROM "Game"
	WHERE id = target_id
	FOR NO KEY UPDATE;

	IF NOT FOUND THEN
		RETURN;
	END IF;

	SELECT COUNT(*), COALESCE(BOOL_OR(guess = game_word), false)
	INTO guess_count, has_win
	FROM "Guess"
	WHERE "gameId" = target_id;

	IF guess_count > 6 THEN
		RAISE EXCEPTION 'game % has more than six guesses', target_id;
	END IF;

	IF game_status = 'WON' AND NOT has_win THEN
		RAISE EXCEPTION 'game % is WON without a winning guess', target_id;
	END IF;

	IF game_status <> 'WON' AND has_win THEN
		RAISE EXCEPTION 'game % has a winning guess but status is %', target_id, game_status;
	END IF;

	IF game_status = 'EMPTY' AND guess_count <> 0 THEN
		RAISE EXCEPTION 'game % is EMPTY with % guesses', target_id, guess_count;
	END IF;

	IF game_status = 'IN_PROGRESS' AND (guess_count < 1 OR guess_count > 5) THEN
		RAISE EXCEPTION 'game % is IN_PROGRESS with % guesses', target_id, guess_count;
	END IF;
END;
$$;

CREATE OR REPLACE FUNCTION game_guess_state_from_game() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
	guess_count integer;
BEGIN
	IF TG_OP = 'UPDATE' AND OLD.status = 'WON' AND NEW.status = 'WON' THEN
		SELECT COUNT(*) INTO guess_count
		FROM "Guess"
		WHERE "gameId" = NEW.id;

		IF guess_count = 0 THEN
			RETURN NEW;
		END IF;
	END IF;

	PERFORM assert_game_guess_state(NEW.id);
	RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION game_guess_state_from_guess() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		PERFORM assert_game_guess_state(OLD."gameId");
		RETURN OLD;
	END IF;

	PERFORM assert_game_guess_state(NEW."gameId");
	IF TG_OP = 'UPDATE' AND OLD."gameId" IS DISTINCT FROM NEW."gameId" THEN
		PERFORM assert_game_guess_state(OLD."gameId");
	END IF;
	RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "Game_guess_state" ON "Game";
CREATE CONSTRAINT TRIGGER "Game_guess_state"
AFTER INSERT OR UPDATE OF status, word ON "Game"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION game_guess_state_from_game();

DROP TRIGGER IF EXISTS "Guess_guess_state" ON "Guess";
CREATE CONSTRAINT TRIGGER "Guess_guess_state"
AFTER INSERT OR UPDATE OR DELETE ON "Guess"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION game_guess_state_from_guess();

RESET lock_timeout;
