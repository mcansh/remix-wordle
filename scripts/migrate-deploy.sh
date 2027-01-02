#!/bin/sh
set -eu

# Bound lock waits for migrate deploy. Concurrent index files are single-statement
# and can fail if this timeout fires; retry only after dropping an invalid index.
export PGOPTIONS="-c lock_timeout=5s${PGOPTIONS:+ ${PGOPTIONS}}"

exec npx prisma migrate deploy "$@"
