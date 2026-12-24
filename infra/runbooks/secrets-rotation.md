# Runbook: secrets rotation

Inventory: `infra/cloudrun/{api,worker,migrate}.secrets`. A Secret Manager secret has the same name as the env var it feeds, and each project holds one copy (`hunchlabs-staging`, `hunchlabs-prod`). Cloud Run reads `:latest` **when a revision starts**, so a new version takes effect only after a redeploy or a new revision.

Never paste a secret into a terminal history, issue, chat or PR. Read it from a file or stdin, then `shred` or delete the file.

## When

| Trigger | Action |
|---|---|
| Suspected leak (committed, logged, shown on screen, laptop lost, ex-staff with access) | Rotate **now**. Treat it as an incident (`incident-response.md`) |
| Staff offboarding | Rotate everything the person could read within 24 h |
| Scheduled | Every 180 days: `DATABASE_URL`/`DIRECT_URL` password, `SUPABASE_SECRET_KEY`, webhook and hook secrets, provider API keys |
| `ENCRYPTION_KEY` | Only with the re-encryption procedure below (never "just replace") |

## Generic procedure (Cloud Run units)

```bash
P=<project>; NAME=<SECRET_NAME>
# 1. add a new version (from a file or stdin, never as an argument)
gcloud secrets versions add "$NAME" --project "$P" --data-file=/path/to/new-value   # or: --data-file=-
# 2. roll the units that use it (see the *.secrets lists) so new revisions read :latest
#    simplest: re-run "Deploy <env>" for the current SHA; or per unit:
gcloud run services update api --project "$P" --region asia-south1 --update-labels "secret-rotated=$(date +%Y%m%d%H%M)"
gcloud run worker-pools update worker --project "$P" --region asia-south1 --update-labels "secret-rotated=$(date +%Y%m%d%H%M)"
# 3. verify (smoke tests, logs), then revoke the old value at the provider
# 4. disable, and after 7 days destroy, the old version
gcloud secrets versions disable <old-version> --secret "$NAME" --project "$P"
```

If the new value is bad, re-enable the old version, disable the new one and roll the unit again. Old revisions keep the value they started with, so `rollback.md` step 1 also works.

## Secret-specific notes

| Secret | Where else it lives | Zero-downtime order |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Supabase DB password (`prisma` role) | Create a second login role or set a new password (Supabase → Database → Roles) → new versions of both secrets → redeploy migrate/api/worker → drop the old password |
| `SUPABASE_SECRET_KEY` | Supabase → API keys | Create a **new** secret key (several can exist) → secret version → redeploy api + worker → delete the old key in Supabase |
| `SEND_SMS_HOOK_SECRET` | Supabase → Auth → Hooks (Send SMS) | Supabase accepts several `v1,whsec_…` values separated by `\|`. Add the new one in Supabase **and** as a secret version (api must accept both during the switch), redeploy api, then remove the old one from Supabase |
| `MSG91_AUTH_KEY` | MSG91 dashboard | Create a new key → secret version → redeploy api + worker → delete the old key |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile (and the Supabase CAPTCHA setting) | Rotate the widget secret in Cloudflare (it offers a grace period) → update Supabase → secret version → redeploy api |
| `PAYMENT_*`, `KYC_*`, `LOGISTICS_WEBHOOK_SECRET` | Provider dashboards | Webhook secrets: add the new one if the provider supports two, otherwise rotate during a quiet window and replay failed webhooks from the provider (`payment-reconciliation.md`) |
| `RESEND_API_KEY` | Resend | New key → version → redeploy worker → delete the old key |
| `REDIS_URL` | Upstash | Reset the password in Upstash (this breaks old connections at once) → version → redeploy api + worker immediately. Queued jobs survive, because they live in Redis |
| `POSTHOG_API_KEY` | PostHog | Low risk; rotate on schedule |
| `ENCRYPTION_KEY` | nowhere (only Secret Manager) | **Do not overwrite.** Needs key versioning in the app (`ENCRYPTION_KEY` + `ENCRYPTION_KEY_PREVIOUS`, decrypt with both, encrypt with new) plus a re-encryption job. Until the app supports that, rotate only on a confirmed leak, with an engineer and a DB backup |

## Supabase dashboard-only secrets

The Google OAuth client secret, SMTP password (Resend), Turnstile secret and hook secret are configured in Supabase and **mirrored** in Secret Manager (for disaster recovery). If `supabase config push` is enabled, the CI copies come from GitHub Environment secrets (`SUPABASE_AUTH_*`). Rotate in this order: provider → Supabase → mirror (Secret Manager / GitHub secret).

## GitHub and GCP access

- CI has **no long-lived GCP keys** (Workload Identity Federation). Never create service-account JSON keys; an org policy (`iam.disableServiceAccountKeyCreation`) should enforce that.
- `SUPABASE_ACCESS_TOKEN` (GitHub Environment secret): a personal access token. Rotate every 90 days and on offboarding, in Supabase → Account → Access tokens.

## App Hosting secrets

If a `secret:` entry is ever added to `apphosting*.yaml`, set it with `firebase apphosting:secrets:set <name>` and grant it with `firebase apphosting:secrets:grantaccess <name> --backend web`. A new version needs a new App Hosting rollout (re-run the deploy).
