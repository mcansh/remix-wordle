# Railway configuration migration

Railway stops reading legacy `railway.json` on deployments on January 1, 2027. This partial manages only the existing `web` service in `remix-wordle / production`. It preserves the build and deploy settings from current `railway.json`, which match `package.json`: `pnpm build` (`vite build`) and `pnpm start` (`node ./server.ts`). Sleep is explicitly kept on with `deploy.sleepApplication: true`. Without that field, applying the config would clear the live idle-sleep setting. Existing variables remain unmanaged (including private database/cache URLs and SES secrets); database/cache services, volumes, domains, source, and region remain outside this partial's declared settings.

The checked-in file is not applied by deployments. Do not merge assuming production settings have changed. The legacy file is deliberately retained so it continues to override the stale dashboard start command until the migration is ready. That saved dashboard start command still points to `./scripts/start_with_migrations.sh`, which is not in the repository.

## Cutover (manual, approval required)

1. Install dependencies with the pinned pnpm version and use the latest Railway CLI. Link this checkout explicitly to project `remix-wordle`, environment `production`, service `web`. Confirm the existing service ID is `b5d0cf59-db65-4976-8ee8-1546ac22a0b3`, not a new service.
2. Review the live service and pending changes. Run `railway config partials list` to confirm `service.web` is unowned or owned by `web`; do not transfer ownership or accept unrelated pending changes. Check `railway config migrate status`. No other resource should be in scope.
3. Before cutover, ensure the dashboard-saved build/deploy fields match the table below. Coordinate the change with a deployment window; protect the currently successful deployment. The saved start command still points to `./scripts/start_with_migrations.sh`, which no longer exists. Set start to `pnpm start` and keep migrations only in pre-deploy. Do not deploy until the saved values are correct.
4. With explicit approval, run `railway config migrate cutover` and verify its status. It clears the legacy config file pointer where one is set; the root file may already be auto-discovered with no explicit pointer. If the CLI still reports legacy management, stop and resolve it before applying. This step alone does not update saved settings.
5. Run `railway config plan --out /path/to/railway-plan.json` (without `--show-values`) using a private path outside the checkout. Review the displayed plan. The only allowed differences are the build/deploy settings below. Sleep must stay enabled. If the plan shows additions, deletions, or changes to variables, source, networking, replicas, or any other fields, stop and resolve them.
6. Only with separate approval for the reviewed plan, run `railway config apply --plan /path/to/railway-plan.json` interactively. This can trigger deployment changes. Use the same saved plan even if it shows zero setting changes. The saved plan carries the ownership claim for an unowned service. If Railway rejects the plan because the environment or `.railway/` tree changed, save a fresh plan and repeat the review and approval.
7. Run `railway config partials list` and confirm that partial `web` owns `service.web`. Verify the saved settings, latest deployment, pre-deploy migration and `/health` in the Railway dashboard. Do not run migration manually against production or trigger email delivery. Remove `railway.json` in a separate PR only after confirming cutover, ownership and the applied settings.

| Setting        | Expected value                     |
| -------------- | ---------------------------------- |
| Builder        | Railpack                           |
| Build          | `pnpm build` (`vite build`)        |
| Pre-deploy     | `npx prisma migrate deploy`        |
| Start          | `pnpm start` (`node ./server.ts`)  |
| Healthcheck    | `/health`                          |
| Restart policy | On failure, 3 retries              |
| Sleep          | Enabled (`sleepApplication: true`) |

[Railway migration docs](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code) · [IaC reference](https://docs.railway.com/infrastructure-as-code/reference)
