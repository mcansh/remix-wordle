# Remix Wordle agent guide

## Commands

```sh
pnpm install
pnpm dev
pnpm build
pnpm preview
pnpm start
pnpm test
pnpm test:e2e
pnpm typecheck
pnpm format
pnpm lint
pnpm check
```

`pnpm check` is `oxfmt --check && oxlint && tsc --noEmit`. `pnpm lint` is `oxlint --fix`. `pnpm format` is `oxfmt`. Do not use `vp check`, `vp fmt`, `vp lint`, `vp test`, or `vp build`. This repo no longer uses Vite+ for those jobs.

`pnpm db:migrate` loads `.env` when `DATABASE_URL` is not already set, then runs `prisma migrate deploy` with `lock_timeout=5s` on the connection URL, because Prisma ignores `PGOPTIONS`. `pnpm db:find-duplicates` lists email and username case duplicates without writing. Run the finder against production before merging identity migrations. Concurrent index migrations are separate files and must stay free of `BEGIN`/`COMMIT`. Those files use `IF NOT EXISTS` so a retry succeeds when the index is already valid. Drop an invalid index before retrying a failed concurrent build.

`20270102166000_game_status_guess_cap` leaves existing `WON` games that have zero guesses unchanged. It still stops when a `WON` game has guesses but no winning guess. The game trigger rejects a new `WON` row, and a status change to `WON`, unless a winning guess exists. An existing `WON` game with zero guesses may stay in that state. History shows `none recorded` for that win, and the game summary says the guesses were not recorded.

Identity backfill writes run in one transaction after the duplicate check. Row-check adds and validates are transactional. Trigger migrations use `CREATE OR REPLACE` and `DROP TRIGGER IF EXISTS` so a retry can finish. If a migration fails, mark it rolled back with `prisma migrate resolve --rolled-back <name>` before running `pnpm db:migrate` again.

`pnpm test` runs `NODE_COMPAT=1 remix test`. Compatibility mode keeps Nub from installing its own module hooks so `test/setup.ts` can register Node hooks that remap `#app/utils/db.ts`, `bcryptjs`, and Vite asset suffixes (`.css`, `.svg`, `?url`, `?assets=`). `test/built-server.test.ts` runs `pnpm build` with `NODE_ENV=production` before it starts `node ./server.ts`.

## Environment

Required: `SESSION_SECRET`, `DATABASE_URL`, `REDIS_URL`.

Password reset email uses `app/utils/email`. Set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` to send through Amazon SES. `AWS_REGION` defaults to `us-east-1`. `AWS_SES_CONFIGURATION_SET` defaults to `wordle-ses` so sends, deliveries, bounces, and complaints publish through SNS `wordle-ses-events` to Sessy at `https://sessy.mcan.sh`. Set `AWS_SES_CONFIGURATION_SET` to an empty string to omit `ConfigurationSetName`. Set `EMAIL_FROM` to override the default `wordle@mcan.sh`. Set `EMAIL_REPLY_TO` to add SES `ReplyToAddresses`. Set `APP_URL` to a fixed origin for reset links. In production, reset links use `APP_URL` when set, otherwise `https://wordle.mcan.sh`. `APP_URL` must be https in production. In development and test, a missing `APP_URL` uses the incoming request origin, and missing AWS credentials log the message through the console transport. Production throws if a reset email is requested without `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.

## Remix and Pitlane

This app uses Remix 3.5 and the `pitlane` umbrella. Import Vite and asset helpers from `pitlane/*` so `node_modules/pitlane/INDEX.md` stays the versioned index for the installed release.

Official agent skills:

```sh
npx skills add https://github.com/remix-run/remix --skill remix
npx skills add https://github.com/pitlane-tools/templates --skill pitlane
```

Those install `.agents/skills/remix` and `.agents/skills/pitlane`. Remix contributor skills and Pitlane package-release skills were not added. `node_modules/pitlane/INDEX.md` is the versioned Pitlane index. Repo-local `remix-project-layout` stays.

## Lint and format

Oxlint and oxfmt config is copied from [mcan.sh](https://github.com/mcansh/mcan.sh):

- `oxfmt.config.ts`
- `oxlint.config.ts`
- `tools/oxlint/`
- `oxfmt`, `oxlint`, `oxlint-tsgolint`, and `@oxlint/plugins` versions

This repo also keeps `oxlint-plugins/prefer-import-alias-plugin.ts`, ignores `app/generated/**`, and keeps `useTabs: true` so existing Wordle files stay tab-indented. Anti-slop rules and `typescript/no-non-null-assertion` from mcan.sh stay off here. Tests keep Fetch's lowercase header maps, so `remix-headers/canonical-header-name` is off for `*.test.*` files. Middleware values are `context.session`, `context.formData`, `context.auth`, and `context.email` via `RouterTypes` in `app/router.ts`. The CSP nonce stays on `getCspNonce`.
