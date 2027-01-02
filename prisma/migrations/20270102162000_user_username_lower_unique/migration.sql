-- Non-transactional migration.
-- This file contains one statement: CREATE UNIQUE INDEX CONCURRENTLY.
-- Prisma sends a multi-statement file as one transaction when its parser falls back,
-- and CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- Do not add SET, BEGIN, COMMIT, or a second statement.
-- IF NOT EXISTS lets a retry succeed when the index is already valid.
-- A failed concurrent build can leave an invalid index. Drop that index before retrying.
-- The next migration checks that this index is valid.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "User_username_lower_key" ON "User" (lower(username));
