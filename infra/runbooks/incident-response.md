# Runbook: incident response

Scope: outages, security incidents, data exposure and money-affecting bugs in staging or production.

## Severity

| Sev | Examples | Response | Updates |
|---|---|---|---|
| SEV1 | Production down; sign-in impossible for everyone; payments taken but orders not recorded; confirmed data breach or leaked production secret; SMS pumping still costing money | Page on-call now; incident lead within 15 min; all hands | Every 30 min |
| SEV2 | Phone OTP down (email fallback works); worker backlog > 30 min; webhooks failing; admin unusable | On-call within 30 min | Every 60 min |
| SEV3 | Staging down; single feature broken with a workaround; elevated errors with no user impact yet | Next working day | Daily |

When in doubt, choose the higher severity. You can lower it later.

## Roles

- **Incident lead**: decides, delegates, keeps the timeline. Does not debug.
- **Operator**: makes changes (rollback, scaling, secret rotation) and says each action in the channel before running it.
- **Comms**: talks to users, sellers and founders.

For a team of 1–2 people, one person may hold several roles, but write the timeline anyway.

## First 15 minutes

1. Open an incident channel or thread `#inc-YYYYMMDD-<short-name>`. Post the severity, the symptoms and who is lead.
2. Stabilise before diagnosing:
   - Bad deploy in the last few hours: **roll back** (`rollback.md`).
   - SMS cost spike: `sms-spend-alert.md`.
   - Leaked secret: rotate it (`secrets-rotation.md`), then look for misuse.
   - Overload: raise `API_MAX_INSTANCES` (`gcloud run services update api --max-instances N`); reduce worker concurrency.
3. Check the status pages: Supabase (status.supabase.com), Google Cloud (status.cloud.google.com, asia-south1 and asia-southeast1), Firebase, Upstash, MSG91, Resend and the payment provider.

## Where to look

| Question | Where |
|---|---|
| Is the api up? | `curl https://<api-run-url>/v1/health` and `/v1/ready` (DB check); uptime check in Cloud Monitoring |
| api errors | Logs Explorer: `resource.type="cloud_run_revision" resource.labels.service_name="api" severity>=ERROR` (also in log bucket `hunchlabs-logs`, asia-south1) |
| Which version is live? | `gcloud run services describe api --region asia-south1 --format 'value(status.traffic)'`; revision label `git-sha` |
| Worker / queues | `resource.type="cloud_run_worker_pool"` logs; Redis (Upstash console) queue length; `queue-backlog.md` |
| Web/admin | Firebase console → App Hosting → backend → Rollouts and Logs |
| Auth / OTP | Supabase → Logs → Auth; api logs for `/v1/internal/auth-hooks/send-sms`; metrics `otp_sms_hook_ok` / `otp_sms_hook_errors` |
| Database | Supabase → Database → Reports (connections, CPU); pooler limits (`connection_limit=5` per api instance) |

## Security incidents and personal data

- Preserve evidence: do not delete logs or revisions. Export the relevant log entries.
- Contain: rotate the exposed credentials, disable affected accounts or staff roles, block abusing IPs in Cloudflare.
- **CERT-In** (India): report cyber-security incidents to CERT-In **within 6 hours** of noticing them (incident@cert-in.org.in), using their form. The founders decide; record the decision and the time. Contact person: `[FILL IN: CERT-In point of contact]`.
- **DPDP Act**: a personal-data breach must be reported to the Data Protection Board and to the affected users. Involve the founders and legal counsel the same day (`privacy-requests.md`, Plan 01 §8).
- Payment data: tell the payment provider at once if card or UPI flows could be involved.

## Closing

1. Confirm recovery: smoke tests (`infra/scripts/smoke.sh`), the error rate back to baseline, and queues drained.
2. Post "resolved" with the time.
3. For SEV1 and SEV2, write a blameless **postmortem within 5 working days**: timeline, impact (users, money, data), root cause, what went well, action items with owners. Store it in `docs/postmortems/` (an engineer adds it; this runbook does not create it).

## Contacts (fill in before launch)

| Who | How |
|---|---|
| On-call engineer | `[FILL IN]` |
| Founders | `[FILL IN]` |
| Supabase support (Pro) | dashboard → Support |
| Google Cloud billing / support | console → Support |
| MSG91 account manager | `[FILL IN]` |
| Payment provider | `[FILL IN]` |
| CERT-In | incident@cert-in.org.in |
