#!/bin/sh
set -eu

# Bound lock waits for migrate deploy. Prisma ignores PGOPTIONS, so the timeout
# goes on the connection URL. Concurrent index files are single-statement and can
# fail if this timeout fires; retry only after dropping an invalid index.
DATABASE_URL="$(node --input-type=module -e '
const url = new URL(process.env.DATABASE_URL)
const current = url.searchParams.get("options")
const timeout = "-c lock_timeout=5s"
url.searchParams.set("options", current ? `${current} ${timeout}` : timeout)
process.stdout.write(url.href)
')"
export DATABASE_URL

exec npx prisma migrate deploy "$@"
