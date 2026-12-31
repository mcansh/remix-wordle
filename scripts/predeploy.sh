#!/bin/sh

set -e
npm run email:preflight
npx prisma migrate deploy
