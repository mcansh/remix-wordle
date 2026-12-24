-- Keep the backfill and repair atomic while the previous release can still write.
BEGIN;

ALTER TABLE "Game" ADD COLUMN "day" DATE;

UPDATE "Game"
SET "day" = "createdAt"::date;

CREATE TEMP TABLE game_day_rank ON COMMIT DROP AS
WITH game_guesses AS (
    SELECT
        game.id,
        game."userId",
        game."day",
        game.word,
        game."updatedAt",
        COUNT(guess.id) AS guess_count,
        COALESCE(BOOL_OR(guess.guess = game.word), false) AS has_win
    FROM "Game" AS game
    LEFT JOIN "Guess" AS guess ON guess."gameId" = game.id
    GROUP BY game.id
)
SELECT *,
    ROW_NUMBER() OVER (
        PARTITION BY "userId", "day"
        ORDER BY has_win DESC, guess_count DESC, "updatedAt" DESC, id
    ) AS rank
FROM game_guesses;

CREATE TEMP TABLE games_to_repair (id TEXT PRIMARY KEY) ON COMMIT DROP;

-- Salvage distinct guesses from games with the same answer that can still use them.
WITH candidates AS (
    SELECT DISTINCT ON (keeper.id, moved.guess) keeper.id AS keeper_id, moved.id
    FROM game_day_rank AS loser
    JOIN game_day_rank AS keeper
        ON keeper."userId" = loser."userId"
        AND keeper."day" = loser."day"
        AND keeper.word = loser.word
        AND keeper.rank = 1
    JOIN "Guess" AS moved ON moved."gameId" = loser.id
    WHERE loser.rank > 1
        AND NOT keeper.has_win
        AND keeper.guess_count < 6
        AND NOT EXISTS (
            SELECT 1 FROM "Guess" AS existing
            WHERE existing."gameId" = keeper.id AND existing.guess = moved.guess
        )
    ORDER BY keeper.id, moved.guess, moved."createdAt", moved.id
), moved AS (
    UPDATE "Guess" AS guess
    SET "gameId" = candidates.keeper_id
    FROM candidates
    WHERE guess.id = candidates.id
    RETURNING guess."gameId"
)
INSERT INTO games_to_repair SELECT "gameId" FROM moved ON CONFLICT DO NOTHING;

-- The foreign key cascades to any guesses still attached to the discarded games.
DELETE FROM "Game"
WHERE id IN (SELECT id FROM game_day_rank WHERE rank > 1);

-- Keep up to six guesses, including the winning guess if there is one.
WITH numbered AS (
    SELECT
        guess.id,
        ROW_NUMBER() OVER (
            PARTITION BY guess."gameId"
            ORDER BY (guess.guess = game.word) DESC, guess."createdAt", guess.id
        ) AS position,
        (guess."createdAt", guess.id) > (win."createdAt", win.id) AS after_win
    FROM "Guess" AS guess
    JOIN "Game" AS game ON game.id = guess."gameId"
    LEFT JOIN "Guess" AS win ON win."gameId" = game.id AND win.guess = game.word
), trimmed AS (
    DELETE FROM "Guess" AS guess
    USING numbered
    WHERE guess.id = numbered.id AND (numbered.position > 6 OR numbered.after_win)
    RETURNING guess."gameId"
)
INSERT INTO games_to_repair SELECT "gameId" FROM trimmed ON CONFLICT DO NOTHING;

-- A race can leave a terminal guess list with a stale status even if no guesses changed.
INSERT INTO games_to_repair
SELECT game.id
FROM game_day_rank AS ranked
JOIN "Game" AS game ON game.id = ranked.id
WHERE ranked.rank = 1
    AND (
        (ranked.has_win AND game.status <> 'WON')
        OR (NOT ranked.has_win AND ranked.guess_count >= 6 AND game.status <> 'COMPLETE')
    )
ON CONFLICT DO NOTHING;

WITH repaired AS (
    SELECT game.id, COUNT(guess.id) AS guess_count, BOOL_OR(guess.guess = game.word) AS has_win
    FROM games_to_repair AS target
    JOIN "Game" AS game ON game.id = target.id
    LEFT JOIN "Guess" AS guess ON guess."gameId" = game.id
    GROUP BY game.id
)
UPDATE "Game" AS game
SET status = CASE
    WHEN repaired.has_win THEN 'WON'::"GameStatus"
    WHEN game.status = 'COMPLETE' OR repaired.guess_count >= 6
        OR game."day" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date THEN 'COMPLETE'::"GameStatus"
    WHEN repaired.guess_count = 0 THEN 'EMPTY'::"GameStatus"
    ELSE 'IN_PROGRESS'::"GameStatus"
END
FROM repaired
WHERE game.id = repaired.id;

-- The previous application version omits day when it creates a game.
ALTER TABLE "Game"
    ALTER COLUMN "day" SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
    ALTER COLUMN "day" SET NOT NULL;

CREATE UNIQUE INDEX "Game_userId_day_key" ON "Game"("userId", "day");

COMMIT;
