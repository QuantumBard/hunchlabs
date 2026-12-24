# HunchLabs infrastructure

How the hosted environments are built and deployed. The design and its reasons are in `docs/plans/01-identity-auth-platform.md` §10; this file is the **how-to**. Day-2 operations are in `infra/runbooks/`.

```
browser ──► <domain>, admin.<domain> ──► Firebase App Hosting  web / admin      (asia-southeast1)
        └─► api.<domain> ──► Firebase Hosting site "api" ──rewrite **──► Cloud Run service api (asia-south1)
Supabase Send SMS hook, payment/KYC/logistics webhooks ──► https://api-<project-number>.asia-south1.run.app (direct)
Cloud Run api / worker pool / migrate job ──► Supabase Postgres (ap-south-1, pooler) + Upstash Redis
```

| Path | What |
|---|---|
| `firebase.json`, `.firebaserc` | App Hosting backends `web`/`admin` (source deploy) and the `api` Hosting site. `.firebaserc` holds placeholders and CI rewrites it per environment |
| `apps/{web,admin}/apphosting*.yaml` | App Hosting run config and env per environment (`apphosting.<env>.yaml` is picked by the backend's environment name) |
| `infra/deployment/Dockerfile.api` | Targets `runtime` (api image, default) and `migrate` (Prisma migrate job image) |
| `infra/deployment/Dockerfile.worker` | Worker image |
| `infra/cloudrun/*.secrets`, `*.vars` | Which Secret Manager secrets and plain env vars each Cloud Run unit gets |
| `infra/scripts/` | `cloudrun-deploy.sh`, `promote-images.sh`, `smoke.sh`, `bootstrap-gcp.sh`, `bootstrap-monitoring.sh`, helpers |
| `infra/ci/` | CI checks: drift, DB security, App Hosting config lint, image sanity |
| `infra/monitoring/` | Alert policies (SMS spend, hook errors, uptime) |
| `.github/workflows/` | `ci.yml`, `deploy-staging.yml`, `deploy-production.yml` |

## Environments and names

| | staging | production |
|---|---|---|
| Firebase/GCP project | e.g. `hunchlabs-staging` | e.g. `hunchlabs-prod` (Firebase environment type **Production**) |
| Supabase project | `hunchlabs-staging` (ap-south-1) | `hunchlabs-prod` (ap-south-1) |
| Web / admin / api | `staging.<domain>`, `admin.staging.<domain>`, `api.staging.<domain>` | `<domain>`, `admin.<domain>`, `api.<domain>` |
| GitHub Environment | `staging` | `production` (required reviewers) |
| Cloud Run (asia-south1) | `api` (min 0), `worker` pool (1), job `migrate` | `api` (min 1), `worker` pool (1), job `migrate` |

Service names, regions and accounts can be changed with GitHub variables (below), but the defaults are assumed everywhere, including `firebase.json` (`serviceId: api`, `asia-south1`).

---

## First deploy, step by step

Do staging end to end first, then repeat for production. You need: owner on a GCP billing account, a Supabase org (Pro), a GitHub repo admin, a Cloudflare zone for `<domain>`, MSG91 (with DLT), Resend, Upstash and Cloudflare Turnstile accounts. Tools: `gcloud`, `firebase-tools` ≥ 16, `supabase` CLI, `jq`.

### 1. Create the Firebase/GCP project

1. Firebase console → Add project (for example `hunchlabs-staging`). Google Analytics is not needed.
2. Upgrade to **Blaze** and link the billing account. App Hosting, Cloud Run and Secret Manager need it.
3. Production only: Project settings → General → **Environment type: Production**.
4. Note the **project ID** and **project number** (`gcloud projects describe <id> --format 'value(projectNumber)'`).
5. Optional (recommended): an org policy `iam.disableServiceAccountKeyCreation`. CI uses Workload Identity Federation and never needs keys.

### 2. Bootstrap GCP resources

```bash
gcloud auth login            # a human owner, never CI
ENV_NAME=staging GCP_PROJECT_ID=<id> GITHUB_REPOSITORY=<owner>/<repo> bash infra/scripts/bootstrap-gcp.sh          # dry run: read it
APPLY=1 ENV_NAME=staging GCP_PROJECT_ID=<id> GITHUB_REPOSITORY=<owner>/<repo> bash infra/scripts/bootstrap-gcp.sh
# production also passes STAGING_PROJECT_ID=<staging id> (lets prod read staging images for promotion)
```

It does this (all in **asia-south1** unless noted):

- Enables the APIs: Cloud Run, Artifact Registry, Secret Manager, IAM/STS, Firebase, App Hosting, Hosting, Logging, Monitoring, Budgets.
- Creates the Artifact Registry repo `hunchlabs` (Docker, **immutable tags**, cleanup keeps 30 versions and deletes those older than 90 days).
- Creates service accounts `github-deployer`, `api-runtime`, `worker-runtime` and `migrate-runtime`, with least-privilege bindings. Each runtime SA can read **only its own** secrets.
- Creates the Secret Manager secrets (no values; user-managed replication in asia-south1) for every name in `infra/cloudrun/*.secrets`.
- Sets up Workload Identity pool `github` and provider `github`. The condition is `repository == <owner>/<repo> && environment == <env>`, so only jobs running in that GitHub Environment can impersonate the deployer.
- Creates log bucket `hunchlabs-logs` (asia-south1, **400 days**) and a sink for `resource.type=~"^cloud_run_"` (api, worker, migrate and App Hosting). Plan §8.2 covers retention (CERT-In, DPDP).

It prints the values for the GitHub variables at the end.

### 3. Supabase project (Plan §10.4)

In the Supabase org (Pro): create the project, region **ap-south-1 (Mumbai)**.

- **Settings → API: Data API off** (Prisma-only access). Use publishable and secret keys; disable the legacy anon and service_role keys after rollout.
- **JWT signing keys: create an ES256 (asymmetric) key and make it current.** Leave the legacy HS256 key "previously used" until old tokens have expired (about 20 min plus the JWKS cache), then revoke it.
- **Auth → Providers:**
  - Email: confirm on, secure email change on, OTP 6 digits, 600 s.
  - Phone: enabled, OTP 6 digits, 300 s, sending via the hook.
  - Google: one OAuth client per environment.
  - Anonymous sign-ins off; manual linking on.
- **Passwords:** minimum 10, letters and digits, leaked-password protection on, secure password change on.
- **Sessions:** JWT expiry 900 s; inactivity timeout 90 days.
- **MFA:** TOTP on, phone MFA off.
- **CAPTCHA:** Turnstile (secret from Cloudflare).
- **Hooks:**
  - Send SMS: HTTP `https://api-<project-number>.asia-south1.run.app/v1/internal/auth-hooks/send-sms`. Generate the `v1,whsec_…` secret here and store the same value as `SEND_SMS_HOOK_SECRET` (step 4).
  - Before user created: Postgres function `auth_hooks.before_user_created` (created by a migration).
- **Rate limits** (§3.4):
  - SMS sent and email sent: 300/h in prod, 50/h in staging.
  - OTP and verify: keep the defaults.
  - `sms_max_frequency` / `smtp_max_frequency`: 60 s.
- **SMTP:** Resend (`smtp.resend.com`, sender `no-reply@mail.<domain>`).
- **URL configuration:**

  | Env | Site URL | Additional redirect URLs |
  |---|---|---|
  | staging | `https://staging.<domain>` | `https://staging.<domain>/**`, `https://admin.staging.<domain>/**` |
  | production | `https://<domain>` | `https://<domain>/auth/callback`, `https://<domain>/auth/continue`, `https://admin.<domain>/auth/callback` (exact paths, no globs) |

- **Google OAuth client:** authorised redirect URI `https://<ref>.supabase.co/auth/v1/callback`, plus `https://auth.<domain>/auth/v1/callback` in prod once the custom domain exists.
- **Database:**
  - SSL enforced.
  - Create a `prisma` role (Supabase's Prisma guide) and use it in both URLs:
    - `DATABASE_URL` = transaction pooler `…pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5&sslmode=require`
    - `DIRECT_URL` = session pooler `…pooler.supabase.com:5432/postgres?sslmode=require` (IPv4, used only by the migrate job)
  - Turn on "Write audit logs to the database". Daily backups come with Pro; PITR per D-7.
- **Production only:** custom domain `auth.<domain>` (add-on). Switching to it changes the cookie name and JWT `iss`, so do it **before** launch and update `NEXT_PUBLIC_SUPABASE_URL` in `apps/web/apphosting.production.yaml`.

When `supabase/config.toml` exists in the repo, these settings can be pushed from CI (`SUPABASE_CONFIG_PUSH_ENABLED=true`). Until then, set them by hand and record them in the PR that adds the config.

### 4. Upstash Redis and secret values

1. Upstash: create a Redis database in **ap-south-1 (Mumbai)**, TLS on. `REDIS_URL=rediss://default:<password>@<host>:6379`.
2. Add a version for each `required` secret, plus any optional ones you use (see `infra/cloudrun/*.secrets`). Never pass the value as an argument:

```bash
printf '%s' "$VALUE" | gcloud secrets versions add DATABASE_URL --project <id> --data-file=-
```

| Secret Manager name | Used by | Required |
|---|---|---|
| `DATABASE_URL`, `REDIS_URL`, `SUPABASE_SECRET_KEY`, `ENCRYPTION_KEY` | api, worker | yes |
| `DIRECT_URL` | migrate | yes |
| `SEND_SMS_HOOK_SECRET`, `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID`, `MSG91_SENDER_ID`, `TURNSTILE_SECRET_KEY` | api (MSG91 sender/auth also worker) | when phone OTP / API CAPTCHA is on |
| `RESEND_API_KEY`, `MSG91_TRANSACTIONAL_TEMPLATE_IDS` | worker | when mail / receipts are on |
| `PAYMENT_PROVIDER_KEY_ID`, `PAYMENT_PROVIDER_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `KYC_PROVIDER_API_KEY`, `KYC_WEBHOOK_SECRET`, `LOGISTICS_WEBHOOK_SECRET` | api, worker | when the module ships. **Test keys in staging, live keys only in prod** |
| `POSTHOG_API_KEY` | api, worker | optional |

A missing optional secret (or one with no enabled version) is skipped at deploy time; a missing required secret fails the deploy. Generate `ENCRYPTION_KEY` once per environment (`openssl rand -base64 32`). Never reuse it across environments, and never rotate it casually (`runbooks/secrets-rotation.md`).

### 5. App Hosting backends (asia-southeast1)

Create them once by hand; the deploy workflow refuses to run without them. Do **not** connect a GitHub repo: deploys are CLI-driven, so migrate runs before web.

```bash
firebase login                                   # a human, locally
firebase apphosting:backends:create --project <id> --non-interactive \
  --backend web   --primary-region asia-southeast1 --root-dir apps/web
firebase apphosting:backends:create --project <id> --non-interactive \
  --backend admin --primary-region asia-southeast1 --root-dir apps/admin
```

Then, for **each** backend, open Firebase console → App Hosting → backend → Settings:

- **Environment name** = `staging` or `production`. This selects `apphosting.<env>.yaml`. If it is not set, App Hosting applies only the base `apphosting.yaml`, and the apps build without their Supabase/API settings.
- Leave the GitHub repository unconnected and automatic rollouts off.

Let the deployer act as the App Hosting runtime account (created with the first backend):

```bash
gcloud iam service-accounts add-iam-policy-binding firebase-app-hosting-compute@<id>.iam.gserviceaccount.com \
  --project <id> --member serviceAccount:github-deployer@<id>.iam.gserviceaccount.com --role roles/iam.serviceAccountUser
```

If you ever add `secret:` entries to `apphosting*.yaml`, run `firebase apphosting:secrets:set <name>` and `firebase apphosting:secrets:grantaccess <name> --backend web`.

### 6. Hosting site for `api.<domain>`

```bash
firebase hosting:sites:create <project-id>-api --project <id>    # site IDs are global; pick a free one
```

Set GitHub variable `FIREBASE_HOSTING_API_SITE` to the site ID. CI writes `.firebaserc` (`infra/scripts/write-firebaserc.sh`) so that target `api` points at it; `firebase.json` rewrites `**` to Cloud Run `api` in asia-south1. Only browser and SSR traffic uses this hop. Webhooks and the Supabase hook call the run.app URL directly.

### 7. Fill in the per-environment App Hosting config

Edit `apps/web/apphosting.<env>.yaml` and `apps/admin/apphosting.<env>.yaml` and replace every `REPLACE_WITH_*`: domain, Supabase ref and publishable key, Turnstile site key, project number (for `API_INTERNAL_BASE_URL=https://api-<project-number>.asia-south1.run.app`) and staff email domain. These values are public by design. Secrets never go in these files (CI's `check-apphosting.mjs` enforces that). Merge it by PR. Deploys fail while placeholders remain (`infra/scripts/check-placeholders.sh`).

### 8. GitHub Environments

Repo → Settings → Environments. Create `staging` and `production`.

- `production`:
  - Required reviewers (at least one person other than the author).
  - Deployment branches and tags: `main` and `v*`.
  - Disallow admins bypassing.
- `staging`: deployment branch `main`.

**Variables** (per environment unless marked):

| Variable | Example / default | Notes |
|---|---|---|
| `GCP_PROJECT_ID` | `hunchlabs-staging` | |
| `GCP_REGION` | `asia-south1` | Cloud Run, Artifact Registry |
| `GAR_REPOSITORY` | `hunchlabs` | |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/<number>/locations/global/workloadIdentityPools/github/providers/github` | printed by bootstrap |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | `github-deployer@<id>.iam.gserviceaccount.com` | |
| `API_RUNTIME_SERVICE_ACCOUNT`, `WORKER_RUNTIME_SERVICE_ACCOUNT`, `MIGRATE_RUNTIME_SERVICE_ACCOUNT` | `<unit>-runtime@<id>.iam.gserviceaccount.com` | defaults to these if unset |
| `CLOUD_RUN_API_SERVICE`, `CLOUD_RUN_WORKER_POOL`, `CLOUD_RUN_MIGRATE_JOB` | `api`, `worker`, `migrate` | optional; keep `api` (firebase.json) |
| `API_MIN_INSTANCES`, `API_MAX_INSTANCES`, `WORKER_INSTANCES` | staging 0/10/1, prod 1/10/1 | |
| `FIREBASE_HOSTING_API_SITE` | site ID from step 6 | |
| `SUPABASE_URL` | `https://<ref>.supabase.co` (prod: `https://auth.<domain>`) | api/worker |
| `ALLOWED_ORIGINS` | `https://staging.<domain>,https://admin.staging.<domain>` | api CORS |
| `STAFF_EMAIL_DOMAINS` | `<workspace-domain>` | api (admin gets it from its yaml) |
| `WEB_URL`, `ADMIN_URL`, `API_PUBLIC_URL` | `https://staging.<domain>` … `https://api.staging.<domain>` | smoke tests, and `APP_BASE_URL`/`ADMIN_BASE_URL`/`API_BASE_URL` for api/worker |
| `LOG_LEVEL` | `info` | optional |
| `SOURCE_IMAGE_REGISTRY` | **production only**: `asia-south1-docker.pkg.dev/<staging-id>/hunchlabs` | promotion source |
| `SUPABASE_PROJECT_REF`, `SUPABASE_CONFIG_PUSH_ENABLED` | `<ref>`, `false` | `supabase config push` is opt-in |
| `SUPABASE_CLI_VERSION` | repo-level, e.g. `2.x` | CI e2e and config push; default `latest` |

**Secrets** (per environment, only needed with config push): `SUPABASE_ACCESS_TOKEN`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, `SUPABASE_AUTH_SMTP_PASS`, `SUPABASE_AUTH_HOOK_SEND_SMS_SECRETS`, `SUPABASE_AUTH_CAPTCHA_SECRET`. Their names must match the `env(...)` references in `supabase/config.toml`. There are **no** GCP keys in GitHub.

### 9. First staging deploy

1. Actions → **Deploy staging** → Run workflow (`sha` empty = head of `main`). After that, every green CI run on `main` deploys automatically.
2. The workflow, in order:
   - preflight;
   - builds `api`, `migrate` and `worker` for linux/amd64 and pushes them tagged with the SHA;
   - Cloud Run job `migrate` (`prisma migrate deploy`);
   - Cloud Run service `api` (public, `--allow-unauthenticated`; auth is in the app);
   - worker pool `worker`;
   - App Hosting `web`, `admin` (source upload, App Hosting builds with the `staging` overlay);
   - Hosting `api`;
   - smoke tests (`/v1/health`, `/v1/ready`, web 200, admin 200/30x).
3. Check that the api URL printed in the summary equals `https://api-<project-number>.asia-south1.run.app` (the value used in step 3's hook and step 7's `API_INTERNAL_BASE_URL`).

### 10. Domains and Cloudflare DNS

All records **DNS only (grey cloud)**. Google issues and renews the certificates and needs to see its own records; proxying breaks issuance.

| Host | Where to add it | Records |
|---|---|---|
| `<domain>` / `staging.<domain>` | App Hosting → `web` → Settings → Domains → Add custom domain | the A and TXT (and ACME CNAME) records it shows |
| `www.<domain>` | App Hosting `web` (add as a redirect to apex) | as shown |
| `admin.<domain>` / `admin.staging.<domain>` | App Hosting → `admin` → Domains | as shown |
| `api.<domain>` / `api.staging.<domain>` | Hosting → site `<api site>` → Add custom domain | as shown |
| `auth.<domain>` (prod) | Supabase → Custom domains | CNAME + TXT as shown |
| `mail.<domain>`, `mail.staging.<domain>` | Resend → Domains | SPF/DKIM (TXT/CNAME), return-path MX; add DMARC `_dmarc.<domain>` |

Turnstile: add the web and admin hostnames to the widget. Keep the Turnstile secret in Supabase (CAPTCHA) and in `TURNSTILE_SECRET_KEY`.

### 11. Monitoring, alerts and budgets

After the first successful deploy:

```bash
ENV_NAME=staging GCP_PROJECT_ID=<id> ALERT_EMAIL=<oncall@domain> bash infra/scripts/bootstrap-monitoring.sh           # dry run
APPLY=1 ENV_NAME=staging GCP_PROJECT_ID=<id> ALERT_EMAIL=<oncall@domain> bash infra/scripts/bootstrap-monitoring.sh
```

This creates:
- the log-based metrics `otp_sms_hook_ok` and `otp_sms_hook_errors` (from Cloud Run request logs of the hook path);
- an e-mail channel;
- an uptime check on `/v1/health`;
- alert policies: SMS spend spike (> 2× the 7-day hourly average and > 20, or > 250/h), hook 5xx (> 5 in 10 min), and api uptime.

Budgets: one per project, in INR, with alerts at 50/90/100 % plus a forecast at 100 % (plan §10.8: roughly ₹5k/month staging, ₹13k/month prod):

```bash
gcloud billing budgets create --billing-account <billing-id> --display-name "hunchlabs-prod" \
  --budget-amount 15000INR --filter-projects projects/<id> \
  --threshold-rule percent=0.5 --threshold-rule percent=0.9 --threshold-rule percent=1.0 \
  --threshold-rule percent=1.0,basis=forecasted-spend
```

Also set: an MSG91 low-balance alert; Supabase spend cap / usage alerts; Upstash budget alerts.

### 12. Production

Repeat steps 1–8 for the production project, with these differences:

- In step 2, pass `STAGING_PROJECT_ID`.
- In step 3, use live provider keys.
- In step 8, use the production variables, including `SOURCE_IMAGE_REGISTRY`.

Then follow `infra/runbooks/deploy.md` → Production. Go through its "before the first production deploy" checklist.

---

## Local

```bash
docker compose -f infra/docker-compose.yml up -d                           # postgres, redis, mailpit (as before)
docker compose -f infra/docker-compose.yml --profile images up --build     # also migrate, api (:4080) and worker from the prod images
docker build -f infra/deployment/Dockerfile.api --target runtime -t hunchlabs-api:local .
docker build -f infra/deployment/Dockerfile.api --target migrate -t hunchlabs-migrate:local .
docker build -f infra/deployment/Dockerfile.worker -t hunchlabs-worker:local .
bash infra/ci/image-sanity.sh hunchlabs-api:local hunchlabs-worker:local hunchlabs-migrate:local
DRY_RUN=1 GCP_PROJECT_ID=x APP_ENV=staging GIT_SHA=$(git rev-parse HEAD) SUPABASE_URL=x ALLOWED_ORIGINS=x STAFF_EMAIL_DOMAINS=x \
  bash infra/scripts/cloudrun-deploy.sh api registry/api@sha256:<64 hex>   # prints the gcloud commands
```

### Local Supabase (Auth)

`supabase/config.toml` runs a local Supabase stack on ports **553xx**, so it can run next to other local Supabase projects. It has the Plan §10.4 auth settings: ES256 signing key, 15-minute JWTs, 90-day inactivity, email OTP 6 digits/600 s, TOTP on, password min 10.

```bash
pnpm supabase:start    # first run creates supabase/.env (hook secret) + supabase/signing_keys.json (ES256), both git-ignored
pnpm supabase:status   # URLs and keys
pnpm supabase:stop
```

- API and JWKS: `http://127.0.0.1:55321` (issuer `http://127.0.0.1:55321/auth/v1`).
- Auth emails: `http://127.0.0.1:55324`.
- Studio: `http://127.0.0.1:55323`.
- Test phones `+919000000001`…`+919000000004` use code `123456`, and no SMS is sent. Other numbers go to the API's Send SMS hook at `http://host.docker.internal:4000`; set the API's `SEND_SMS_HOOK_SECRET` to the value in `supabase/.env`.
- App tables stay in the compose Postgres (Prisma). This stack only provides Auth, so `identity_private.*` and the `before_user_created` hook exist only in hosted databases. Against this stack the API uses `AUTH_SNAPSHOT_SOURCE=supabase_api` with the local `SUPABASE_SECRET_KEY`. `jwt_claims` is only for `dev:token` tokens.
- Before enabling `SUPABASE_CONFIG_PUSH_ENABLED`, add `[remotes.<env>]` overrides for the hosted values listed at the top of the file. Production must have no test OTP numbers, CAPTCHA and Google must be on, and the hook must point at the run.app URL.

Images run as uid 1000 on `node:22-bookworm-slim` with OpenSSL, `NODE_ENV=production` and `GIT_SHA`; the api listens on `$PORT` (8080 on Cloud Run).

## Terraform (P1, not yet)

The plan's target is `infra/terraform/envs/{staging,prod}` for APIs, Artifact Registry, secrets (not values), Cloud Run, worker pool, job, WIF, log bucket and sinks, budgets and alerts. It is **deferred to P1** (Plan §13A). A module that cannot be validated without provider initialisation would rot unchecked, and the `google` provider's worker-pool and App Hosting resources still need to be pinned and checked. Until then, `bootstrap-gcp.sh` and `bootstrap-monitoring.sh` are the source of truth. Their commands map one to one to `google_project_service`, `google_artifact_registry_repository`, `google_service_account`, `google_*_iam_member`, `google_secret_manager_secret`, `google_iam_workload_identity_pool(_provider)`, `google_logging_project_bucket_config`, `google_logging_project_sink`, `google_logging_metric`, `google_monitoring_*` and `google_billing_budget`. Cloud Run resources stay CLI-deployed (image digests change on every deploy).
