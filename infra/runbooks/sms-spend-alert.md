# Runbook: SMS spend alert / SMS pumping

Alerts (created by `infra/scripts/bootstrap-monitoring.sh`, policies in `infra/monitoring/`):

| Alert | Fires when | Severity |
|---|---|---|
| **OTP SMS spend spike** | Successful Send SMS hook calls in the last hour > 2× the 7-day hourly average **and** > 20; or > 250 in an hour (hard ceiling, just below Supabase's `rate_limit_sms_sent` of 300/h in prod, so it fires before sign-ups stall) | SEV1 while the rate keeps rising, otherwise SEV2 |
| **Send SMS hook errors** | > 5 hook responses with 5xx in 10 min | SEV2 (phone OTP failing; email fallback works) |
| **api uptime** | `/v1/health` failing from 2+ regions | SEV1 |

Metrics come from Cloud Run request logs of `POST /v1/internal/auth-hooks/send-sms` (`otp_sms_hook_ok` = 200, `otp_sms_hook_errors` = 5xx), so they need no app instrumentation. Also check the MSG91 low-balance e-mail alert and the billing budget alerts.

Background: Plan 01 §3.4 (limits) and §3.5 (defences). An SMS-pumping attack triggers OTPs to numbers the attacker profits from. The `+91[6-9]` allow-list removes international premium routes, but domestic pumping and bots are still possible.

## Spend spike: in the first 10 minutes

1. **Is it real?** Compare it with traffic. A marketing push, a launch or a campaign link (check with the founders) causes legitimate spikes. A real buyer surge shows matching growth in web page views and in successful verifies (`/auth/v1/verify` in Supabase Auth logs). Pumping shows **sends without verifies**.
2. **Look at the pattern** (Supabase → Logs → Auth, filter `/otp`; api logs for the hook path; phones are hashed in our logs):
   - many different numbers in the same prefix or series;
   - few IPs, or a data-centre ASN;
   - sends with no verify within 5 minutes;
   - an odd user-agent, or no Turnstile token (Turnstile failures in the Supabase logs).
3. **Contain** (fastest first, each step reversible):
   - a. **Lower Supabase's project-wide SMS limit**: Supabase → Auth → Rate limits → "SMS sent per hour" (for example 300 → 30). This takes effect at once with no deploy.
   - b. **Tighten our own breaker**: lower the hook's global daily budget (default 2,000/day in prod, Plan 01 §3.4). Its setting name is defined by the api config (`packages/config/src/env.ts`); if it is env-driven, redeploy the api with the lower value. Phone sign-ins then fail over to email OTP in the UI.
   - c. Block abusive IPs or ASNs in **Cloudflare** (WAF rule) for the web host. Raise Turnstile to "Managed / always interactive" for the sign-in page.
   - d. **Disable phone OTP**: Supabase → Auth → Providers → Phone → off (email OTP and Google keep working). This is the last resort; announce it to the founders.
   - e. **Pause MSG91 sending** (MSG91 dashboard or by revoking `MSG91_AUTH_KEY`) if money is still leaking after a–d. The hook then fails and users use email.
4. Declare an incident if the spend is above about ₹2,000 or still rising (`incident-response.md`).

## After containment

- Estimate the cost from MSG91 delivery reports (count and cost per route) and compare it with the hook logs.
- Ask MSG91 support to flag or refund fraudulent traffic (some aggregators credit pumping traffic they can identify).
- Tune the limits: per-phone cap (5/h, 10/day), per-IP limits, the global breaker. Record the new values in Plan 01 §3.4 by PR.
- Restore the limits you lowered once traffic is normal. Note the times in the incident log.

## Hook errors

Users see "couldn't send code" and the UI offers email OTP.

1. Check that the api is up (`/v1/health`) and see whether a deploy just happened (`rollback.md` step 1).
2. api logs for the hook path:
   - `401`/`403`: the signature does not match. Supabase hook secret and `SEND_SMS_HOOK_SECRET` disagree (did someone rotate only one? see `secrets-rotation.md`).
   - `5xx` with MSG91 errors: an MSG91 outage, DLT template rejection or low balance. Check the MSG91 dashboard; top up the balance.
   - Timeouts (> 5 s): cold starts (prod must keep `min-instances` ≥ 1), Redis latency (Upstash status), MSG91 latency.
3. Staging runs with min 0 instances and accepts occasional cold-start failures; do not page for staging.
4. If MSG91 is down for more than 30 minutes, tell users (banner or status) that phone sign-in is degraded and to use email.

## Alert tuning

The thresholds are in `infra/monitoring/alert-otp-sms-spike.json` (2×, > 20, > 250). Recreate the policy after you change them (delete the old one in Cloud Monitoring first).

Synthetic test (T18 acceptance: "synthetic OTP spike fires an alert"): in staging, produce about 30 successful hook calls within an hour. Supabase test OTP numbers (`[auth.sms.test_otp]`) skip the hook, so they do not count. Use a few team phones (the per-phone cap is 5/h), or a script that posts correctly signed requests (staging `SEND_SMS_HOOK_SECRET`, Standard Webhooks format) to the staging hook URL while the api runs its console SMS adapter. Staging's Supabase limit is 50/h.
