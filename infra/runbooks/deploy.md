# Runbook: deploy

Applies to staging and production. Topology and rationale: Plan 01 §10. First-time setup: `infra/README.md`.

## What runs where

| Unit | Platform | Region | Deployed by |
|---|---|---|---|
| `migrate` | Cloud Run job (image `migrate`, `prisma migrate deploy`) | asia-south1 | `infra/scripts/cloudrun-deploy.sh migrate` |
| `api` | Cloud Run service (image `api`) | asia-south1 | `infra/scripts/cloudrun-deploy.sh api` |
| `worker` | Cloud Run worker pool (image `worker`) | asia-south1 | `infra/scripts/cloudrun-deploy.sh worker` |
| `web`, `admin` | App Hosting backends (built by App Hosting from source) | asia-southeast1 | `firebase deploy --only apphosting` |
| `api.<domain>` | Firebase Hosting site, `**` rewrite to Cloud Run `api` | global edge | `firebase deploy --only hosting:api` |

The order is fixed: **migrate → api → worker → web/admin → Hosting → smoke**. A failed step stops the run and nothing after it deploys.

## Staging (automatic)

1. Merge to `main`. CI runs (`.github/workflows/ci.yml`).
2. If CI passes, **Deploy staging** starts (`deploy-staging.yml`, `workflow_run`). It builds the three images once, tags them with the commit SHA, pushes them to `asia-south1-docker.pkg.dev/<staging-project>/hunchlabs`, and deploys by digest.
3. Read the run summary: it lists the three digests and the SHA to promote.
4. Re-deploy a commit already on `main`: Actions → Deploy staging → Run workflow → `sha` = full SHA.

Only one deploy per environment runs at a time (`concurrency`, never cancelled mid-run).

## Production (manual, approved)

1. Make sure the SHA ran green on staging and you tested it there.
2. Actions → **Deploy production** → Run workflow → `sha` = the full SHA from the staging summary (or push a `v*` tag on that commit).
3. A required reviewer approves the `production` environment. Without approval the job cannot get GCP credentials: the WIF provider only trusts jobs in the `production` environment.
4. The job checks that a successful staging run exists for the SHA, then copies the **same image digests** to the production registry (`promote-images.sh` verifies the digests match), runs `migrate`, deploys `api` (min 1 instance), `worker`, rebuilds `web`/`admin` from the same commit with `apphosting.production.yaml`, deploys Hosting and runs the smoke tests.
5. Watch the first 15 minutes: Cloud Run api error rate and latency, App Hosting rollout status, the SMS hook alert policies, `/v1/ready`.

## Migration rules (expand/contract)

Migrations run **before** the new api starts, while the old api still serves traffic. Every migration must work with both the old and the new code:

- Expand first: add nullable columns, new tables and new indexes (`CREATE INDEX CONCURRENTLY` needs its own migration file, without a transaction).
- Backfill in a worker job or a later migration, not in the expand migration if it locks large tables.
- Contract (drop or rename columns, add `NOT NULL`) only in a **later** release, after no running code reads the old shape.
- Never edit an applied migration. CI's `migration-check` fails if `schema.prisma` and the migrations drift. `db-security-check` fails if a table has RLS off or anon/authenticated grants.
- There are no down migrations. Recovery is a forward fix (see `rollback.md`).

## Hotfix

Branch from `main`, fix, open a PR, merge. Staging deploys automatically. Promote the hotfix SHA to production as above. Do not deploy a commit that is not on `main`: both deploy workflows refuse it.

## Manual (break-glass) deploy

Only when GitHub Actions is unavailable. You need `roles/run.admin` on the project and `gcloud auth login`:

```bash
export GCP_PROJECT_ID=<project> APP_ENV=production GIT_SHA=<sha> \
       SUPABASE_URL=... ALLOWED_ORIGINS=... STAFF_EMAIL_DOMAINS=... API_MIN_INSTANCES=1
DRY_RUN=1 bash infra/scripts/cloudrun-deploy.sh api <registry>/api@sha256:<digest>   # review
bash infra/scripts/cloudrun-deploy.sh api <registry>/api@sha256:<digest>
```

Record what you did in the incident or change log.

## Checklist before the first production deploy

- [ ] Every `REPLACE_WITH_*` in `apps/*/apphosting.production.yaml` replaced (the workflow refuses otherwise).
- [ ] All `required` secrets in `infra/cloudrun/*.secrets` have a version in the production project.
- [ ] Live provider keys only in production, test keys only in staging (Plan 01 §10.6).
- [ ] `production` GitHub Environment has required reviewers and a deployment-branch rule (`main` + `v*` tags).
- [ ] Supabase production settings match Plan 01 §10.4 (Data API off, ES256 key, redirect URLs, rate limits).
- [ ] Alert policies and uptime check created (`infra/scripts/bootstrap-monitoring.sh`), budget alerts set.
