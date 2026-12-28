# Railway configuration migration

Railway stops reading legacy `railway.json` on deployments on January 1, 2027. This partial manages only the existing `web` service in `remix-wordle / production`. It preserves the build and deploy settings from `railway.json`. Existing variables remain unmanaged (including private database/cache URLs and SES secrets); database/cache services, volumes, domains, source, region and sleep settings remain outside this partial's declared settings.

The checked-in file is not applied by deployments. Do not merge assuming production settings have changed. The legacy file is deliberately retained so it continues to override the stale dashboard start command until the migration is ready.

## Cutover (manual, approval required)

1. Install dependencies with the pinned pnpm version and use the latest Railway CLI. Link this checkout explicitly to project `remix-wordle`, environment `production`, service `web`. Confirm the existing service ID is `b5d0cf59-db65-4976-8ee8-1546ac22a0b3`, not a new service.
2. Review the live service and pending changes. Run `railway config partials list` to confirm `service.web` is unowned or owned by `web`; do not transfer ownership or accept unrelated pending changes. Check `railway config migrate status`. No other resource should be in scope.
3. Before cutover, ensure the dashboard-saved build/deploy fields match the table below. Coordinate the change with a deployment window; protect the currently successful deployment. The saved start command previously pointed to a deleted migration script. Do not deploy until the saved values are correct; migrations belong only in pre-deploy, not startup.
4. With explicit approval, run `railway config migrate cutover` and verify its status. It clears the legacy config file pointer where one is set; the root file may already be auto-discovered with no explicit pointer. If the CLI still reports legacy management, stop and resolve it before applying. This step alone does not update saved settings.
5. Run `railway config plan` (without `--show-values`). Confirm absolutely no additions/deletions or unexpected changes to any resource, variables, source, networking, sleep/replicas, or other fields. The only allowed differences are the build/deploy settings below. If any other change appears, stop and resolve it. If no differences appear, a reviewed apply still establishes the partial ownership.
6. Only with separate approval for the reviewed plan, use `railway config apply` interactively. This can trigger deployment changes; verify saved settings, latest deployment, pre-deploy migration and `/health` in the Railway dashboard. Do not run migration manually against production or trigger email delivery. Once the cutover and applied settings are confirmed, remove `railway.json` in a separate PR. Do not remove it beforehand.

| Setting        | Expected value              |
| -------------- | --------------------------- |
| Builder        | Railpack                    |
| Build          | `pnpm build`                |
| Pre-deploy     | `npx prisma migrate deploy` |
| Start          | `pnpm start`                |
| Healthcheck    | `/health`                   |
| Restart policy | On failure, 3 retries       |

[Railway migration docs](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code) · [IaC reference](https://docs.railway.com/infrastructure-as-code/reference)
