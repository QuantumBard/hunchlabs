# Operational Runbooks

Before public launch, complete and verify each runbook:

1. `incident-response.md` — Severity levels, escalation, communication, postmortem
2. `database-restore.md` — Point-in-time recovery and tested restore drill log
3. `payment-reconciliation.md` — Handling webhook drift, duplicates, and manual adjustments
4. `queue-backlog.md` — Dead-letter replay, concurrency throttling, Redis health
5. `panel-fraud.md` — Suppression, quality rejection appeals, payout holds
6. `privacy-requests.md` — Consent withdrawal, data export, retention & deletion

Platform runbooks (Plan 01 §10, T18):

7. `deploy.md`: Staging and production deploy flow, migration rules, break-glass deploy
8. `rollback.md`: Cloud Run revisions, worker pool, App Hosting rollouts, migrations
9. `secrets-rotation.md`: Secret Manager rotation per secret, zero-downtime order
10. `sms-spend-alert.md`: OTP SMS spike / pumping response, Send SMS hook errors

`incident-response.md` (item 1) is written. First-time environment setup is in `infra/README.md`.
