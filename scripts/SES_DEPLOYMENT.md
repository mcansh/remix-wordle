# SES deployment gate

Railway runs `sh ./scripts/predeploy.sh` once for each deployment using the service's
environment variables. The pre-deploy script runs the read-only SES check before
the existing database migration; a nonzero exit stops the deployment. It is not a
health check. `/health` remains a database/homepage check and never sends email or
calls SES.

## 1. Configure the web service

Use the same credentials and settings for password resets and for the gate:

- `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`: both required.
- `AWS_REGION`: default `us-east-1`; this must be the region containing the SES
  identities and configuration set.
- `EMAIL_FROM`: default `wordle@mcan.sh`; use a single bare address.
- `AWS_SES_CONFIGURATION_SET`: must be `wordle-ses` for deployment.
  An empty override remains supported for local transport testing only.
- `EMAIL_REPLY_TO` (optional) and `APP_URL=https://wordle.mcan.sh`.

In addition to the existing `ses:SendEmail` permission, the same AWS principal
needs these read permissions:

- `ses:GetAccount` (account-level; resource `*`).
- `ses:GetEmailIdentity` (configured mailbox and its enclosing domain identities;
  the check falls back from the address to verified domains).
- `ses:GetConfigurationSet` (the `wordle-ses` configuration set in the configured
  account and region).

Grant only the necessary read permissions; the check does not create, verify, or
modify AWS resources. It fails on denied permissions, invalid credentials, missing
or unverified identities, sandbox or disabled account sending, or the wrong,
missing or disabled configuration set. Each preflight has a 15-second deadline.
Throttled read requests use the AWS SDK retry. Error output intentionally excludes
raw AWS responses.

## 2. Read-only verification

From the checked-out revision with the web service's environment already provided:

```sh
pnpm email:preflight
```

This does **not** send any message, use the database, or change SES. The command
uses the actual runtime region and credentials, including the same defaults.
It verifies the configuration set exists and is not disabled; it cannot prove
`ses:SendEmail` authorization, mailbox delivery, or SNS/Sessy ingestion.

## 3. Opt-in delivery smoke test

Only after approval, with the same environment and an external test inbox you
control, explicitly invoke:

```sh
pnpm email:smoke --send-to your-test-inbox@example.com
```

The command first runs the read-only checks. It then sends exactly one test
message via the same send-command builder, credentials, sender, reply-to and
configuration set as the application. It contains no password reset link, token,
or real user data. It reports the SES MessageId upon acceptance; an accepted
message is not proof of delivery. No retries are performed: if the result is
ambiguous, check the inbox and Sessy before retrying.

Confirm the test message arrives and find its delivery event by MessageId in
Sessy (SNS topic `wordle-ses-events`). An SNS configuration set existing alone
does not guarantee successful ingestion.

Finally, before treating the rollout as verified, use an approved disposable
Wordle account tied to an external inbox you control to request a reset on
the deployed revision. Confirm the generic response, receipt and usability of the
reset link, and the matching delivery event in Sessy. Do not copy the reset URL
or token into logs, issue reports or event payloads. The reset link retains
`ses:no-track` and the test must never run automatically or on real users.
