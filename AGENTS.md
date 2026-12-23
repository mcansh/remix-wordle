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

`pnpm test` runs `remix test` with Node custom hooks that remap `#app/utils/db.ts`, `bcryptjs`, and Vite asset suffixes (`.css`, `.svg`, `?url`, `?assets=`). `test/built-server.test.ts` runs `pnpm build` with `NODE_ENV=production` before it starts `node ./server.ts`.

## Environment

Required: `SESSION_SECRET`, `DATABASE_URL`, `REDIS_URL`.

Password reset email uses `app/utils/email`. Set `POSTMARK_SERVER_TOKEN` to send through Postmark. Set `EMAIL_FROM` to override the default `noreply@wordle.mcan.sh`. Set `APP_URL` to a fixed origin for reset links. In production, reset links use `APP_URL` when set, otherwise `https://wordle.mcan.sh`. `APP_URL` must be https in production. In development and test, a missing `APP_URL` uses the incoming request origin, and a missing `POSTMARK_SERVER_TOKEN` logs the message through the console transport. Production throws if a reset email is requested without `POSTMARK_SERVER_TOKEN`.

## Remix and Pitlane

This app uses Remix 3.2 and the `pitlane` umbrella. Import Vite and asset helpers from `pitlane/*` so `node_modules/pitlane/INDEX.md` stays the versioned index for the installed release.

Official agent skills:

```sh
npx skills add https://github.com/remix-run/remix --skill remix
npx skills add https://github.com/pitlane-tools/templates --skill pitlane
```

Those install `.agents/skills/remix` and `.agents/skills/pitlane`. Remix contributor skills and Pitlane package-release skills were not added. `node_modules/pitlane/INDEX.md` is the versioned Pitlane index. Repo-local `remix-ui` and `remix-project-layout` stay.

## Lint and format

Oxlint and oxfmt config is copied from [mcan.sh](https://github.com/mcansh/mcan.sh):

- `oxfmt.config.ts`
- `oxlint.config.ts`
- `tools/oxlint/`
- `oxfmt`, `oxlint`, `oxlint-tsgolint`, and `@oxlint/plugins` versions

This repo also keeps `oxlint-plugins/prefer-import-alias-plugin.ts`, ignores `app/generated/**`, and keeps `useTabs: true` so existing Wordle files stay tab-indented. Anti-slop rules and `typescript/no-non-null-assertion` from mcan.sh stay off here. Tests keep Fetch's lowercase header maps, so `remix-headers/canonical-header-name` is off for `*.test.*` files. Middleware values are `context.session`, `context.formData`, `context.auth`, and `context.email` via `RouterTypes` in `app/router.ts`. The CSP nonce stays on `getCspNonce`.
