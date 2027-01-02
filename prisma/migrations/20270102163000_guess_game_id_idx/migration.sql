-- Non-transactional migration.
-- This file contains one statement: CREATE INDEX CONCURRENTLY.
-- Prisma sends a multi-statement file as one transaction when its parser falls back,
-- and CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- Do not add SET, BEGIN, COMMIT, or a second statement.
-- A failed concurrent build can leave an invalid index. Drop that index before retrying.
-- The next migration checks that this index is valid.
CREATE INDEX CONCURRENTLY "Guess_gameId_idx" ON "Guess" ("gameId");
