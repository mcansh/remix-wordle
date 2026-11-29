-- One game per user per UTC day. Existing duplicate rows are merged onto the
-- game that already has the most guesses so this unique index can be created.

ALTER TABLE "Game" ADD COLUMN "day" DATE;

UPDATE "Game"
SET "day" = ("createdAt" AT TIME ZONE 'UTC')::date;

CREATE TEMP TABLE "game_day_rank" AS
SELECT
    id,
    "userId",
    "day",
    ROW_NUMBER() OVER (
        PARTITION BY "userId", "day"
        ORDER BY (
            SELECT COUNT(*) FROM "Guess" WHERE "Guess"."gameId" = "Game".id
        ) DESC,
        "updatedAt" DESC,
        id ASC
    ) AS rank
FROM "Game";

UPDATE "Guess" AS moved
SET "gameId" = keeper.id
FROM "game_day_rank" AS loser
JOIN "game_day_rank" AS keeper
    ON keeper."userId" = loser."userId"
    AND keeper."day" = loser."day"
    AND keeper.rank = 1
WHERE moved."gameId" = loser.id
    AND loser.rank > 1
    AND NOT EXISTS (
        SELECT 1
        FROM "Guess" AS existing
        WHERE existing."gameId" = keeper.id
            AND existing.guess = moved.guess
    );

DELETE FROM "Guess"
WHERE "gameId" IN (SELECT id FROM "game_day_rank" WHERE rank > 1);

DELETE FROM "Game"
WHERE id IN (SELECT id FROM "game_day_rank" WHERE rank > 1);

WITH numbered AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            PARTITION BY "gameId"
            ORDER BY "createdAt" ASC, id ASC
        ) AS position
    FROM "Guess"
)
DELETE FROM "Guess"
WHERE id IN (SELECT id FROM numbered WHERE position > 6);

UPDATE "Game" AS game
SET status = CASE
    WHEN EXISTS (
        SELECT 1
        FROM "Guess"
        WHERE "Guess"."gameId" = game.id
            AND "Guess".guess = game.word
    ) THEN 'WON'::"GameStatus"
    WHEN (SELECT COUNT(*) FROM "Guess" WHERE "Guess"."gameId" = game.id) >= 6 THEN 'COMPLETE'::"GameStatus"
    WHEN (SELECT COUNT(*) FROM "Guess" WHERE "Guess"."gameId" = game.id) = 0 THEN 'EMPTY'::"GameStatus"
    ELSE 'IN_PROGRESS'::"GameStatus"
END;

ALTER TABLE "Game" ALTER COLUMN "day" SET NOT NULL;

CREATE UNIQUE INDEX "Game_userId_day_key" ON "Game"("userId", "day");
