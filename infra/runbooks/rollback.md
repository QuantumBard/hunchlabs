# Runbook: rollback

Decide fast: if a deploy made things worse, roll back first and debug afterwards. Every step below is reversible. Log each action, with times, in the incident channel.

Throughout: `P=<project-id>`, `R=asia-south1`.

## 1. api (Cloud Run service), the usual case

Cloud Run keeps earlier revisions. Send all traffic back to the last good one. This takes seconds and does not rebuild anything.

```bash
gcloud run revisions list --service api --project "$P" --region "$R" --limit 5 \
  --format 'table(metadata.name, metadata.labels.git-sha, status.conditions[0].status, metadata.creationTimestamp)'
gcloud run services update-traffic api --project "$P" --region "$R" --to-revisions <good-revision>=100
```

The next normal deploy moves traffic to its new revision again. To stay pinned until a fix lands, make sure nobody promotes in the meantime.

## 2. worker (Cloud Run worker pool)

Redeploy the previous image digest. The run summary of the previous good deploy lists it, as does `gcloud artifacts docker images list asia-south1-docker.pkg.dev/$P/hunchlabs/worker --include-tags`:

```bash
GCP_PROJECT_ID=$P APP_ENV=<env> GIT_SHA=<good-sha> SUPABASE_URL=<...> \
  bash infra/scripts/cloudrun-deploy.sh worker asia-south1-docker.pkg.dev/$P/hunchlabs/worker@sha256:<good-digest>
```

Jobs are idempotent (BullMQ + outbox), so a restart redelivers in-flight jobs. To stop processing entirely: `gcloud run worker-pools update worker --instances 0 --project "$P" --region "$R"`.

## 3. web / admin (App Hosting)

- Fastest: Firebase console → App Hosting → backend → **Rollouts** → pick the last good rollout → **Roll back**. No rebuild.
- Or re-run the deploy workflow for the previous good SHA. App Hosting rebuilds it (several minutes).

Web/admin call the API, so check that the api you roll back to is compatible with the web version you keep.

## 4. api.<domain> Hosting site

It rarely changes (only `firebase.json` rewrites and `robots.txt`). Firebase console → Hosting → site → **Release history** → Rollback, or `firebase hosting:clone <site>@<version-id> <site>:live`.

## 5. Database migrations

There are no down migrations. Because migrations are expand/contract (`deploy.md`), the previous api works against the migrated schema, so rolling back the **code** (step 1) is normally enough.

If a migration itself failed:
- `migrate` exits non-zero and the workflow stops before the api deploys. Prod keeps running the old code.
- Inspect it: `gcloud run jobs executions list --job migrate --project "$P" --region "$R"` and the job logs.
- Prisma marks the migration as failed in `_prisma_migrations`. Fix it forward: a new migration that completes or undoes the partial change. Run `prisma migrate resolve --rolled-back <name>` only after you have confirmed by hand that nothing of it was applied.

If a migration destroyed or corrupted data:
- Declare an incident (`incident-response.md`, SEV1 if money or PII is involved).
- Restore from the Supabase daily backup, or from PITR if it is enabled (D-7), into a **new** project or branch first. Compare, then copy back the affected rows. Do not restore over production blind. `database-restore.md` holds the drill log.

## 6. Secrets

A bad secret value: disable the new version, then roll the api back to the previous revision (step 1). Revisions pin `:latest` at the moment they were created. Details: `secrets-rotation.md`.

## 7. After the rollback

- Confirm with `bash infra/scripts/smoke.sh` (with `API_RUN_URL`, `API_PUBLIC_URL`, `WEB_URL`, `ADMIN_URL` set).
- Open an issue for the forward fix. Write a postmortem if users were affected (`incident-response.md`).
