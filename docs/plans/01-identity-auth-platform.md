# 01 — Identity, Authentication & Platform/Hosting Plan

| | |
|---|---|
| **Status** | Settled after 5 rounds (§20), 2026-12-23. Round 5 added the pilot cut and staffing (§13A) and the cross-plan coverage check (§16A). Open items are founder decisions (§21) and spikes (§19). Planning document only: no code, config or remote service has been changed |
| **Scope owner** | Agent 1: users, identities, sign-up/sign-in, OTP, recovery, sessions, roles & permission catalogue, memberships & invitations, MFA/step-up, identity privacy (consent, erasure, data-principal rights), waitlist/invite/referral codes and attribution capture (requested by Agent 3), and the platform: Firebase hosting, Cloud Run, Supabase projects, environments, secrets, domains/cookies, CI/CD, cost |
| **Sibling plans** | `02-companies-products-preorders.md` (Agent 2), `03-growth-marketing-strategy.md` (Agent 3). Their requests to Agent 1 are answered in §15 and §16 |
| **Product concept** | Pre-order / Assured Batch Capital (README, `apps/web/src/app/layout.tsx`). The research-concept docs (`docs/product/*`, `docs/architecture/*.md`, `schema.prisma`) are older; §17 lists what transfers and what is obsolete. Those docs are **not** edited |

**Legend.** `[V]` verified against a primary source in this session (see §22, accessed 2026-12-23). `[S]` secondary source only. `[UNVERIFIED]` could not be confirmed; a spike in §19 closes it. `[LAWYER]` needs counsel. `D-n` = founder decision (§21). File paths are repo-relative.

---

## 1. Decisions at a glance

| # | Decision | One-line rationale | Rejected alternatives |
|---|---|---|---|
| K-1 | **Passwordless first.** Buyers: phone OTP (SMS). Sellers: email OTP or Google. Passwords optional (email accounts only). Staff: Google Workspace + mandatory TOTP | Matches Indian consumer habit and Agent 3's "phone-OTP-only checkout"; removes the current sign-in/sign-up contradiction (sign-in asks for a password nobody ever set) | Password-first (friction, credential stuffing); magic links (link scanners consume tokens, cross-device breaks) |
| K-2 | **One unified "continue" flow** for OTP: `signInWithOtp({ shouldCreateUser: true })` for both sign-up and sign-in | No account enumeration, one code path, fewer dead ends | Separate sign-up/sign-in calls (`shouldCreateUser:false` leaks "no such account") |
| K-3 | **Indian SMS via Supabase Send SMS hook → MSG91** with our own TRAI DLT registration. WhatsApp OTP is phase 2 through the same hook | Supabase's built-in India-relevant provider (Textlocal) shut down in Oct 2025 [V]; Twilio is ~₹7/SMS vs ~₹0.15–0.25 [V/S]; MSG91 is the India option Supabase itself names [V] | Twilio/Twilio Verify (cost, DLT still needed for Twilio SMS [V]); Vonage/MessageBird (same DLT burden, higher price) |
| K-4 | **Identity = Supabase Auth; authorization = NestJS.** `users.id` equals `auth.users.id`. Next.js never reads business data from Supabase; it calls the NestJS API | Keeps the ADR-004 split; one authorization point; testable guards | Supabase Data API + RLS as the primary authz layer (would duplicate every rule in SQL) |
| K-5 | **Supabase Data API disabled; RLS enabled with no policies on every `public` table; `anon`/`authenticated` grants revoked** | The browser holds a publishable key; without this, PostgREST exposes PII and ledgers (also Agent 2 A1-10) | Leaving the Data API on "because RLS is enabled" (one forgotten table = breach) |
| K-6 | **API verifies Supabase JWTs locally via JWKS (asymmetric ES256 signing keys)**, then loads user, status, staff roles and memberships from Postgres. Nothing authorization-relevant is put in the JWT | Legacy JWT secret is "no longer recommended" and legacy keys are being deprecated [V]; DB lookups are never stale | HS256 shared secret (`SUPABASE_JWT_SECRET`); Custom Access Token hook with org roles (stale until refresh) |
| K-7 | **JIT provisioning via `POST /v1/me/bootstrap`**, no triggers on `auth.users` | Prisma stays the only migration tool, no cross-schema trigger that can break sign-up, consent captured atomically with the user row | `AFTER INSERT` trigger on `auth.users` (couples migrations to the auth schema, failures surface as "Database error saving new user") |
| K-8 | **Org roles: OWNER, ADMIN, MANAGER, OPERATIONS, VIEWER**; permission strings are the contract (Agent 2's catalogue adopted) | Maps 1:1 onto today's UI labels (Owner/Admin/Batch Manager/Ops/Viewer); Agent 2 designs to permissions, not roles | 3-role owner/admin/member (loses the dispatch-only role the onboarding UI already offers) |
| K-9 | **Step-up = fresh MFA (aal2, TOTP verified ≤ 5 min ago)** for money/PII actions; MFA is **mandatory** for org OWNERs before the first payout account or batch publish, and for all platform staff on every request | Supabase-native (`aal`, `amr` claims) [V]; matches Agent 2 A1-6 | Custom step-up OTP service (re-implements auth); Phone MFA add-on ($75/mo [V]) |
| K-10 | **Hosting:** `apps/web` and `apps/admin` on **Firebase App Hosting in `asia-southeast1` (Singapore)**; NestJS API and BullMQ worker on **Cloud Run in `asia-south1` (Mumbai)** in the same Firebase/GCP project; Supabase in **`ap-south-1` (Mumbai)** | App Hosting has no Mumbai region [V]; data and API stay in India next to the DB (D-3) | Classic Firebase Hosting + Cloud Run Next.js (Hosting strips all cookies except `__session` [V], which breaks `@supabase/ssr` cookies); everything in Singapore (data leaves India) |
| K-11 | **API domain via a classic Firebase Hosting site that rewrites `**` to the Cloud Run `api` service** | Cloud Run domain mapping is preview-only and not offered in `asia-south1` [V]; Hosting→Cloud Run rewrites support `asia-south1` [V]; API uses Bearer tokens so cookie stripping is irrelevant | Global external ALB (~$18+/mo, kept as the upgrade path when Cloud Armor/WAF is needed) |
| K-12 | **BullMQ + Redis stays** (Firebase/Supabase do not force a change). Redis = Upstash fixed plan in Mumbai, `REDIS_URL`-abstracted; Memorystore is the scale-up path | Worker code and ADR-005 already assume BullMQ; cheapest managed option | Cloud Tasks (push model, rewrite), pg-boss/Supabase Queues (rewrite; loads the DB) |
| K-13 | **Environments:** local (Supabase CLI stack), staging, production. One Supabase project and one Firebase/GCP project per hosted env. No per-PR full-stack previews at MVP | App Hosting documents project-per-environment and no PR previews [V]; keeps cost and ops small | Shared project with multiple backends (Firebase advises against [V]); Supabase branching per PR ($0.01344/branch-hour [V]) |
| K-14 | **Transactional email:** Resend as Supabase custom SMTP and as the worker's provider, sending from `mail.<domain>` with SPF/DKIM/DMARC; auth emails carry a 6-digit code only | Supabase's default SMTP is 2 emails/hour and team-only [V]; Resend is a Supabase-recommended provider [V] | AWS SES (cheapest at scale; sandbox + extra cloud account); ZeptoMail (INR billing, fine fallback) |
| K-15 | **Age gate: 18+ only, self-declared** at sign-up; no date of birth collected | Pre-orders are contracts; DPDP requires verifiable parental consent for under-18s; minimisation (D-5) [LAWYER] | Allowing minors with DigiLocker-based parental consent (cost, friction, no business need) |

---

## 2. Actors and sign-up / sign-in methods (checklist 1)

### 2.1 Actor model

| Actor | Definition | Capabilities |
|---|---|---|
| **Buyer** | Any `ACTIVE` user | Browse, pre-order (needs `phoneVerified`), manage own pre-orders/addresses |
| **Seller member** | User with ≥ 1 `ACTIVE` membership | Same user can act in each org per its role. Buyer capability is never lost |
| **Platform staff** | User with ≥ 1 active `PlatformRoleAssignment` | `apps/admin` only; must sign in with a staff Google Workspace account and hold aal2 |

There is **no stored "account type"**. Buyer is the default capability. Seller is derived from memberships. `primaryIntent` (BUYER/SELLER, set in onboarding) only drives routing and defaults. This retires `enableBuyerAccess`, `hasBuyerAccount`, `hasSellerAccount` and `activeAccountType` (`apps/web/src/lib/auth-flow.ts`, `demo-types.ts`). The buyer/seller switcher becomes URL-based: `/workspace/[orgSlug]/*` is seller context, everything else is buyer context.

### 2.2 Methods per actor

| Method | Buyer | Seller member | Staff (`apps/admin`) | Why |
|---|---|---|---|---|
| Phone OTP (SMS, +91 mobile only) | **Primary** (checkout inline) | Allowed; **verification required** before `POST /organisations` (Agent 2) | No | Indian consumers expect it; needed for delivery anyway |
| Email OTP (6-digit code) | Allowed | **Primary** (work email) | No | Free to send; invitations are email-addressed |
| Google OAuth (`/auth/google`) | Allowed | Allowed | **Only method** (Workspace domain allow-list) | One-tap; staff identity governed by Workspace |
| Email + password | Optional, set from `/account/security` after first sign-in | Optional | No | Fallback when email delivery is slow; never the only factor for staff |
| Magic link | Off | Off | Off | Link-scanner prefetch and cross-device failures; code-only templates |
| Passkeys | Off (Supabase passkeys are experimental, May 2026 beta [V]) | Off | Off | Revisit when GA |
| Anonymous sign-in | Off | Off | Off | No use case; abuse surface |

**Verification prerequisites (enforced by API guards, consumed by Agents 2/3):**

| Action | Requires |
|---|---|
| Any business endpoint | `bootstrap` complete (row in `users`, Terms + Privacy notice + 18+ recorded) |
| Place a pre-order (`/checkout/preorders`) | `phoneVerified` |
| Create organisation | `phoneVerified` (Agent 2 §11) and verified email (invitations and statutory notices go to email) |
| Accept a team invitation | Verified email equal to the invited address |
| Publish first batch / add payout account | OWNER has a verified TOTP factor (K-9) |

---

## 3. OTP verification (checklist 2)

### 3.1 Delivery architecture

```
Browser ──signInWithOtp({phone, captchaToken})──► Supabase Auth (ap-south-1)
                                                   │  Send SMS hook (HTTP, Standard Webhooks signed, ≤5 s budget)
                                                   ▼
                     POST https://<api-service>.a.run.app/v1/internal/auth-hooks/send-sms   (Cloud Run URL directly, not via the
                          Hosting rewrite: one hop less, no dependency on the API domain; NestJS, asia-south1, min 1, startup CPU boost)
                       1 verify webhook signature + timestamp
                       2 normalise phone → +91 mobile only (else 400 JSON error)
                       3 per-phone + global budget counters (Redis); idempotency on webhook-id
                       4 MSG91 send with DLT template id (3 s timeout); 5xx → 503 + retry-after
Browser ◄────────────────── verifyOtp({phone, token, type:'sms'}) ──► session cookies (@supabase/ssr)
```

Facts this design rests on:

| Fact | Status |
|---|---|
| Supabase built-in SMS providers: MessageBird, Twilio, Vonage, TextLocal (community). WhatsApp channel only with Twilio / Twilio Verify | [V] Supabase phone-login docs |
| Textlocal India platform decommissioned 31 Oct 2025 | [V] textlocal.com notice (via search) |
| Send SMS hook is available on Free and Pro; HTTP hooks must finish within 5 s; 429/503 retried up to 3× with 2 s back-off; responses must be `application/json`; payload ≤ 20 KB; payload has `user` and `sms.otp` | [V] Supabase auth-hooks docs |
| Supabase names Msg91 as an India alternative for the hook | [V] Send SMS hook docs |
| Twilio SMS to India: $0.0832/segment, plus optional $0.025 "SMS pumping protection" | [V] twilio.com/en-us/sms/pricing/in |
| Twilio requires your own DLT company + sender-ID registration before sending SMS in India | [S] Twilio India guidelines (via search). Whether Twilio **Verify** avoids DLT: [UNVERIFIED] |
| MSG91 India SMS ~₹0.13–0.25 per SMS + 18 % GST, pay-as-you-go | [S] third-party price summaries; confirm on msg91.com |

Decision K-3 stands: hook + MSG91. **Fallback** if DLT approval slips past the launch date: email-OTP sign-in for the pilot, which needs no DLT (§13A.4). Twilio Verify is not a reliable bypass, because Twilio also requires our own DLT registration for Indian SMS [S]. Whether Verify uses pre-registered templates is [UNVERIFIED] (D-2).

### 3.2 TRAI DLT registration (owner: founder/ops, start week 1)

| Step | What | Evidence needed | Typical time / cost |
|---|---|---|---|
| 1. Principal Entity (PE) | Register HunchLabs' legal entity on one operator DLT portal (Jio, Airtel, Vi "Vilpower", BSNL…); the PE ID works across operators | Company PAN, GST certificate or CIN, authorised-signatory letter, signatory ID | ₹5,900 incl. GST on the first portal, other portals free [S Infobip]; Vi states ≤ 72 working hours [S]; others 1–7 business days [S] |
| 2. Header (sender ID) | 6-character alphabetic header for service/transactional traffic, e.g. `HNCHLB` (final string D-1) | Brand/trademark or company-name proof | 1–3 business days [S]. Since the TCCCPR Second Amendment (12 Feb 2025) headers carry a category suffix (`-S` service, `-T` transactional, `-P` promotional, `-G` government) [S, TRAI PR 11/2025 + Chronicle India] |
| 3. Content templates | Register exact text with `{#var#}` placeholders, category **Service-Implicit** (OTP for our own platform; "Transactional" is reserved for banks) [S vendor guidance] | — | 1–7 business days [S] |
| 4. Telemarketer binding | Authorise MSG91's telemarketer ID on the PE (chain declaration; TRAI traceability framework live since Dec 2024 [V TRAI PR 92/2024 via search]) | — | Same day |
| 5. URLs / call-back numbers | Avoid URLs in OTP SMS. Any URL or call-back number must be whitelisted and pre-tagged (`#url#`, `#cbn#`) in the template (TRAI directions of 20 Aug 2024 and 18 Nov 2025) [V TRAI directions via search] | — | — |

**OTP template (register exactly; the last line enables Chrome WebOTP autofill):**

```
{#var#} is your HunchLabs verification code. It expires in 5 minutes. Do not share it with anyone.

@<domain> #{#var#}
```

The `@<domain>` line may be treated as a URL by operators: whitelist the domain in DLT anyway (spike S-6). Later templates (dispatch/refund notices requested by Agents 2/3) go through the same registration; Agent 3 owns their text. TRAI notified a TCCCPR Third Amendment on 18 Sep 2026 and a Fourth Amendment on 4 Nov 2026 [S]; the TRAI PDFs were image-only and could not be read in this session, so their effect on service SMS is [UNVERIFIED] (spike S-6).

### 3.3 WhatsApp OTP (phase 2)

| Question | Answer |
|---|---|
| Native in Supabase? | Only with Twilio / Twilio Verify [V]. For MSG91 or a Meta Cloud API BSP, deliver WhatsApp inside our Send SMS hook (Supabase lists "alternate channels such as WhatsApp" as a hook use case [V]) |
| How does the hook know the user chose WhatsApp? | [UNVERIFIED] whether the hook payload carries a channel field. Plan: policy "WhatsApp first if the number is known WhatsApp-capable, SMS fallback after 20 s or on failure", or a short-lived Redis flag set by our own `/v1/auth/otp-channel` call before `signInWithOtp` (spike S-3) |
| Cost | Meta authentication template ≈ ₹0.115 per delivered message for Indian businesses; "authentication-international" ≈ ₹2.50 if billed outside India [S Interakt/telecrm citing Meta rate card]. BSP markup extra |
| DLT? | Not applicable: TCCCPR covers telecom SMS/voice, not OTT messaging (reasoned) |
| Prerequisites | Meta Business verification, WhatsApp Business number, approved authentication template (copy-code button). D-4 |

### 3.4 OTP parameters

| Parameter | Email OTP | SMS OTP | Where set | Note |
|---|---|---|---|---|
| Length | 6 digits | 6 digits | Supabase Auth config | UI already renders 6 boxes (`OtpInput`) |
| Expiry | **600 s** | **300 s** | Email OTP expiration (`[auth.email] otp_expiry`), SMS OTP expiry (Phone provider settings) | Supabase default expiry is 1 h [V]; shortened because a 6-digit code valid for an hour is brute-forceable across IPs. 300 s tolerates Indian SMS delivery lag |
| Resend cooldown | 60 s per user | 60 s per user | Supabase per-user window (custom SMTP `smtp_max_frequency`, `sms_max_frequency`) [V] | UI timer must be 60 s (today 28 s) |
| Per-IP request limit | 30 / 5 min / endpoint (default) | same | `rate_limit_otp` [V] | Carrier-grade NAT: keep default, rely on CAPTCHA |
| Per-IP verify limit | 30 / 5 min (default) | same | `rate_limit_verify` [V] | |
| Per-phone send cap | — | **5 / hour, 10 / day** | Our hook (Redis) | Returns error; UI says "too many codes, try email or wait" |
| Project-wide send limit | 300 / hour (prod), 50 (staging) | 300 / hour (prod), 50 (staging) | `rate_limit_email_sent`, `rate_limit_sms_sent` (defaults 30/h after custom SMTP, 30/h SMS) [V] | Must be raised before launch or sign-ups stall |
| Global SMS budget breaker | — | 2,000 / day prod (tunable) | Our hook | Above it: reject new-number OTPs, alert on-call, existing users fall back to email |
| Failed-verify lockout per code | [UNVERIFIED] whether Supabase invalidates a code after N wrong attempts | | | Compensating controls: 6 digits, ≤ 10 min expiry, per-IP verify limit, a new send invalidates the old code. Residual risk accepted for MVP; S-3 asks Supabase |

### 3.5 Abuse, SMS-pumping and toll-fraud defences

| Control | Detail |
|---|---|
| +91 mobile allow-list | Hook rejects anything not matching `^\+91[6-9]\d{9}$`; `before_user_created` Postgres hook rejects sign-ups whose phone is present and not `+91[6-9]…` (email/Google sign-ups have no phone and pass). Removes international premium-route pumping, the main economic driver. Hook function: `grant execute … to supabase_auth_admin`, revoke from `public`, `anon`, `authenticated` (standard Supabase hook grants) |
| Hook availability | If the API is down, phone OTP fails (hook errors surface as sign-in errors). Prod `api` min 1 instance + startup CPU boost; uptime check on the hook path; UI offers email OTP as the fallback on any SMS error. Staging runs min 0 and accepts occasional cold-start failures |
| CAPTCHA | Cloudflare **Turnstile** (Supabase supports hCaptcha and Turnstile [V]); token passed as `options.captchaToken` on sign-up, OTP request, password sign-in and password reset. Managed/invisible mode |
| Rate limits | Supabase per-IP limits (above) + our per-phone caps + global breaker |
| Budget alerts | MSG91 low-balance alert; Cloud Monitoring alert on hook `sms_sent` counter > 2× 7-day average per hour |
| Logging | Phone stored as salted SHA-256 in logs; `redaction.ts` already redacts `phone`/`phoneE164` |
| Unconfirmed-user cleanup | Nightly job deletes `auth.users` with no `public.users` row older than 7 days (abandoned sign-ups; minimisation) |

---

## 4. Recovery, contact changes, linking and sessions (checklist 3)

### 4.1 Recovery matrix

| Situation | Flow | Supabase API |
|---|---|---|
| Email account, forgot password | "Can't sign in?" → "Email me a code". Signs the user in with an email OTP, then offers "Set a new password". All other sessions are signed out | `signInWithOtp({email})` → `verifyOtp({type:'email'})` → `updateUser({password})` → `signOut({scope:'others'})` |
| Email account, explicit reset | `resetPasswordForEmail(email, {captchaToken})`; template sends a **code** (`{{ .Token }}`) → `/auth/reset` | `verifyOtp({email, token, type:'recovery'})` → `updateUser({password})` |
| Phone-only account | No password exists. Recovery = phone OTP | `signInWithOtp({phone})` |
| Phone-only, phone lost/changed | Self-serve impossible. Support-assisted recovery: requester proves ownership (pre-order number + payment UTR last 6 + delivery pincode); `admin.user:recover` by SUPPORT, **approved by a second staff member**; all sessions revoked; contact replaced via Admin API; email notice if any | `auth.admin.updateUserById` (API only, secret key) |
| Seller with lost phone and email | Same support path plus KYB re-verification (Agent 2) before payouts resume | |
| Recycled Indian number (DoT reassigns disconnected numbers; exact rule [UNVERIFIED]) | If a phone-only account inactive > 12 months signs in, show a masked-name confirmation ("Is this you, A*** M.?"). "No" → detach the phone from the old account (old account kept, recoverable via support) and start fresh | API flow `POST /v1/me/not-my-account` |

Account-recovery prompts nudge phone-only buyers to add an email ("so you can recover your account").

### 4.2 Changing email or phone

| Change | Requirement | Flow | Notes |
|---|---|---|---|
| Email | Recent auth (≤ 10 min) | `updateUser({email})`; "Secure email change" on: confirmation to old **and** new address [Supabase setting] | On completion the API re-syncs `users.email_*` and emits `user.contact_changed`. Old address gets a security notice |
| Phone | Recent auth (≤ 10 min); max 2 changes / 30 days (Agent 2 A1-7) | `updateUser({phone})` → OTP to new phone → `verifyOtp({type:'phone_change'})` | Email notice if the account has an email |
| Add first email / phone | Same as change | | Makes recovery possible; links both identifiers to one user |
| Conflict (identifier already on another account) | Supabase returns an error | UI: "This number is already linked to another HunchLabs account. Sign in with it instead." No merge | Support-assisted merge is out of MVP scope |

### 4.3 Account linking (same person via Google and phone)

| Case | Behaviour |
|---|---|
| Email OTP user later uses Google with the same email | Supabase links automatically (same email) [V] |
| Phone-first user later taps "Continue with Google" | Creates a **new** user (no shared identifier). Prevent: the post-auth router detects "brand-new user with a Google identity" and shows "Already pre-ordered with your phone? Sign in with phone, then connect Google in Account settings", with a "Cancel this new account" button that deletes the just-created auth user |
| Connect Google from Account settings | `linkIdentity({provider:'google'})`; requires **manual linking enabled** (beta) [V] |
| Unlink | Allowed only with ≥ 2 identities [V]; staff Google identity cannot be unlinked |

Uniqueness: Supabase keeps phone and email unique per user, which gives Agent 2 "one account per verified phone" (A1-7).

### 4.4 Sessions

| Setting | Value | Rationale / source |
|---|---|---|
| Access-token (JWT) lifetime | **900 s** | Supabase recommends 5 min–1 h [V]; shortens the window for a leaked token |
| Refresh tokens | Rotation on, reuse interval 10 s (default), reuse detection on | Refresh tokens never expire, single use; reuse outside the window revokes the session [V] |
| Inactivity timeout | **90 days** (Pro feature [V]) | Dispatch can be 6–10 weeks after a pre-order; buyers must not be signed out in between |
| Time-box | Off for users. Staff: enforced by the API (below) | Project-wide setting cannot distinguish staff [V] |
| Single session per user | Off | Buyers use phone + laptop |
| Revocation check in API | Every authenticated request checks that `session_id` exists in `auth.sessions` and is not past `not_after` (cached 60 s in Redis; uncached for `@Sensitive()` routes) | A revoked session's access token otherwise stays valid until `exp` [V: "row missing = signed out"] |
| Suspension | `users.status = SUSPENDED` checked on every request (no cache) + `auth.admin.updateUserById(id, {ban_duration})` to stop refreshes | Immediate effect regardless of JWT |
| Sign out | This device: `signOut()`. Everywhere: `signOut({scope:'global'})`. Other devices: `signOut({scope:'others'})` | Exposed in `/account/security` |
| Session list | `/account/security` lists sessions (created, last refreshed, user agent, coarse IP) read via the API from `auth.sessions` | Per-session revoke is not offered at MVP (no supported API) |
| Staff sessions | API rejects staff requests if session age > 12 h or idle > 60 min (from `auth.sessions.created_at/refreshed_at`) | Admin hardening (§8.3) |

---

## 5. Account model, onboarding, invitations, roles (checklist 4)

### 5.1 Post-authentication router (`/auth/continue`, server component)

```
after any successful sign-in (OTP verify, password, OAuth callback):
  me = GET /v1/me
  if !me.provisioned or me.needsConsent        → /onboarding/consent   (Terms + Privacy notice + 18+, unticked)
  if pendingInvite cookie                      → /auth/invite?token=…
  if safe redirect param (same-origin path)    → redirect               (e.g. back to a batch checkout)
  if me.primaryIntent == null                  → /onboarding            (Buyer / Seller choice, "Not now" = BUYER)
  if SELLER and memberships == 0               → /onboarding/seller     (Agent 2's org form → POST /organisations)
  if memberships > 0 and lastContext is an org → /workspace/{slug}
  else                                         → /                      (buyer home)
```

The consent step is skipped when the sign-up form already captured it (OTP flows): the form sends `termsVersion`, `privacyVersion`, `ageConfirmed` to `POST /v1/me/bootstrap` right after `verifyOtp`. Google sign-ups that start on `/auth/signin` hit the interstitial. Declining deletes the just-created auth user.

### 5.2 Onboarding per path

| Path | Steps | Blocking? |
|---|---|---|
| **Buyer** (incl. inline checkout) | Phone OTP → bootstrap (consent) → name → back to `redirect`. City/state/interests and marketing opt-ins (separate, unticked) are optional afterwards | Only phone + name + consent block checkout (Agent 3 G23: ≤ 3 screens) |
| **Seller** | Email OTP or Google → bootstrap → `primaryIntent=SELLER` → verify phone (if not yet) → Agent 2's organisation form (`POST /organisations` creates org + OWNER membership in one transaction) → workspace with KYB checklist (Agent 2) → MFA enrolment prompt, mandatory before first payout account / batch publish | Org creation needs verified email and phone |
| **Invited member** | Email link → `/auth/invite?token` → preview (org name, role, masked invitee email, expiry) → sign in/up with the invited email (prefilled email OTP or Google) → `POST /v1/invitations/accept` → workspace | Email must match |
| **Buyer → seller later** | "Start selling" anywhere → `/onboarding/seller` | Same as seller |
| **Staff** | Provisioned by SUPER_ADMIN (role assignment on an existing Workspace-email user) → admin sign-in → TOTP enrolment forced | No self sign-up |

Existing `apps/web/src/app/(auth)/onboarding/page.tsx` keeps its shell and step UI; the seller step-2 org fields move to Agent 2's form, and `completeOnboarding`/`completeBuyerOnboarding` call `PATCH /v1/me` and Agent 2's API instead of localStorage.

### 5.3 Team invitations (auth side + lifecycle, owned here)

| Rule | Value |
|---|---|
| Token | 32 random bytes, base64url; only `SHA-256(token)` stored (`invitations.token_hash`, existing column) |
| Expiry | 7 days; resend rotates the token and resets expiry |
| Uniqueness | One open invitation per (organisation, email) — partial unique index |
| Who can invite | `member:manage`; ADMIN cannot invite or promote to OWNER/ADMIN; nobody can invite as OWNER (ownership transfer is a separate step-up flow) |
| Rate limit | 50 invitations / org / day |
| Acceptance | Authenticated; `actor.emailVerified` and `lower(actor.email) == invitation.email_normalized`; not expired/revoked/accepted; creates `Membership(ACTIVE)` in the same transaction as `accepted_at`; emits `invitation.accepted`, `membership.created` |
| Mismatch | 403 `INVITE_EMAIL_MISMATCH`: "This invitation was sent to m***@korafoods.in. You are signed in as …" with "Switch account" |
| Phone-only invitee | Must add and verify the invited email first (§4.2) |
| Preview endpoint | `GET /v1/invitations/preview?token=` is public, Turnstile-protected, rate-limited, returns org name, role label, masked email, expiry only |
| Email | Worker queue `team-invitation-email` (repurposes `WORKER_QUEUES.INVITATION_DISPATCH`), template `workspace_invitation` (exists) |

### 5.4 Role & permission catalogue (`packages/auth/src/permissions.ts`, replaces the research catalogue)

**Org roles (Prisma enum `OrganisationRole`).** Migration map: `RESEARCHER → MANAGER`, `ANALYST → OPERATIONS`, others unchanged.

| Role | UI label | Intent |
|---|---|---|
| OWNER | Owner | Legal/KYB holder; payouts; ownership; delete org. ≥ 1 per org; MFA mandatory |
| ADMIN | Admin | Runs the workspace; everything except payouts, batch cancel, ownership, deletion |
| MANAGER | Batch manager | Products, batches, media, dispatch, grievances |
| OPERATIONS | Operations | Dispatch exports and finance read-out |
| VIEWER | Viewer | Read-only, no buyer PII |

**Org permissions** (names from Agent 2 A1-3 adopted verbatim, plus identity ones):

| Permission | OWNER | ADMIN | MANAGER | OPERATIONS | VIEWER | Step-up |
|---|---|---|---|---|---|---|
| `workspace:manage` (org profile/settings) | ✓ | ✓ | | | | |
| `workspace:transfer_ownership` | ✓ | | | | | ⬆ |
| `workspace:delete` | ✓ | | | | | ⬆ |
| `member:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `member:manage` (invite, role change, remove; ADMIN limited to MANAGER/OPERATIONS/VIEWER targets) | ✓ | ✓ | | | | ⬆ when removing an OWNER/ADMIN |
| `audit:read` (org audit log) | ✓ | ✓ | | | | |
| `seller_profile:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `seller_profile:manage` | ✓ | ✓ | | | | |
| `payout_account:manage` | ✓ | | | | | ⬆ |
| `product:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `product:write`, `product:submit`, `media:upload` | ✓ | ✓ | ✓ | | | |
| `batch:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `batch:write`, `batch:submit`, `batch:manage` | ✓ | ✓ | ✓ | | | |
| `batch:publish` | ✓ | ✓ | | | | |
| `batch:cancel` | ✓ | | | | | ⬆ |
| `preorder:read` (aggregates, masked) | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `preorder:read_pii` | ✓ | ✓ | | | | |
| `dispatch:manage` | ✓ | ✓ | ✓ | | | |
| `dispatch:export` (manifest with PII) | ✓ | ✓ | | ✓ | | ⬆ |
| `finance:read` | ✓ | ✓ | | ✓ | | |
| `grievance:respond` | ✓ | ✓ | ✓ | | | |
| `billing:read` | ✓ | ✓ | | | | |
| `billing:manage` | ✓ | ✓ | | | | |

Resolved with Agent 2 (Plan 02 §15.1 A1-4): OPERATIONS does **not** get `preorder:read_pii`. The in-app manifest shows masked addresses; labels and the address file come only through `dispatch:export` (step-up, audited).

**Platform roles (Prisma enum `PlatformRole`; existing contract values kept):** `SUPPORT`, `MODERATOR`, `FINANCE`, `SUPER_ADMIN`.

| Platform permission | SUPPORT | MODERATOR | FINANCE | SUPER_ADMIN | Step-up |
|---|---|---|---|---|---|
| `admin.user:read` (masked) | ✓ | ✓ | ✓ | ✓ | |
| `admin.user:pii_reveal` (audited, reason required) | ✓ | | ✓ | ✓ | ⬆ |
| `admin.user:suspend` | | | | ✓ | ⬆ |
| `admin.user:recover` (contact replacement; second approver required) | ✓ (requester) | | | ✓ (approver) | ⬆ |
| `admin.dpr:manage` (data-principal requests) | ✓ | | | ✓ | |
| `admin.staff:manage`, `admin.flags:manage` | | | | ✓ | ⬆ |
| `admin.audit:read` | | | | ✓ | |
| `admin.moderation:decide`, `admin.risk:decide` | | ✓ | | ✓ | |
| `admin.seller:manage`, `admin.batch:intervene` | | ✓ | | ✓ | ⬆ |
| `admin.catalog:manage` | | ✓ | | ✓ | |
| `admin.grievance:manage` | ✓ | | | ✓ | |
| `admin.finance:read` | | | ✓ | ✓ | |
| `admin.refund:execute`, `admin.payout:approve` (approver ≠ requester) | | | ✓ | | ⬆ |

Deny by default. Buyer-owned resources (own pre-orders, addresses, profile) use ownership checks (`resource.userId === actor.userId`), not permissions.

---

## 6. Authorization architecture (checklist 5)

### 6.1 Where each check lives

| Layer | Responsibility | Not responsible for |
|---|---|---|
| Supabase Auth | Credentials, OTP, OAuth, MFA factors, sessions, JWT issuance | Anything about orgs, roles, money |
| Next.js middleware (`apps/web/src/middleware.ts`, admin equivalent) | Refresh session cookies with `getClaims()`; redirect unauthenticated users away from protected prefixes (`/workspace`, `/onboarding`, `/account`, `/orders`, `/checkout`); set `Cache-Control: private, no-store` on any response that sets cookies | Authorization decisions (UX only) |
| Next.js server components / actions | Read the access token (`getSession()` only to forward the raw token, per Supabase guidance [V]) and call the API | Reading Postgres or Supabase Data API |
| **NestJS API** | **All authorization**: JWT verification, user status, session validity, membership/role/permission, ownership, MFA/step-up, staff roles, rate limits | — |
| Postgres | Defence in depth: RLS on + no policies, grants revoked from `anon`/`authenticated`, Data API off | Tenant logic (no per-row policies at MVP) |

**RLS as tenant defence in depth (per-row policies with `set_config('app.user_id')`)** is deferred: it conflicts with the transaction pooler, Prisma's connection reuse and the BYPASSRLS runtime role, and the old schema doc already says "only after a tested database role/session context has been designed". Cross-tenant integration tests are the compensating control. Revisit after M4.

### 6.2 JWT verification in NestJS (`apps/api/src/modules/identity/`)

```ts
// supabase-jwt.verifier.ts (sketch)
const JWKS = createRemoteJWKSet(new URL(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`), {
  cooldownDuration: 30_000, cacheMaxAge: 10 * 60_000,
});
const { payload } = await jwtVerify(token, JWKS, {
  issuer: `${env.SUPABASE_URL}/auth/v1`,
  audience: 'authenticated',
  algorithms: ['ES256', 'RS256'],
  clockTolerance: 30,
});
if (payload.role !== 'authenticated' || payload.is_anonymous) throw Unauthorized();
```

| Rule | Detail |
|---|---|
| Keys | Migrate each project to asymmetric **ES256** signing keys; JWKS at `/auth/v1/.well-known/jwks.json` [V]. Supabase edge caches JWKS 10 min, clients may cache 10 more; urgent revocation needs a cache bust [V] → API exposes an internal `POST /v1/internal/jwks/refresh` |
| `SUPABASE_URL` | Must be the URL the token's `iss` uses. With the prod custom domain (`auth.<domain>`), verify against the issuer actually emitted (spike S-5) |
| Legacy | Remove `SUPABASE_JWT_SECRET` and `SUPABASE_ANON_KEY` from `.env.example` / `env.ts`; disable legacy keys after migration (Supabase deprecation late 2026 / early 2027, sources disagree [V]) |
| Header | `Authorization: Bearer <access_token>` only. The API sets no cookies and reads none → no CSRF surface; CORS allow-list exact origins, `credentials: false` |
| Who calls | Browser (client components, via `@hunchlabs/api-client`, which already supports `getAccessToken` and `X-Organisation-Id`) and Next.js server (forwarding the user's token to `API_INTERNAL_BASE_URL`, the Cloud Run URL) |

### 6.3 Request pipeline and what other modules can rely on

```
AuthGuard (global, @Public() opt-out)
  → verify JWT → load users row (by id = sub) → status ACTIVE? → session valid? → sync contact if JWT email/phone ≠ row
  → req.actor: AuthenticatedActor
ConsentGate (global): actor.provisioned && consent current, else 403 CONSENT_REQUIRED (identity endpoints exempt)
TenantContextGuard (org routes): X-Organisation-Id or :organisationId → ACTIVE membership → role → permissions; non-member → 404
PermissionGuard  @RequirePermissions('batch:write')
StaffGuard       @RequirePlatformPermissions('admin.refund:execute')   (+ MfaGuard aal2 implicitly)
StepUpGuard      @RequireStepUp({ maxAgeSec: 300 })                   → 401 STEP_UP_REQUIRED
VerifiedGuard    @RequireVerified('phone' | 'email')                  → 403 PHONE_VERIFICATION_REQUIRED / EMAIL_VERIFICATION_REQUIRED
```

`AuthenticatedActor` (extends `packages/auth` interface):

| Field | Source | Notes |
|---|---|---|
| `userId` | JWT `sub` = `users.id` | Internal UUID; safe in events |
| `sessionId` | JWT `session_id` [V] | |
| `aal` | JWT `aal` (`aal1`/`aal2`) [V] | `mfaVerified = aal === 'aal2'` |
| `amr` | JWT `amr` `[{method, timestamp}]`, newest first [V] | Step-up uses the newest `totp` entry's timestamp |
| `email`, `emailVerified` | `users.email_normalized`, `users.email_verified_at != null` (copied from `auth.users.email_confirmed_at`) | JWT has **no** `email_verified` claim [V] — never read it from `user_metadata` |
| `phone`, `phoneVerified` | `users.phone_e164`, `users.phone_verified_at != null` (from `auth.users.phone_confirmed_at`) | |
| `status` | `users.status` | Checked every request |
| `platformRoles`, `platformPermissions` | `platform_role_assignments` | Empty for non-staff |
| `mfaEnrolled` | verified factor exists (`auth.mfa_factors`) | |
| `primaryIntent`, `provisioned`, `needsConsent` | `users` / `consent_records` | |
| `sellerAccessGranted` | `users.seller_access_granted_at` | Beta invite gate (Agent 3 G1) |

`TenantContext` = `{ organisationId, membershipId, userId, role, permissions }` (existing interface plus `membershipId`).

### 6.4 Reading `auth.*` from the API

The runtime DB role (`prisma`, BYPASSRLS, per Supabase's Prisma guide [V]) does not own `auth` tables. Two `SECURITY DEFINER` functions owned by `postgres` in a non-exposed schema `identity_private` with `search_path` pinned:

- `identity_private.auth_user_snapshot(uuid)` → id, email, phone, email_confirmed_at, phone_confirmed_at, identities (provider, created_at, last_sign_in_at), has_verified_totp.
- `identity_private.session_state(uuid)` → exists, created_at, refreshed_at, not_after, user_agent, ip.
- `identity_private.user_session_ips(uuid, timestamptz)` → distinct session IPs since a date, hashed before they leave the function (risk feed, §15.1).

`EXECUTE` granted to `prisma` only; revoked from `public`, `anon`, `authenticated`. Whether `postgres` can read `auth.sessions`/`auth.mfa_factors` on hosted Supabase today: spike S-5.

---

## 7. MFA, step-up and admin hardening (checklist 6)

### 7.1 MFA policy

| Who | Factor | Enforcement |
|---|---|---|
| Buyers | Optional TOTP | Opt-in users must reach aal2 ("opted-in users only" pattern [V]) |
| Seller OWNER | **TOTP mandatory** before first payout account (`payout_account:manage`) or first `batch:publish`; enrol up to 2 authenticators | API returns 403 `MFA_ENROLMENT_REQUIRED`; UI routes to `/account/security/mfa` |
| Seller ADMIN/MANAGER/OPERATIONS | Optional; required at the moment they perform a ⬆ action | Same error, then enrol |
| Platform staff | **TOTP mandatory on every request** (aal2) | `MfaGuard` on all `/v1/admin/*`; admin app blocks UI until aal2 |

Supabase MFA supports TOTP and phone [V]; Phone MFA is the paid "Advanced MFA" add-on ($75/mo first project [V]); no add-on is listed for TOTP. MFA challenge/verify is limited to 15/min per IP (not configurable) [V]. MFA/password verification-attempt hooks need the Team plan [V] — not used. Lost authenticator: seller → support-assisted factor reset (`auth.admin.mfa.deleteFactor`) after the §4.1 identity check + 72 h payout cooling-off (Agent 2); staff → SUPER_ADMIN reset with second approver.

### 7.2 Step-up

`StepUpGuard({maxAgeSec: 300})` passes when `aal === 'aal2'` **and** the newest `amr` entry with `method === 'totp'` has `timestamp ≥ now − 300`. Otherwise 401 `STEP_UP_REQUIRED` with `{ requiredAal: 'aal2', maxAgeSec: 300 }`; the client runs `mfa.challengeAndVerify()` and retries with the new token. Buyer-side sensitive actions (change email/phone, delete account, set password) use **recent primary auth** instead: newest `amr` entry of any method ≤ 600 s, else re-verify by OTP (`RecentAuthGuard`).

Step-up applies to every ⬆ in §5.4 and Agent 2's A1-6 list: payout account add/change, batch cancel, manifest PII export, payout approval, manual refund, seller suspension, batch force-fail.

### 7.3 Admin console (`apps/admin`) hardening

| Control | Detail |
|---|---|
| Separate origin | `admin.<domain>`, own App Hosting backend, host-only cookies (no session sharing with web) |
| Sign-in | Google only; `queryParams.hd=<workspace-domain>` as a hint plus **server-side** check: email domain in `STAFF_EMAIL_DOMAINS` **and** an active `PlatformRoleAssignment`. Anyone else → signed out, generic 403 page |
| MFA | aal2 required before any data loads; enrolment forced on first sign-in |
| Session limits | 12 h absolute, 60 min idle (API-enforced, §4.4) |
| API | All admin routes under `/v1/admin/*` with `StaffGuard` + `MfaGuard`; every call writes `audit_logs` (actor, action, resource, requestId, reason for PII reveal) |
| Least privilege | Roles in §5.4; maker-checker for recovery and payouts |
| Headers | CSP `default-src 'self'`, `frame-ancestors 'none'`, `X-Robots-Tag: noindex` |
| Secrets | Admin app holds only the publishable key; never the Supabase secret key |
| Break-glass | One SUPER_ADMIN account on a separate Workspace user, TOTP seed in a sealed vault, use alerts on sign-in |
| Workspace side | Enforce Google 2-Step Verification for all staff Workspace accounts |
| Phase 2 | Network gate: move admin to Cloud Run with IAP (`gcloud run deploy --iap` exists [V]) or Cloud Armor IP allow-list via an ALB |

---

## 8. Privacy & compliance for identity data (checklist 7)

### 8.1 Regulatory status (as of 2026-12-23)

| Instrument | Status relevant to identity | Source |
|---|---|---|
| DPDP Act 2023 | Enacted 11 Aug 2023; "child" = under 18 (s.2(f)); verifiable parental consent and no tracking/targeted ads for children (s.9); rights to access, correction, erasure, grievance, nomination (ss.11–14) | Act text (not re-fetched; MeitY PDF returned 403) |
| DPDP Rules 2025 | Notified 13/14 Nov 2025. Phase 1 (14 Nov 2025): definitions, Data Protection Board. Phase 2 (one year after notification, Nov 2026): Consent Manager registration (Rule 4). **Phase 3 (18 months after notification): Rules 3, 5–16, 22, 23 — notice, security, breach intimation, retention/erasure, children, rights, grievance.** Sources give 13 or 14 May 2027 (Gazette G.S.R. 846(E) dated 13 Nov 2025, published 14 Nov); **plan to 13 May 2027**, the date Plan 02 also uses | [V] PIB explainer 17 Nov 2025; [S] SCC Online, Chambers/Mondaq |
| Rule 3 notice | Standalone, plain-language, itemised data + purposes, how to withdraw consent, how to exercise rights and complain | [S] SCC Online |
| Rule 6 security | Encryption/tokenisation, access control, logging, backups | [S] |
| Rule 7 breach | Inform affected principals without delay; report to the Board (72 h detailed report per Rule 7(2) [UNVERIFIED against gazette]) | [S] |
| Rule 8 retention | Erase when purpose is served unless law requires retention; 48 h prior notice before purpose-expiry erasure (Third Schedule classes); **retain processing logs ≥ 1 year** | [S] |
| Rule 10 children | Verifiable consent of an adult parent, identity/age checks, DigiLocker-type tokens allowed | [S] |
| Rights response | Within 90 days | [V] PIB explainer |
| Penalties | Up to ₹250 cr (security safeguards), ₹200 cr (breach notification; children) | [V] PIB explainer |
| CERT-In Directions (28 Apr 2022) | Report specified incidents within **6 hours**; keep ICT logs for a rolling **180 days within Indian jurisdiction**; sync clocks to NIC/NPL NTP or traceable sources | [V] CERT-In PDF |

### 8.2 Design consequences

| Topic | Decision |
|---|---|
| Notice & consent at sign-up | **Unticked** checkbox: "I am 18 or older and agree to the Terms and Privacy Notice (vX)". Today it is pre-ticked (`auth-forms.tsx`: `useState(true)`) → fix. Recorded as `consent_records` rows (purpose `terms_of_service`, `privacy_notice`) with notice version, surface, timestamp, hashed IP/UA |
| Marketing consent | Separate, unticked, per purpose and channel (Agent 3 G6): `hunchlabs_marketing`, `share_with_seller`, `whatsapp_updates`, `review_publish` × `email`/`whatsapp`/`sms`. Withdraw in ≤ 2 taps from `/account/privacy` and every message footer |
| Consent store | Append-only `consent_records` (grant and withdrawal are separate rows; current state = latest row per subject × purpose × channel); supports non-user subjects (waitlist, interest lists) |
| Age | 18+ self-declaration only (K-15, D-5). If we learn a user is a minor: suspend, refund via Agent 2, erase |
| Data-principal rights | `/account/privacy`: download my data (async export, emailed link valid 24 h), correct profile, delete account, grievance form, nominate a person (s.14). Tracked in `data_principal_requests` with `due_by = received + 90 days`; admin queue `admin.dpr:manage` |
| Erasure | §8.3 |
| Grievance / DPO contact | Published on `/legal#privacy` and in the notice (D-8). Supabase/Google/Resend/MSG91/PostHog listed as processors |
| Logs | Application and auth logs routed to a Cloud Logging bucket in `asia-south1` with **400-day retention** (covers CERT-In 180 days in India and DPDP ≥ 1 year). App Hosting runs in Singapore; its request logs are routed by Log Router sink to the same Mumbai bucket (spike S-1 confirms the sink can capture them) |
| Supabase-side logs | Supabase Pro keeps logs 7 days and auth audit logs 7 days [V]. Keep "write audit logs to database" on [V] and have a nightly worker job copy `auth.audit_log_entries` to our `auth_audit_archive` table (DB is in Mumbai), 400-day retention, then prune. Log Drains exist on Pro+ [V] (price not checked) as the alternative. Whether this satisfies CERT-In for Postgres/Auth logs: [LAWYER] (D-8) |
| Breach runbook | `infra/runbooks/incident-response.md`: CERT-In 6 h, DPDP Board + affected users; contact list |
| Cross-border | Supabase (Mumbai), Cloud Run (Mumbai), App Hosting (Singapore, no DB), PostHog (EU/US, pseudonymous IDs only), Resend (US). DPDP restricts transfers only to countries the government blacklists (s.16; none known) — [LAWYER] confirm |

### 8.3 Account deletion and retention

| Step | Detail |
|---|---|
| Request | `POST /v1/me/deletion-request` (RecentAuthGuard). Runs every registered `ErasureBlockerPort` — Agent 2 implements `PreorderRetentionPort.canErase(userId)` (A1-8): active pre-orders, open refunds, sole OWNER of an org with live batches or pending payouts |
| Blocked | Response lists blockers ("Your pre-order for … dispatches by …"); request stays `PENDING_BLOCKERS` and re-checks daily |
| Grace | `status = PENDING_DELETION`, sessions revoked, 14-day cancel window (email notice with cancel link) |
| Execute (worker `identity-erasure`) | `auth.admin.deleteUser(id)` (removes auth user, identities, factors); `users` row anonymised in place (email/phone/name null, `deleted_at` set, id kept so financial FKs survive); buyer profile, consents (except the erasure record itself), referral codes deleted; contact hash added to suppression list so marketing never re-adds them |
| Retained | Invoices, payments, refunds, ledger entries and tax documents keep the minimum identifiers required by law (e.g. CGST Act s.36 books retention, generally 72 months from the annual-return due date [UNVERIFIED in this session]) — exact list [LAWYER/CA] (D-8). Agent 2 owns those tables |
| Inactive accounts | Not a Third-Schedule class at MVP scale (thresholds are for very large e-commerce/social/gaming platforms [S]); still: abandoned unprovisioned auth users deleted after 7 days; never-used accounts reviewed after 3 years |

---

## 9. Transactional email for auth (checklist 8)

| Item | Decision |
|---|---|
| Provider | Resend (Pro $20/mo for 50k emails; free tier is 3,000/mo with a 100/day cap — too small for launch) [V] |
| Supabase | Custom SMTP (`smtp.resend.com`), sender `HunchLabs <verify@mail.<domain>>`; raise `rate_limit_email_sent` to 300/h in prod (enabling custom SMTP starts it at 30/h; adjustable) [V] |
| App email | Worker uses Resend's API with the same verified domain; marketing (Agent 3) uses a **different** subdomain (`news.<domain>`) and From address, as Supabase recommends [V] |
| DNS | SPF (`include:` Resend's sender), DKIM (CNAMEs from Resend), DMARC `p=none; rua=…` for 4 weeks → `p=quarantine` → `p=reject`; also align Return-Path. Gmail/Yahoo bulk-sender rules (SPF+DKIM+DMARC, one-click unsubscribe for marketing) apply to Agent 3's traffic [UNVERIFIED in this session; widely published Feb 2024] |
| Templates | Source of truth in `packages/email` (new keys below). A build script `packages/email/scripts/export-supabase-templates.ts` renders Go-template HTML into `supabase/templates/*.html`, referenced by `supabase/config.toml` and pushed with `supabase config push` |
| Content rules | Code only (`{{ .Token }}`), no links except the legal footer; plain layout; no tracking pixels or click tracking in auth mail |

| Supabase template | `packages/email` key | Content |
|---|---|---|
| Confirm signup | `auth_signup_code` | 6-digit code, 10-minute expiry |
| Magic link (also used for OTP sign-in) | `auth_signin_code` | Same, "sign-in" wording |
| Change email address | `auth_email_change_code` | Sent to both addresses (secure change) |
| Reset password | `auth_recovery_code` | Code; "if this wasn't you" |
| Reauthentication | `auth_reauth_code` | Code |
| Invite user | not used (we invite via our own `invitations`) | — |
| (worker) | `security_notice` | Password set/changed, phone/email changed, MFA enrolled/removed, new staff sign-in |
| (worker) | `workspace_invitation` (exists), `account_deletion_scheduled`, `data_export_ready` | |

---

## 10. Platform: hosting, regions, domains, environments, secrets, CI/CD (checklist 9)

### 10.1 Topology

```
                         Cloudflare DNS (DNS-only, grey cloud) + Turnstile + R2 (unchanged)
                                         │
  <domain>, www.<domain> ──► Firebase App Hosting backend "web"   (asia-southeast1, Cloud Run + Cloud CDN)  ─┐
  admin.<domain>         ──► Firebase App Hosting backend "admin" (asia-southeast1)                          │ SSR fetch with user's Bearer token
                                                                                                             ▼
  api.<domain> ──► Firebase Hosting site "api" (rewrite ** → Cloud Run) ──► Cloud Run service "api" (asia-south1, NestJS)
                                                                             │         │
                                                       Cloud Run worker pool "worker" (asia-south1, BullMQ)
                                                                             │         │
                                Upstash Redis (AWS ap-south-1) ◄─────────────┘         ▼
                                                                 Supabase project (ap-south-1): Postgres + Auth (+ Storage if Agent 2 uses it)
  auth.<domain> (prod) ──► Supabase custom domain (Auth, OAuth consent screen branding)
```

| Unit | Runs on | Region | Scaling | Why |
|---|---|---|---|---|
| `apps/web` | **Firebase App Hosting** (Next.js 13.5+ supported; builds with Cloud Build, serves on Cloud Run behind Cloud CDN) [V] | `asia-southeast1` — App Hosting regions are us-central1, us-east4, us-east5, asia-east1, asia-southeast1, europe-west4 [V] | prod `minInstances: 1`, staging 0 | Founder constraint; SSR + middleware need a server runtime |
| `apps/admin` | App Hosting (second backend, root dir `apps/admin`) | `asia-southeast1` | 0 | Same pipeline as web |
| `apps/api` (NestJS) | **Cloud Run service**, existing `infra/deployment/Dockerfile.api` (fixed) | `asia-south1` (Tier 1 pricing [V]) | prod min 1 (Send SMS hook must answer in 5 s), max 10 | Next to the DB; App Hosting only builds Next.js/Angular-style outputs [V] |
| `apps/worker` (BullMQ) | **Cloud Run worker pool** (no HTTP endpoint, manual instance count [V]) | `asia-south1` | 1 instance | Long-lived Redis consumer; cheaper per vCPU-s than a service [V] |
| API public domain | **Classic Firebase Hosting site** with `rewrites: [{source:"**", run:{serviceId:"api", region:"asia-south1"}}]` | global CDN edge | — | Hosting→Cloud Run rewrites support asia-south1 [V]; 60 s timeout [V]; responses default `Cache-Control: private` and `Vary` includes `authorization` [V]; only the `__session` cookie passes [V] (API is cookie-less). **Browser and SSR traffic only.** Server-to-server callers (PA/KYC/logistics webhooks, Supabase Send SMS hook) are configured with the Cloud Run service URL `https://api-<hash>.asia-south1.run.app` directly, which is stable per service name. That keeps the HMAC raw body and signature headers off the Hosting hop, so S-2 does not block A1-9. Ingress stays "all" (the rewrite requires it anyway) |
| Migrations | **Cloud Run job** `migrate` (same API image, `prisma migrate deploy`) triggered by CI | `asia-south1` | on demand | Secrets stay in Secret Manager; enables a static-egress DB allow-list later |
| Redis | Upstash fixed 250 MB ($10/mo [V]), eviction off (BullMQ requires `noeviction`) | AWS `ap-south-1` (availability [UNVERIFIED] — fallback Memorystore Basic 1 GiB, ≈ $0.049/GiB-h in us-central1 → ~$36/mo [V], needs Direct VPC egress) | — | K-12 |

**Latency consequence of K-10.** SSR in Singapore calls the API in Mumbai (~55–70 ms RTT, estimate, measured in spike S-1). Rules: public pages (home, `/b/:code`, brand, SEO) are ISR/static with `revalidate ≤ 600` (Agent 3 A1.6) and personalise client-side; app pages fetch in parallel (no request waterfalls); middleware uses `getClaims()` (local JWKS verification, no network call) [V]. If measured p95 SSR TTFB > 800 ms for app pages, D-3 is revisited.

**Next.js runtime notes.** `next` is `^15.2` but `eslint-config-next` is `^16.5.1` (mismatch, fix in T3). Next 16 renames `middleware.ts` → `proxy.ts`, and a `proxy.ts` is ignored on ≤ 15 [V Supabase Next.js guide]. Stay on 15.x until S-1 proves App Hosting's adapter with 16.

### 10.2 What the Firebase/Supabase constraints change in the baseline

| Baseline (docx v1.1 / README) | Change | Why |
|---|---|---|
| "Managed container platform" for API/worker | Cloud Run (service + worker pool) in the Firebase project's GCP project | Same project as App Hosting; IAM, Secret Manager, billing in one place |
| Cloudflare for DNS, **CDN, WAF** and R2 | Cloudflare keeps DNS (DNS-only records), R2 and Turnstile; **no Cloudflare proxy/CDN in front of App Hosting or Hosting** | App Hosting/Hosting provision Google-managed certificates and their own CDN; proxying breaks issuance (reasoned) |
| Next.js deployment unspecified | App Hosting backends with `apphosting.yaml` per app | Constraint |
| `infra/docker-compose.yml` Postgres + Redis + Mailpit | Local Postgres **replaced by `supabase start`** (Postgres + Auth + mail catcher + Studio); compose keeps Redis only (Mailpit optional for worker mail) | Local parity for auth schema, hooks, roles (`supabase_auth_admin`) and Prisma shadow DB |
| `Dockerfile.api`, `Dockerfile.worker` | Kept, fixed (T4): copy `tsconfig.base.json` and `tooling/`, multi-stage, `node:22-slim` (Prisma engines need OpenSSL; or set `binaryTargets`), non-root user, `pnpm deploy --prod` | They are the Cloud Run images |
| Auth endpoints `/v1/auth/register, /otp/verify, /login, /logout, /refresh` (docx) | **Not built**; Supabase Auth serves these directly to the browser | ADR-004; no custom credential code |
| `sessions`, `VerificationToken` tables (docx) | Not built; `auth.sessions` is the session store | Same |

### 10.3 Domains and cookies

`<domain>` is a placeholder (D-1; examples use `hunchlabs.in`).

| Host | Env | Target |
|---|---|---|
| `hunchlabs.in` (canonical), `www` → 301 apex | prod | App Hosting `web` |
| `admin.hunchlabs.in` | prod | App Hosting `admin` |
| `api.hunchlabs.in` | prod | Hosting site `api` → Cloud Run `api` |
| `auth.hunchlabs.in` | prod | Supabase custom domain ($10/mo [V]; makes the Google consent screen show our domain [V]) |
| `mail.hunchlabs.in` / `news.hunchlabs.in` | prod | Resend sending domains (auth+transactional / marketing) |
| `staging.hunchlabs.in`, `admin.staging…`, `api.staging…` | staging | Same pattern; Supabase default `*.supabase.co` URL (no custom domain) |

| Cookie | Set by | Scope | Attributes |
|---|---|---|---|
| `sb-<ref>-auth-token` (chunked `.0`, `.1` when large) | `@supabase/ssr` in web | **host-only** apex (no `Domain=`) | `Path=/`, `SameSite=Lax`, `Secure`; not HttpOnly (the browser client must read it) |
| same name | admin | host-only `admin.` | Separate session; never shared with web |
| `sb-<ref>-auth-token-code-verifier` | PKCE during OAuth | host-only | short-lived |
| `hl_aid` (anonymous id), `hl_attr` (attribution, ≤ 1 KB, allow-listed keys) | web | host-only apex | 90 days (Agent 3 G2), `SameSite=Lax`, `Secure`; no PII |
| `hl_invite` | web | host-only | Pending invite token, 1 h |
| `hl_did` | web | host-only apex | Random device id (UUID), 1 year, `SameSite=Lax`, `Secure`; sent to the API as `X-Device-Id` and stored only as a salted hash (risk signals, A1-11). Not a fingerprint; disclosed in the privacy notice [LAWYER] |

Non-HttpOnly session cookies mean XSS = session theft. Mitigations: strict CSP with nonces (`script-src 'self' 'nonce-…' https://challenges.cloudflare.com`), no third-party scripts on auth/account pages, refresh-token reuse detection, 15-minute JWTs. Making cookies HttpOnly would require all auth calls server-side with `Sb-Forwarded-For` (secret key only [V]); rejected for MVP.

**CDN cache safety.** Supabase warns that a CDN can cache a response that sets session cookies [V]. Middleware matcher excludes public cacheable routes (marketing pages, `/b/*`, `/brands/*`, `/og/*`, `sitemap.xml`, `robots.txt`) so they never carry `Set-Cookie`; every response from protected routes gets `Cache-Control: private, no-store`.

### 10.4 Supabase project setup (per hosted env)

| Area | Setting |
|---|---|
| Project | `hunchlabs-staging`, `hunchlabs-prod` in one **Pro** org, region **ap-south-1**; compute Micro (prod → Small when connections or CPU demand) |
| API | **Data API off** (Supabase's Prisma guide: "If you only use Prisma, turn off the Data API" [V]). New tables are no longer auto-exposed for projects created after 30 May 2026 [V] — revokes still added for safety. Publishable + secret keys only; legacy anon/service_role disabled after rollout |
| JWT | Asymmetric ES256 signing key current; the legacy HS256 key stays "previously used" (still verifiable) until every token it signed has expired plus the JWKS cache margin (~20 min), then is revoked [V: rotation model] |
| Auth providers | Email (confirm on, secure email change on, OTP 6 / 600 s), Phone (Send SMS hook, OTP 6 / 300 s), Google (client per env), anonymous off, manual linking on |
| Passwords | Min 10, letters + digits, leaked-password protection on (Pro [V]), secure password change on |
| Sessions | JWT 900 s, inactivity 90 d, time-box off, single-session off |
| MFA | TOTP enrol + verify on; phone MFA off |
| CAPTCHA | Turnstile (secret in Supabase dashboard) |
| Hooks | `send_sms` → HTTP `https://<api-service>.a.run.app/v1/internal/auth-hooks/send-sms` (secret `v1,whsec_…`); `before_user_created` → Postgres `auth_hooks.before_user_created` (reject non-+91 phones; payload includes `metadata.ip_address` [V]) |
| Rate limits | §3.4 |
| SMTP | §9 |
| URL config | Site URL + redirect allow-list below |
| Database | SSL enforced; `prisma` role per Supabase guide [V]; daily backups (Pro); PITR per D-7; network restrictions (allow-list) in phase 2 once Cloud Run egress uses a static IP via Cloud NAT |
| Audit logs | "Write audit logs to the database" on [V] |
| Config as code | `supabase/config.toml` (+ `supabase/templates/`) in repo; `supabase config push --project-ref …` from CI [UNVERIFIED flag names; check CLI reference in T2] |

**Redirect URLs.** Supabase allow-list globs: `*` (no separators), `**` (any); use exact paths in production [V].

| Env | Site URL | Additional redirect URLs |
|---|---|---|
| local | `http://localhost:3000` | `http://localhost:3000/**`, `http://localhost:3001/**`, `http://127.0.0.1:3100/**` (Playwright) |
| staging | `https://staging.hunchlabs.in` | `https://staging.hunchlabs.in/**`, `https://admin.staging.hunchlabs.in/**`, `https://web-preview--hunchlabs-staging.asia-southeast1.hosted.app/**` (App Hosting default-domain pattern [UNVERIFIED]) |
| prod | `https://hunchlabs.in` | `https://hunchlabs.in/auth/callback`, `https://hunchlabs.in/auth/continue`, `https://admin.hunchlabs.in/auth/callback` |

Google OAuth client authorised redirect URIs: `https://<ref>.supabase.co/auth/v1/callback` and, in prod, `https://auth.hunchlabs.in/auth/v1/callback` [V]. Scopes `openid email profile` (non-sensitive). Consent screen brand verification for the logo.

### 10.5 Environments

| | local | staging | production |
|---|---|---|---|
| Supabase | `supabase start` (Docker) | `hunchlabs-staging` (ap-south-1, Micro) | `hunchlabs-prod` (ap-south-1, Micro→Small, custom domain) |
| Firebase/GCP project | — | `hunchlabs-staging` | `hunchlabs-prod` (Firebase project environment type set to Production) |
| web / admin | `next dev` :3000 / :3001 | App Hosting, env name `staging` → `apphosting.staging.yaml` | App Hosting, env name `production` → `apphosting.production.yaml` |
| API / worker | `nest start --watch` / `tsx watch` | Cloud Run (min 0) / worker pool 1 | Cloud Run (min 1) / worker pool 1 |
| Redis | compose `redis:7` | Upstash | Upstash |
| SMS | Supabase test OTP numbers (`[auth.sms.test_otp]`), hook → console adapter | Test numbers + MSG91 with 50/day cap | MSG91 |
| Email | Supabase local mail catcher | Resend (`mail.staging.<domain>`) | Resend |
| CAPTCHA | Turnstile test keys | Turnstile | Turnstile |
| Data | Synthetic seed | Synthetic; no production PII | Real |

**Preview environments.** App Hosting has no PR previews [V not documented]. MVP: none. Optional label-triggered job deploys a single shared `web-preview` backend in the staging project (local-source deploy) against staging API/Supabase; last writer wins.

### 10.6 Secrets and configuration

| Variable | web | admin | api | worker | CI | Store |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✓ | ✓ | | | | `apphosting.<env>.yaml` `value` (public by design; BUILD+RUNTIME) |
| `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_APP_ENV`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_POSTHOG_KEY` | ✓ | ✓ | | | | same |
| `API_INTERNAL_BASE_URL` (Cloud Run URL for SSR) | ✓ | ✓ | | | | `value`, RUNTIME |
| `STAFF_EMAIL_DOMAINS` | | ✓ | ✓ | | | `value` |
| `DATABASE_URL` (transaction pooler :6543, `pgbouncer=true&connection_limit=5`) | | | ✓ | ✓ | | Secret Manager |
| `DIRECT_URL` (session pooler :5432, IPv4) | | | | | migrate job | Secret Manager |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | | | ✓ | ✓ (erasure) | | Secret Manager (key) |
| `SEND_SMS_HOOK_SECRET`, `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID`, `MSG91_SENDER_ID` | | | ✓ | | | Secret Manager |
| `REDIS_URL` | | | ✓ | ✓ | | Secret Manager |
| `RESEND_API_KEY` | | | | ✓ | | Secret Manager |
| `TURNSTILE_SECRET_KEY` (API's own public endpoints) | | | ✓ | | | Secret Manager |
| `ENCRYPTION_KEY` (field encryption, Agent 2) | | | ✓ | ✓ | | Secret Manager |
| `PAYMENT_PROVIDER_KEY_ID`, `PAYMENT_PROVIDER_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `KYC_PROVIDER_API_KEY`, `KYC_WEBHOOK_SECRET`, `LOGISTICS_WEBHOOK_SECRET` (Agent 2 A1-9) | | | ✓ | ✓ | | Secret Manager; **test-mode values in staging, live values only in prod**, never both in one project. Replaces `.env.example`'s `PAYMENT_*` |
| `MSG91_TRANSACTIONAL_TEMPLATE_IDS` (receipt, funded, refund, dispatched, payment-link) | | | | ✓ | | Secret Manager (non-secret, but kept with the auth key) |
| `POSTHOG_API_KEY` (server events) | | | ✓ | ✓ | | Secret Manager |
| `SUPABASE_ACCESS_TOKEN` (config push) | | | | | ✓ | GitHub Environment secret |
| GCP auth | | | | | ✓ | **Workload Identity Federation** (no JSON keys) |
| Dashboard-only | Google client secret, SMTP password, Turnstile secret, hook secret | | | | | Supabase dashboard (mirrored in Secret Manager for DR) |

App Hosting: `apphosting.yaml` env entries take `value` or `secret` (Secret Manager short name, optionally `@version`), `availability: BUILD|RUNTIME`; never put a secret behind a `NEXT_PUBLIC_` name; `firebase apphosting:secrets:set` / `:grantaccess` [V]. `apphosting.<env>.yaml` overrides `apphosting.yaml` for the backend whose environment name matches [V].

**Removed:** `SESSION_SECRET` (unused; Supabase owns sessions), `SUPABASE_JWT_SECRET`, `SUPABASE_ANON_KEY`, `SMS_PROVIDER_API_KEY` (→ `MSG91_*`), `AUTH_PROVIDER` (single provider). `packages/config/src/env.ts` gains `webEnvSchema`, `adminEnvSchema`, `workerEnvSchema`; `turbo.json` declares the vars per task (Turborepo's default strict env mode filters undeclared vars; framework inference covers `NEXT_PUBLIC_*` only — [UNVERIFIED detail], T3 checks).

### 10.7 CI/CD (GitHub Actions)

| Workflow | Trigger | Jobs |
|---|---|---|
| `ci.yml` (extend existing) | PR, push to main | existing steps + **`supabase start`** service → `prisma migrate deploy` on the fresh local DB → `migration-check` (drift via `prisma migrate diff`) → `db-security-check` (fails if any `public` table has RLS off or any grant to `anon`/`authenticated`) → API integration tests → **Playwright e2e** (`apps/web/playwright.config.ts`) against the local stack |
| `deploy-staging.yml` | push to main after CI | WIF auth → build/push `api` + `worker` images to Artifact Registry (`asia-south1`, tag = git SHA) → run Cloud Run job `migrate` → deploy `api` service, `worker` pool → `firebase deploy --only apphosting:web,apphosting:admin` (local-source deploy, firebase-tools ≥ 14.4.0 [V]) → `firebase deploy --only hosting:api` → `supabase config push` → smoke tests |
| `deploy-production.yml` | manual dispatch / release tag; GitHub Environment `production` with required reviewers | Same steps, **same image digests** promoted from staging; App Hosting rebuilds from the same commit; expand/contract migrations only |
| `preview.yml` (optional) | PR label `preview` | Deploy `web-preview` backend in staging |

Ordering matters (migrate → api → worker → web), so App Hosting's GitHub auto-rollout is **not** connected; deploys are CLI-driven. If App Hosting cannot build a pnpm + Turborepo workspace from `rootDir: apps/web` (docs cover Nx/Turborepo with npm examples only [V]), fallback is Terraform deploying a prebuilt container to App Hosting [V alt-deploy doc] (spike S-1).

Infrastructure as code: Terraform for GCP resources (`infra/terraform/envs/{staging,prod}`: projects' APIs, Artifact Registry, Secret Manager secrets (not values), Cloud Run, worker pool, job, WIF, log bucket + sinks, budgets/alerts). Supabase auth config stays in `supabase/config.toml`.

### 10.8 Monthly cost estimate at MVP scale

Assumptions: ≤ 5,000 MAU, ~50k page views/month, ~3,000 SMS OTPs, ~20,000 emails, 1 always-on API instance and 1 worker instance in prod. USD; ₹ at an assumed ₹88/$ (not verified).

| Item | Production | Staging | Basis |
|---|---|---|---|
| Supabase Pro org | $25 | — (same org) | [V] |
| Supabase compute | $10 Micro − $10 included credit = $0 | $10 Micro | [V] |
| Supabase custom domain | $10 | — | [V] |
| App Hosting `web` (min 1 idle ≈ 2.63M s × $0.00000375) + bandwidth | ~$10–15 | ~$0–2 | [V] Cloud Run idle rates; 10 GiB free egress, then $0.15–0.20/GiB |
| App Hosting `admin` | ~$0–2 | ~$0 | |
| Cloud Run `api` (min 1 idle + requests mostly in free tier) | ~$10–15 | ~$0–2 | [V] |
| Cloud Run worker pool (1 vCPU, 0.5 GiB, 730 h ≈ $29.6 + $1.6) | ~$27–31 | ~$27–31 (or scale to 0 outside test windows) | [V] worker-pool rates |
| Upstash Redis fixed 250 MB | $10 | $10 | [V] |
| Firebase Hosting (API rewrite) | ~$0–1 | ~$0 | |
| Secret Manager, Artifact Registry, Logging (400-day bucket), Cloud Build | ~$3–5 | ~$2 | [V] unit prices |
| Resend Pro | $20 | (shared) | [V] |
| MSG91 SMS (3,000 × ~₹0.20 + GST ≈ ₹710) | ~$8 | ~$1 | [S] |
| Turnstile, PostHog (free tier) | $0 | $0 | [UNVERIFIED] PostHog free allowance |
| **Total** | **≈ $125–150** | **≈ $50–60** | **≈ $175–210 / month (≈ ₹15–19k)** |

One-time: DLT entity ₹5,900 [S]; domain ≈ ₹1,000/yr. Optional: PITR $100/mo (D-7), Phone MFA $75/mo (D-6, not recommended), Supabase Small +$5/mo, Memorystore instead of Upstash +~$26/env, Global ALB + Cloud Armor (~$18/mo + rules, [UNVERIFIED]), WhatsApp OTP ₹0.115/msg + BSP fee (D-4).

---

## 11. Data model and migrations (checklist 11)

### 11.1 Migration strategy

| Topic | Decision |
|---|---|
| Tool | **Prisma Migrate is the only migration tool** for app schemas. Hand-written SQL (RLS enable, revokes, partial unique indexes, `identity_private` functions, `auth_hooks` function) goes into Prisma migration files created with `--create-only`. `supabase/migrations` is not used |
| Baseline | The only migration (`20261214130341_init`) is a dev-only init with no deployed DB (Agent 2 D-13 to confirm). All three plans replace or extend it → **squash into one new baseline** after Agents 1+2 land their schema changes, before the first staging deploy |
| Shadow DB | `prisma migrate dev` runs against the local Supabase Postgres (port 54322). Roles such as `supabase_auth_admin` are cluster-wide, so grants in migrations replay in the shadow DB |
| Connections | Runtime (Cloud Run, autoscaled): `DATABASE_URL` = Supavisor **transaction** pooler `:6543?pgbouncer=true&connection_limit=5` (prepared statements off [V]). Migrations: `DIRECT_URL` = **session** pooler `:5432` (IPv4; direct connections are IPv6-only without the IPv4 add-on [V]). User `prisma.<project-ref>` with BYPASSRLS [V] |
| DDL privileges | Creating `identity_private`/`auth_hooks` schemas needs `CREATE` on the database: grant to `prisma`, or run those statements in a one-off as `postgres` (decided in T7) |
| Safety | Expand/contract only; CI `db-security-check` (RLS on + no anon/authenticated grants) on every migration |
| Prisma 7 | Repo pins `^6.5`. Supabase's current guide uses `prisma.config.ts` and driver adapters [V]; upgrade is a separate task after MVP |

### 11.2 Identity schema changes (Prisma sketch)

```prisma
enum OrganisationRole { OWNER ADMIN MANAGER OPERATIONS VIEWER }       // was RESEARCHER/ANALYST
enum PlatformRole     { SUPPORT MODERATOR FINANCE SUPER_ADMIN }       // matches contracts
enum UserStatus       { ACTIVE SUSPENDED PENDING_DELETION DELETED }  // + PENDING_DELETION
enum UserIntent       { BUYER SELLER }
enum DataRequestType  { ACCESS CORRECTION ERASURE GRIEVANCE NOMINATION }
enum DataRequestStatus { RECEIVED PENDING_BLOCKERS IN_PROGRESS COMPLETED REJECTED CANCELLED }

model User {
  id                     String     @id @db.Uuid               // = auth.users.id (no default)
  authProvider           String     @default("supabase") @map("auth_provider") @db.VarChar(32)
  authSubjectId          String     @map("auth_subject_id") @db.VarChar(128)   // = id today; kept for IdP portability
  emailNormalized        String?    @unique @map("email_normalized") @db.VarChar(320)
  emailVerifiedAt        DateTime?  @map("email_verified_at") @db.Timestamptz(6)
  phoneE164              String?    @unique @map("phone_e164") @db.VarChar(20)
  phoneVerifiedAt        DateTime?  @map("phone_verified_at") @db.Timestamptz(6)
  name                   String?    @db.VarChar(160)
  avatarAssetId          String?    @map("avatar_asset_id") @db.Uuid
  locale                 String     @default("en-IN") @db.VarChar(16)
  primaryIntent          UserIntent? @map("primary_intent")
  ageConfirmedAt         DateTime?  @map("age_confirmed_at") @db.Timestamptz(6)
  sellerAccessGrantedAt  DateTime?  @map("seller_access_granted_at") @db.Timestamptz(6)
  anonymousId            String?    @map("anonymous_id") @db.Uuid          // hl_aid at sign-up (Agent 3 G2)
  firstTouch             Json?      @map("first_touch")                    // allow-listed attribution, ≤1 KB, no PII
  lastTouch              Json?      @map("last_touch")
  lastSeenAt             DateTime?  @map("last_seen_at") @db.Timestamptz(6)
  status                 UserStatus @default(ACTIVE)
  suspendedAt            DateTime?  @map("suspended_at") @db.Timestamptz(6)
  suspendedReason        String?    @map("suspended_reason") @db.VarChar(200)
  deletionRequestedAt    DateTime?  @map("deletion_requested_at") @db.Timestamptz(6)
  deletionScheduledFor   DateTime?  @map("deletion_scheduled_for") @db.Timestamptz(6)
  deletedAt              DateTime?  @map("deleted_at") @db.Timestamptz(6)
  createdAt              DateTime   @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt              DateTime   @updatedAt @map("updated_at") @db.Timestamptz(6)
  // relations: identities, memberships, buyerProfile, platformRoles, consentRecords, dataRequests, referralCodes
  @@unique([authProvider, authSubjectId])
  @@index([status])
  @@map("users")
}

model UserIdentity {            // mirror of auth.identities for support/analytics; refreshed at bootstrap/sync
  id                String    @id @default(uuid()) @db.Uuid
  userId            String    @map("user_id") @db.Uuid
  provider          String    @db.VarChar(32)               // email | phone | google
  providerSubjectId String    @map("provider_subject_id") @db.VarChar(128)
  lastSignInAt      DateTime? @map("last_sign_in_at") @db.Timestamptz(6)
  createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  @@unique([provider, providerSubjectId])
  @@map("user_identities")
}

model BuyerProfile {            // replaces PanelProfile (research concept)
  userId    String   @id @map("user_id") @db.Uuid
  city      String?  @db.VarChar(80)
  stateCode String?  @map("state_code") @db.VarChar(8)
  interests Json     @default("[]")                         // category ids
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)
  @@map("buyer_profiles")
}

model PlatformRoleAssignment {
  id          String       @id @default(uuid()) @db.Uuid
  userId      String       @map("user_id") @db.Uuid
  role        PlatformRole
  grantedById String       @map("granted_by_id") @db.Uuid
  grantedAt   DateTime     @default(now()) @map("granted_at") @db.Timestamptz(6)
  revokedById String?      @map("revoked_by_id") @db.Uuid
  revokedAt   DateTime?    @map("revoked_at") @db.Timestamptz(6)
  reason      String?      @db.VarChar(300)
  @@index([userId])
  @@map("platform_role_assignments")   // + partial unique (user_id, role) WHERE revoked_at IS NULL (SQL)
}

// Membership: + invitedById, removedAt, removedById; role uses the new enum.
// Invitation: + acceptedByUserId, revokedById, lastSentAt, sendCount;
//   + partial unique (organisation_id, email_normalized) WHERE accepted_at IS NULL AND revoked_at IS NULL (SQL).

model ConsentRecord {           // reworked: append-only, supports non-user subjects
  id            String    @id @default(uuid()) @db.Uuid
  userId        String?   @map("user_id") @db.Uuid
  subjectType   String    @map("subject_type") @db.VarChar(32)    // USER | WAITLIST_ENTRY | INTEREST
  subjectId     String    @map("subject_id") @db.Uuid
  purpose       String    @db.VarChar(64)                         // terms_of_service | privacy_notice | hunchlabs_marketing | share_with_seller | whatsapp_updates | review_publish
  channel       String?   @db.VarChar(16)                         // email | whatsapp | sms | web
  action        String    @db.VarChar(16)                         // GRANTED | WITHDRAWN
  noticeVersion String    @map("notice_version") @db.VarChar(64)
  surface       String    @db.VarChar(64)                         // signup_form | checkout | account_privacy | waitlist | …
  evidence      Json      @default("{}")                          // ipHash, uaHash, locale
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  @@index([subjectType, subjectId, purpose, channel, createdAt(sort: Desc)])
  @@map("consent_records")
}

model DataPrincipalRequest {
  id          String            @id @default(uuid()) @db.Uuid
  userId      String?           @map("user_id") @db.Uuid
  type        DataRequestType
  status      DataRequestStatus @default(RECEIVED)
  details     Json              @default("{}")
  receivedAt  DateTime          @default(now()) @map("received_at") @db.Timestamptz(6)
  dueBy       DateTime          @map("due_by") @db.Timestamptz(6)    // received + 90 days
  resolvedAt  DateTime?         @map("resolved_at") @db.Timestamptz(6)
  handledById String?           @map("handled_by_id") @db.Uuid
  @@index([status, dueBy])
  @@map("data_principal_requests")
}

// Growth records owned here at Agent 3's request (G1, G2, G9); minimal shape, Agent 3 may extend:
model WaitlistEntry   { id, role(BUYER|SELLER), emailNormalized?, phoneE164?, name?, brand?, categoryHint?, city?,
                        audienceSizeBucket?, plannedMonth?, source?, referrerCode?, score Int?, status(WAITING|INVITED|CONVERTED|REMOVED),
                        inviteCodeId?, convertedUserId?, createdAt }                                    // @@map("waitlist_entries")
model InviteCode      { id, code @unique, role, cohort?, maxUses, uses, expiresAt?, createdById, createdAt } // grants sellerAccessGrantedAt
model ReferralCode    { id, code @unique, ownerType(USER|ORGANISATION), ownerId, programme, createdAt, disabledAt? }
model ReferralAttribution { id, referralCodeId, refereeUserId, refereeOrganisationId?, programme, attributedAt, status }
                                                  // @@unique([programme, refereeUserId]); rewards are Agent 2's ledger
model AuthAuditArchive { id, auditEntryId @unique, userId?, action, ipAddress?, payload Json, occurredAt }  // 400-day retention
model FeatureFlagOverride { key @id, value Json, allowUserIds Json?, allowOrgIds Json?, reason, updatedById, updatedAt } // §15.6, per env
// Reservation mode (§13A.5): Agent 2 owns the reservation tables; this plan adds only consent purpose `reservation_terms`.
```

Removed/obsolete in the identity area: `PanelProfile` (→ `BuyerProfile`), research-only `SuppressionRecord` scope semantics (kept, rekeyed to `contact_hash` + `channel` so it also covers non-users and erased users — Agent 3 G7 reads it).

### 11.3 `auth.users` ↔ `public.users` sync

| Moment | Mechanism |
|---|---|
| First sign-in | Client calls `POST /v1/me/bootstrap` with consent payload → API reads `identity_private.auth_user_snapshot(sub)` → `INSERT users … ON CONFLICT (id) DO UPDATE` + `consent_records` + `user_identities` + outbox `user.registered` (attribution, signup method) in one transaction. Idempotent (repeat calls return the row) |
| Each request | `AuthGuard` compares JWT `email`/`phone` with the row; on difference re-reads the snapshot and updates (`user.contact_changed`) |
| Verification timestamps | Copied from `email_confirmed_at`/`phone_confirmed_at` on bootstrap and on each sync |
| Drift | Nightly worker job `identity-reconcile`: auth users updated since last run vs rows; unprovisioned auth users > 7 days deleted; rows whose auth user vanished → `DELETED` + alert |
| Deletion | API-initiated only (§8.3) |

Rejected: `AFTER INSERT ON auth.users` trigger (K-7).

---

## 12. Gap audit of the current code (checklist 10)

| File / area | Today | Task to make it real (task id §13) |
|---|---|---|
| `apps/web/src/lib/auth-flow.ts` | Pending verification in sessionStorage; seller/onboarded lists in **localStorage** decide routing; `readPendingVerification` defaults `accountType` to `'seller'`; `enableBuyerAccess` never set by any caller; `isValidContact` accepts any 10 digits | Keep only `PendingVerification {contact, channel, flow}` (non-secret UI state); delete `remember*`, `has*ForContact`, `deriveNameFromContact` routing use; phone regex `^[6-9]\d{9}$` + E.164 normaliser in `packages/contracts` (T12) |
| `apps/web/src/components/auth/auth-forms.tsx` | Sign-in requires a password that sign-up never sets; OTP is simulated (`setTimeout`, prefilled `482910`); consent checkbox **pre-ticked**; 28 s resend timer; label says "work email" for buyers | Unified OTP flow with Turnstile; optional "use password instead" (email only); unticked consent incl. 18+; 60 s timer; Supabase error-code mapping; contact label "Mobile number or email" (T12) |
| `apps/web/src/app/(auth)/auth/verify/page.tsx` | Simulated verify; "Test expired / Test rate-limit" debug buttons; signs in via `signInDemo` | `verifyOtp` (`sms`/`email`/`recovery`/`phone_change`), bootstrap call, `/auth/continue`; remove debug buttons (T12) |
| `apps/web/src/app/(auth)/auth/recover/page.tsx` | "Recovery code dispatched" toast only | "Can't sign in?" page (§4.1) + new `/auth/reset` (T12) |
| `apps/web/src/app/(auth)/auth/google/page.tsx` | Real `signInWithOAuth` with `prompt=select_account`; `contact` param unused | Pass `login_hint`; consent precondition on sign-up page (T12) |
| `apps/web/src/app/(auth)/auth/google/callback/page.tsx` | Client-side PKCE exchange, then localStorage heuristics pick buyer vs seller | Replace with Route Handler `apps/web/src/app/(auth)/auth/callback/route.ts` (`exchangeCodeForSession`) → `/auth/continue`; keep old path as redirect (T12) |
| `apps/web/src/app/(auth)/auth/invite/page.tsx` | Org, role, email from **query params**; token displayed; "Accept" signs in as the invitee without auth | Token-only URL; server-side preview; real accept (T15) |
| `apps/web/src/app/(auth)/onboarding/page.tsx` | Mock defaults ("Aarav Mehta", "Kora Foods Lab"); writes localStorage | Real `PATCH /v1/me`, Agent 2 org creation; phone-verify step (T13) |
| `apps/web/src/middleware.ts` + `utils/supabase/middleware.ts` | Refreshes with `getUser()` only if an `sb-` cookie exists; protects nothing | `getClaims()`; protected-prefix redirects; `Cache-Control: private, no-store`; matcher excludes public ISR routes (T12) |
| `apps/web/src/utils/supabase/{client,server}.ts` | Correct `@supabase/ssr` setup with publishable key | Keep; add `getAccessToken()` helper for `api-client` (T12) |
| `apps/web/src/hooks/use-workspace.tsx`, `lib/mock-service.ts`, `lib/demo-types.ts` | Mock session `authenticated: true` by default; role preview switcher; `signInDemo` | Replace session part with `useSession()` (Supabase) + `useMe()` (API); role switcher removed (T12; rest Agent 2) |
| `apps/web/src/app/(workspace)/…/team/page.tsx` | Role select shows RESEARCHER/ANALYST as "Batch Manager"/"Ops Analyst"; MFA/sessions panel static | New roles; real members/invitations API; security panel links to `/account/security` (T15) |
| `apps/web/tests/smoke.spec.ts` | Sign-up e2e relies on mock OTP | Rewrite against local Supabase test OTP numbers (T19) |
| `packages/auth/src/permissions.ts` | Research permission catalogue; 5 research roles | §5.4 catalogue, platform permissions, `AuthenticatedActor`/`TenantContext` v2, `canStepUp()` helper (T8) |
| `packages/contracts/src/workspace/index.ts`, `identity/index.ts` | Old role enum; `inviteMemberSchema` allows ADMIN invites by anyone with `member:manage` | New enums; `meSchema`, `bootstrapSchema`, invitation schemas, error codes (T8) |
| `packages/config/src/env.ts` | API schema requires unused `SESSION_SECRET`; has legacy `SUPABASE_JWT_SECRET`; no secret key; no web/admin/worker schemas | §10.6 (T3) |
| `.env.example` | Mixes legacy anon key + JWT secret with new publishable key; local `SUPABASE_URL` vs remote `NEXT_PUBLIC_SUPABASE_URL` | Rewrite for local Supabase CLI defaults (T3) |
| `turbo.json` | `globalEnv` lacks Supabase/API/Turnstile vars | Declare per-task `env` (T3) |
| `apps/api/src/main.ts` | CORS origins from `APP_BASE_URL` only (admin can't call), `credentials: true`; OpenAPI says "customer validation and research platform" | Origins from `ALLOWED_ORIGINS` (web + admin), `credentials: false`; fix description (T9) |
| `apps/api/src/common/guards/tenant-context.guard.ts` | Accepts **any** `Bearer` string + header presence | Real guard (§6.3) (T9) |
| `apps/api/src/app.module.ts` | No auth module | `IdentityModule`, `AuthHooksModule`, global guards, throttler (T9, T10) |
| `apps/api/src/observability/redaction.ts` | Redacts key names (`email`, `phone`, `token`…) | Add `access_token`, `refresh_token`, `otp`, `sms`, `authorization` header values in nested arrays (T18) |
| `apps/admin/*` | No auth; platform role and MFA are a client dropdown/toggle; no `@supabase/*` deps | Supabase SSR clients, Google-only sign-in, MFA gate, real admin API (T16) |
| `apps/worker/src/jobs/invitation-dispatch/processor.ts`, `queues.ts` | Campaign respondent invitations | Repurpose to team invitations; add `identity-erasure`, `identity-export`, `identity-reconcile`, `auth-audit-archive` queues (T15, T17) |
| `packages/email/src/index.ts` | No auth templates | §9 templates + Supabase export script (T11) |
| `packages/database/prisma/schema.prisma` | §11 gaps: no staff roles, `User.id` defaulted, `PanelProfile`, research roles | §11.2 (T7) |
| `infra/deployment/Dockerfile.*` | Don't copy `tsconfig.base.json` (every package tsconfig extends `../../../tsconfig.base.json` → build fails); alpine + Prisma OpenSSL risk; root user | T4 |
| `infra/docker-compose.yml` | Postgres container | Supabase CLI replaces it (T3) |
| `.github/workflows/ci.yml` | No DB, no e2e, no deploy | §10.7 (T6) |
| `apps/web/package.json` | `next ^15.2` with `eslint-config-next ^16.5.1` | Align to 15.x (T3) |

---

## 13. Ordered implementation plan (checklist 12)

Estimates are engineer-days for one engineer familiar with the stack. Spikes (§19) run first, in parallel with founder tasks (DLT, domain, Workspace).

| # | Task | Depends | Est. | Acceptance criteria |
|---|---|---|---|---|
| **F-0** | Founder/ops: buy domain, confirm Workspace, start DLT PE + header + OTP template, MSG91 account, Google OAuth consent screen, Resend domain | — | (calendar 1–2 wks) | PE ID, header and template IDs issued; domain DNS on Cloudflare |
| **S-1…S-6** | Spikes (§19) | — | 4 | Each spike writes its result into this doc (updates the `[UNVERIFIED]` marks) |
| T1 | GCP/Firebase projects (staging, prod), Blaze billing, budgets + alerts, Artifact Registry `asia-south1`, Secret Manager, WIF for GitHub, log bucket `asia-south1` (400 d) + sinks — via Terraform | F-0 | 3 | `terraform apply` from clean state recreates staging; CI can push an image with no JSON key |
| T2 | Supabase projects (Pro org, ap-south-1), ES256 keys, publishable/secret keys, Data API off, SSL enforce, `prisma` role, `supabase/config.toml` + `config push`, Turnstile, Google provider, custom domain (prod) | F-0 | 2 | `curl` to `/rest/v1/` with the publishable key fails; JWKS returns an EC key; config push is idempotent |
| T3 | Local dev & config: `supabase start` replaces compose Postgres; `.env.example`; `env.ts` schemas; `turbo.json` env; Next/eslint version alignment | T2 | 2 | Fresh clone → `pnpm install && supabase start && pnpm db:migrate:dev && pnpm dev` works; app fails fast on missing env |
| T4 | Dockerfiles fixed; Cloud Run `api` (min 1 prod), worker pool, `migrate` job; Hosting `api` site rewrite + custom domain | T1 | 3 | `https://api.staging.<domain>/v1/health` 200 through Hosting; worker consumes a test job; migrate job runs `prisma migrate deploy` |
| T5 | App Hosting backends `web`, `admin` (asia-southeast1), `apphosting.yaml` + `.staging/.production` overlays, custom domains | T1, S-1 | 2 | Staging web/admin served on custom domains with managed certs; secrets resolved from Secret Manager |
| T6 | CI/CD: extend `ci.yml` (Supabase service, migration + db-security checks, integration, e2e); `deploy-staging.yml`; `deploy-production.yml` with environment approvals | T3–T5 | 3 | Merge to main deploys staging end-to-end in < 20 min; prod deploy requires approval and promotes the same digests |
| T7 | Prisma identity schema (§11.2) + SQL (RLS on all tables, revokes, partial uniques, `identity_private` + `auth_hooks` functions) → coordinated baseline with Agent 2 | T3 | 2 | `db-security-check` passes; shadow DB replays; enum map applied |
| T8 | `packages/auth` + `packages/contracts`: permission catalogue, platform permissions, actor/tenant types, step-up helpers, identity DTOs, error codes | — | 1.5 | Snapshot test of role→permission matrix equals §5.4 |
| T9 | NestJS `IdentityModule`: JWT verifier, global `AuthGuard`, session/status checks, `ConsentGate`, `TenantContextGuard`, `PermissionGuard`, `StaffGuard`/`MfaGuard`/`StepUpGuard`/`RecentAuthGuard`/`VerifiedGuard`, `/v1/me*`, bootstrap/JIT, outbox events, audit, throttler (Redis), CORS fix | T7, T8 | 5 | Integration suite (§14) green, incl. cross-tenant 404 and revoked-session 401 within 60 s |
| T10 | Send SMS hook endpoint + MSG91 adapter + caps/breaker + idempotency; `before_user_created` hook; staging MSG91 live | T9, F-0 | 2 | Real SMS on staging within 10 s p95; non-+91 rejected; 6th SMS in an hour rejected; duplicate `webhook-id` sends once |
| T11 | Email: Resend domain DNS (SPF/DKIM/DMARC), Supabase SMTP, templates in `packages/email` + export script | F-0, T2 | 1.5 | mail-tester-style check ≥ 9/10 (or DMARC aligned pass in headers); codes arrive < 30 s |
| T12 | Web auth UX: forms, verify, recover/reset, Google start + callback route, `/auth/continue`, middleware protection, `useSession`/`useMe`, sign-out, remove mocks | T9–T11 | 5 | E2E: buyer phone sign-up, seller email sign-up, password set + sign-in, sign-out-everywhere pass on local stack |
| T13 | Onboarding real (buyer profile, seller path to Agent 2's org form, phone verification step, intent) | T12, Agent 2 `POST /organisations` | 2 | Seller can reach workspace with OWNER membership; buyer returns to `redirect` |
| T14 | `/account/*`: profile, contact change, password, MFA enrol/remove (2 factors), connected accounts (link Google), sessions, privacy (consents, export, delete) | T12 | 4 | Each flow has an e2e test; step-up/recent-auth prompts appear when expected |
| T15 | Members & invitations: API (create/resend/revoke/accept/preview, role change, remove, ownership transfer), worker email, `/auth/invite`, team page | T9, T11 | 3 | Invite → email → accept e2e; mismatch email blocked; ADMIN cannot create ADMIN |
| T16 | Admin auth: Supabase in `apps/admin`, Google-only + domain/role check, forced TOTP, session limits, `/v1/admin/users*`, staff management, suspend/reactivate, support-assisted recovery (maker-checker) | T9 | 4 | Non-staff Google account gets 403; staff without aal2 cannot load any data; every admin call audited |
| T17 | Compliance: consent records UI/API, notice versioning, data export job, erasure workflow + `ErasureBlockerPort`, DPR queue, abandoned-user cleanup, auth audit archive job, waitlist/invite/referral code tables + endpoints (Agent 3 G1/G2/G9) | T9, T14 | 5 | Erasure e2e (blocked by active pre-order stub, then executed) leaves no PII in `users` and removes the auth user; export contains every identity table |
| T18 | Observability & runbooks: redaction, auth metrics (OTP sends, verify errors, hook latency), alerts, `incident-response.md`, `privacy-requests.md`, CERT-In contact | T9, T10 | 1.5 | Synthetic OTP spike fires an alert; logs land in the Mumbai bucket |
| T19 | Test hardening: Playwright suites on CI, staging smoke, security tests | T12–T17 | 2 | Suites stable (≤ 1 % flake over 20 runs) |
| **Gate** | Launch checklist: legacy keys disabled, Data API off verified, DLT live, DMARC ≥ quarantine, MFA enforced for owners/staff, runbooks rehearsed, cost alerts set | all | — | Signed off by founder + Agent 2 (money gate) |

Full-plan total (S + T1…T19): **57.5 engineer-days**. §13A splits it into the pilot cut and the later cuts.

---

## 13A. Pilot critical path, cuts and staffing (round 5)

### 13A.1 What the pilot needs from this plan

Plan 03 §7.1 sets the concierge pilot's live payments for week 5 (Mon 1 – Sun 7 Feb 2027), preceded by the payment gate in week 4 (₹1 batch fills, refunds and reconciles, 25–31 Jan). Coding starts Mon 4 Jan 2027. Holidays: 1 Jan and 26 Jan (Republic Day). That leaves **17 working days from 4 Jan to Wed 27 Jan**.

| Pilot fact (Plan 03 §7.1, Plan 02) | Identity/platform consequence |
|---|---|
| Admin-created batches; sellers don't self-serve until week 9 | No seller sign-in, onboarding, team or invitations in the pilot. Staff create organisations with no members (X-17); OWNER claim invitations come at beta |
| Phone-OTP buyer checkout (G23) | Phone OTP is the **only** buyer method in the pilot (email OTP, Google and passwords wait for beta). DLT approval sits on the critical path |
| Consent capture (G6), attribution (G2) | Sign-up consent (Terms, Privacy, 18+), marketing consents with withdrawal, `hl_aid`/`hl_attr`, attribution sent in request bodies (§15.2) |
| Utility receipts (G7) | Buyers are phone-only, so receipts go by **DLT transactional SMS**. Email only if the buyer adds one. Templates are registered with the OTP template in week 0 |
| Staff admin with money actions (refunds, payouts, force-fail) | Admin sign-in (Google Internal + TOTP, aal2 on every call), step-up, audit. No staff-management UI; staff are seeded by a script |
| Waitlist (G1) live in week 1–2 | The production API and DB must exist by about 15 Jan. Week 1 uses an interim hosted form with the same consent text; entries are imported later with consent evidence kept |
| Live money | Production and staging environments, a deploy pipeline with an approval step, secrets, alerts on SMS spend and hook errors, and a CERT-In 6 h incident runbook (CERT-In directions already apply) |

### 13A.2 Cuts, engineer-days and owners

Owners:
- **E1** = web and growth engineer (Plan 03). Only the items already in E1's Plan 03 schedule are assigned to E1.
- **E2** = batches, checkout and payments engineer (Plan 02). E2 gets nothing from this plan.
- **E3** = identity and platform engineer. **Required: a third engineer, full-time from 4 Jan.**
- **E4** = platform/DevOps contractor for about 3 weeks (strongly recommended; see 13A.4).

**Cut P0: the pilot. Needed in production by Wed 27 Jan.**

| ID | Scope (subset of §13 tasks) | Days | Owner | Week |
|---|---|---|---|---|
| P0-1 | Local stack (T3): `supabase start`, env schemas, `.env.example`, turbo env, Next/eslint alignment | 1.5 | E4 | 1 |
| P0-2 | Spike S-1 (App Hosting builds the pnpm/Turborepo monorepo; `next/og`; SSR→API latency) and S-2 (browser traffic through the Hosting rewrite) | 1.5 | E4 | 1 |
| P0-3 | GCP/Firebase staging and prod (T1-lite, gcloud scripts; Terraform waits for P1): Blaze, budgets, Artifact Registry, Secret Manager, WIF, Mumbai log bucket | 1.5 | E4 | 1 |
| P0-4 | Supabase staging and prod (T2-lite): Pro, ap-south-1, ES256 keys from day one (new projects carry no legacy-key migration), Data API off, `prisma` role, Turnstile, rate limits, test OTP numbers, Google provider with an **Internal** consent screen | 1 | E4 | 1 |
| P0-5 | Dockerfiles, Cloud Run `api` (prod min 1), worker pool, `migrate` job, Hosting `api` rewrite and domain (T4) | 3 | E4 | 2 |
| P0-6 | App Hosting `web` and `admin`, custom domains (T5) | 1.5 | E4 | 2 |
| P0-7 | CI: Supabase service, migrations, db-security check, tests; one deploy workflow (staging on merge, prod behind a GitHub Environment approval) (T6-lite) | 2 | E4 | 3 |
| P0-8 | Resend domain (DNS set by F2 in week 0, Plan 03) and worker email adapter; MSG91 transactional SMS adapter for receipts | 1 | E4 | 3 |
| P0-9 | E2E on CI with test OTP numbers (phone checkout path, admin MFA gate); staging smoke; SMS-spend and hook-error alerts; uptime check; `incident-response.md` | 2 | E4 | 3–4 |
| P0-10 | Permission catalogue and contracts (T8; full, so E2 codes against final names) | 1.5 | E3 | 1 |
| P0-11 | Identity schema subset (T7-lite): `users` (pilot fields), `user_identities`, `platform_role_assignments`, `consent_records`, `suppression_records`, `waitlist_entries`, `feature_flag_overrides`; RLS/revoke SQL; `identity_private` functions | 1.5 | E3 | 1 |
| P0-12 | `IdentityModule` (T9-lite): JWT verifier, AuthGuard (status and session), ConsentGate, VerifiedGuard, TenantContextGuard, PermissionGuard, Staff/Mfa/StepUp guards, `/v1/me`, bootstrap/JIT, outbox events, Redis throttler, `PublicFormGuard` (§15.7), CORS fix | 4.5 | E3 | 1–2 |
| P0-13 | ConsentService (grant/withdraw, notice versions) and `attributionSchema` persistence at bootstrap | 1 | E3 | 2 |
| P0-14 | Send SMS hook, MSG91 OTP, caps and breaker, `before_user_created` (T10) | 2 | E3 | 3 |
| P0-15 | Web phone OTP (T12-lite): sign-in page, `<PhoneOtpInline>` for E2's checkout, verify, bootstrap with unticked consent and 18+, `/auth/continue`, middleware protection, mock session removed | 3 | E3 | 3 |
| P0-16 | Admin auth (T16-lite): Supabase SSR in `apps/admin`, Google domain and role check, forced TOTP, 12 h / 60 min session limits, staff seed script, masked user lookup for support | 2.5 | E3 | 4 |
| P0-17 | Flag registry and `FlagService` with DB overrides (§15.6; ops flags only) | 0.5 | E3 | 4 |
| P0-18 | Waitlist endpoint and UI on `PublicFormGuard` (G1) | 1 | E1 | 2 |
| P0-19 | Attribution capture on the client: `hl_aid`/`hl_attr` (G2) | 0.5 | E1 | 1–2 |
| P0-20 | Consent UI: checkboxes and `/account/privacy` withdrawal toggles (G6) | 1 | E1 | 3 |
| P0-21 | Analytics transport (§15.6) inside G10 | 1 | E1 | 5 |

**P0 totals:** E4 15, E3 16.5, E1 3.5 (all already in E1's Plan 03 weeks 1–5). **35 engineer-days.**

**Cut P1: during the pilot, ready for public beta (weeks 5–9, by Fri 5 Mar).**

| Scope | Days | Owner |
|---|---|---|
| Email OTP, Google for buyers and sellers, optional password, recovery and reset; Supabase custom SMTP and auth templates (T11, rest of T12) | 3.5 | E3 |
| Seller onboarding, intent and phone step (T13); **MFA enrolment for owners** (needed before any self-serve payout account) | 2.5 | E3 |
| Members and invitations, including the OWNER claim invite for staff-created pilot orgs (T15) | 3 | E3 |
| Account: sessions, sign out everywhere, contact change, connected accounts (rest of T14) | 2 | E3 |
| Admin: PII reveal with reason, suspend/reactivate, staff management, support-assisted recovery with maker-checker (rest of T16) | 2 | E3 |
| `invite_codes`, `referral_codes`, `referral_attributions` tables (A1.5) | 0.5 | E3 |
| Invite-code cohorts (G1) and referral codes (G9, Plan 03 week 8): endpoints and UI | 1.5 | E1 |
| Experiments and exposure logging (G28, §15.6) | 1.5 | E1 |
| Terraform for the GCP resources created by script in P0-3 | 2 | E3 (or E4 if retained) |
| Prod custom auth domain; Google consent screen switched to External with brand verification (started week 5) | 0.5 | E3 |
| Full Playwright suites and the privacy-requests runbook (rest of T18/T19) | 1.5 | E3 |

**P1 totals:** E3 17.5, E1 3. **20.5 engineer-days.**

**Cut P2: after beta, before DPDP phase 3 (13 May 2027).** About 6.5 days for E3:
- Automated erasure with `ErasureBlockerPort`, data export, DPR queue, abandoned-user cleanup, auth-audit archive job (rest of T17): 3.5
- Counsel-driven notice v2 and the 48 h erasure notice: 1
- WhatsApp OTP if D-4 says yes: 2

During the pilot, rights requests are handled manually from a `data_principal_requests` log created by staff.

**All cuts:** 35 + 20.5 + 6.5 = **62 engineer-days**. That is 4.5 more than §13's 57.5, from splitting tasks and from items §13 left implicit (receipt SMS adapter, analytics transport, flags, ops alerts).

### 13A.3 Calendar dependencies (week 0 starts Mon 28 Dec 2026)

| Item | Owner | Start | Lead time | Needed by | Risk |
|---|---|---|---|---|---|
| Domain plus Cloudflare DNS (D-1) | F1 | 28 Dec | Same day | 4 Jan | Low |
| Google Workspace on the domain, 2-Step Verification enforced (staff allow-list) | F1 | 28 Dec | About 1 day (DNS verification) | 18 Jan | Low |
| GCP billing (Blaze), Supabase Pro org, Upstash, MSG91 accounts | F1 | 28 Dec | Same day. Indian cards and e-mandates can block auto-pay [UNVERIFIED] | 4 Jan | Medium |
| DLT Principal Entity (company PAN/GST/CIN, signatory letter) | F1 | **28 Dec** | 1–7 business days [S]; 1 Jan holiday | About 8 Jan | **High** |
| DLT header (`-S` suffix) | F1 | After PE approval | 1–3 business days [S] | About 13 Jan | Medium |
| DLT templates: OTP, pre-order confirmed, batch funded, refund initiated, dispatched, reservation payment link (13A.5). Any URL whitelisted and tagged `#url#` | F1 (text from E3/Agent 3) | After header | 1–7 business days [S] | **About 22 Jan** | **High** |
| MSG91 KYC, telemarketer binding, template IDs | F1 | 28 Dec | Days [UNVERIFIED] | About 22 Jan | Medium |
| Google OAuth consent screen | E4 | Week 1 | **Internal** user type (Workspace users only), so no app verification for the staff-only pilot [UNVERIFIED, prior knowledge]. External plus brand verification before beta; allow 1–2 weeks [UNVERIFIED] | 18 Jan (Internal); 22 Feb (External) | Low / Medium |
| Turnstile site keys | E4 | Week 1 | Same day | 15 Jan | Low |
| Payment provider live keys | Agent 2 / F1 | Plan 02 D-1 | Plan 02 | 27 Jan | Plan 02 |

### 13A.4 Earliest production date for phone-OTP checkout

| Staffing | Engineering done | DLT ready (best case) | Earliest prod phone-OTP checkout |
|---|---|---|---|
| **E3 + E4 from 4 Jan (recommended)** | P0 by Wed 27 Jan, no slack (E4 ends P0-1…P0-7 about 20 Jan, then P0-8/P0-9) | About 22 Jan | **Wed 27 Jan 2027.** ₹1 gate 28–29 Jan, live Mon 1 Feb. Plan around Fri 29 Jan; slip risk to Wed 3 Feb |
| E3 only from 4 Jan | 31.5 days of E3 work, done about Wed 17 Feb | About 22 Jan | About 17 Feb: live money moves to week 7 and the pilot shrinks to 2 weeks |
| Nobody new (E1/E2 absorb it) | Not feasible: E1 and E2 are fully booked in Plan 03 §7.2 | — | After week 9 |

If DLT is not approved by 27 Jan:
- Fallback: start the pilot with **email-OTP checkout**. Supabase email OTP needs no DLT. This pulls the T11 piece of P1 (1.5 days) into P0, and the phone is collected unverified for delivery.
- It needs E2 to read the ops flag `checkout_requires_phone_verification=false`.
- Per-buyer limits then key on the verified email plus the unverified phone, which weakens Plan 02 §8.2 duplicate-buyer controls. This is acceptable only with hand-picked sellers and low per-buyer caps.
- Twilio Verify is **not** a DLT bypass: Twilio requires our own DLT registration for India [S].
- Whether MSG91 can deliver OTPs on its own pre-approved template before our DLT clears is [UNVERIFIED]; ask MSG91 in week 0.

### 13A.5 Reservation-only fallback (Plan 03 D3(c))

The flow: a free reservation now, then a payment link once the goal is met, with no money held. My P0 critical path does not change, because a reservation still needs a verified phone. Fake reservations cost nothing, so phone OTP plus one-account-per-phone limits matter more, not less.

| Area | Change |
|---|---|
| Sign-in | None. Phone OTP at reservation; same `<PhoneOtpInline>` |
| Terms/consent | Add a separately versioned `reservation_terms` acceptance (non-binding, free, link sent within N hours of the goal, link expiry, unpaid reservations lapse). The binding batch-terms acceptance (Plan 02 `termsVersionId`) happens at payment. Marketing consents are unchanged |
| Payment-link message | Transactional, not marketing: sent because the buyer asked to be told. Needs a DLT template with a whitelisted, `#url#`-tagged URL. Links point to our domain (`/r/{reservationCode}`), never to a PA short-link domain that isn't whitelisted. At most 2 reminders, within quiet hours (Plan 03) |
| Link landing | `/r/{code}` requires sign-in with the reserving phone (the session usually survives under the 90-day inactivity rule), then hands off to the PA checkout. This keeps payer = reserver for per-buyer limits |
| Erasure | A reservation with no money is not an erasure blocker; erasure cancels open reservations (Agent 2's `canErase` returns true) |
| Staff | Fewer step-up actions in use (no holds), but staff MFA and aal2 stay mandatory |
| Effort | +0.5 day E3 (link landing and template text) |

---

## 14. Test plan

| Level | Tooling | Cases (identity/platform) |
|---|---|---|
| Unit | Vitest | JWT verifier: valid, expired, wrong `iss`/`aud`, `alg:none`/HS256 rejected, unknown `kid` triggers one JWKS refetch, anonymous rejected. Step-up: `amr` totp age 299 s pass / 301 s fail; aal1 fail. Permission matrix snapshot. Phone/email normalisers (`+91 9…`, `09…`, `91…`, landlines rejected). Send SMS hook: signature valid/invalid/stale, +91 filter, caps, breaker, provider 5xx → 503 + `retry-after`, duplicate `webhook-id`. Invitation token hash/expiry/mismatch. Redaction of nested tokens |
| Integration (API + real Postgres + local Supabase Auth) | Vitest + `supabase start`; tokens minted by signing in test users through local GoTrue | Bootstrap idempotent under 10 concurrent calls (one row, one `user.registered`); `ConsentGate` blocks business routes; member of org A → org B resource = 404; VIEWER calling `batch:write` = 403; ADMIN cannot invite ADMIN; signed-out session → 401 within cache TTL; suspended user → 403 immediately; contact change sync; staff without aal2 → 401; **DB security**: publishable key + PostgREST cannot read any table (expect failure) and `anon` has no grants; erasure job anonymises and calls Admin API |
| E2E | Playwright (`apps/web/playwright.config.ts`, projects desktop/tablet/mobile), local Supabase with `[auth.sms.test_otp]` numbers and the local mail catcher API for email codes; `otplib` for TOTP | Buyer: phone sign-up → consent → name → redirect back. Seller: email OTP → onboarding → (Agent 2 stub) org → workspace. Password set + sign-in with password. Recovery via email code + reset. Resend before 60 s shows cooldown. Invite → accept; mismatch blocked. Link Google (mocked provider not possible locally → covered by integration test of callback route). Sign out everywhere. Admin: non-staff blocked; staff forced to enrol TOTP; step-up prompt on a ⬆ action. Delete account blocked then executed |
| Security | Playwright + scripted checks | CSP and `Cache-Control: private, no-store` on protected routes; no `Set-Cookie` on ISR pages; CORS rejects unknown origin; Turnstile required on OTP send (staging, real keys); rate-limit responses surface correctly |
| Staging smoke (post-deploy) | Playwright `@smoke` | `/v1/health`, `/v1/ready`, JWKS reachable from API, `/auth/signin` renders, test-number sign-in, admin sign-in page renders |

---

## 15. Contract for other modules

### 15.1 Guards, decorators and errors (NestJS, `apps/api/src/modules/identity`)

| Item | Usage | Failure |
|---|---|---|
| Global `AuthGuard` | Every route unless `@Public()` | 401 `AUTH_REQUIRED` / `SESSION_REVOKED`; 403 `ACCOUNT_SUSPENDED` |
| `ConsentGate` | Every non-identity route | 403 `CONSENT_REQUIRED` |
| `@UseGuards(TenantContextGuard)` + `X-Organisation-Id` (or `:organisationId`) | Seller routes | 404 `NOT_FOUND` for non-members |
| `@RequirePermissions(...p)` (also exported as `@RequirePermission(p)`, Plan 02's spelling) | Org permissions §5.4 | 403 `PERMISSION_DENIED` |
| `@UseGuards(PublicFormGuard)` + `@PublicForm({ action, perIp, perContact })` | Public write endpoints (§15.7), including Agent 2's interest list | 403 `CAPTCHA_FAILED`, 429 `RATE_LIMITED {retryAfterSec}` |
| `FlagService.get(key, subject)` | Any module (§15.6) | Falls back to the code default |
| `@RequirePlatformPermissions(...p)` | Admin routes (implies aal2) | 403 `STAFF_ONLY`, 401 `MFA_REQUIRED` |
| `@RequireStepUp({maxAgeSec=300})` | ⬆ actions | 401 `STEP_UP_REQUIRED` `{requiredAal:'aal2', maxAgeSec}` |
| `@RequireRecentAuth({maxAgeSec=600})` | Buyer-sensitive actions | 401 `REAUTH_REQUIRED` |
| `@RequireVerified('phone'|'email')` | Checkout, org creation | 403 `PHONE_VERIFICATION_REQUIRED` / `EMAIL_VERIFICATION_REQUIRED` |
| `@RequireMfaEnrolled()` | OWNER payout/publish | 403 `MFA_ENROLMENT_REQUIRED` |
| `@CurrentActor()`, `@CurrentTenant()` | Param decorators | — |
| `MembershipService.addOwner(tx, orgId, userId)` | Agent 2's `POST /organisations` in its transaction | — |
| `ErasureBlockerPort` registry | Agent 2 registers `PreorderRetentionPort.canErase(userId)` (+ seller obligations) | — |
| `UserRiskProfileReader.get(userId)` | Agent 2 risk engine (A1-11, Plan 02 §8.2) | Returns `{accountCreatedAt` (for `NEW_ACCOUNT_VELOCITY` < 24 h and `LATE_SURGE` < 7 d)`, accountAgeDays, signupMethod, phoneVerifiedAt, emailVerifiedAt, phoneHash, emailDomain, nameHash` (salted, for `LINKED_TO_SELLER`)`, otpSmsSendsLast24h` (hook counters)`, distinctSessionIpHashes30d` (from `auth.sessions.ip` via `identity_private.user_session_ips(uuid, since)`)`, deviceIdHashes` (from `X-Device-Id` seen in the last 90 d)`, mfaEnrolled, identitiesCount, phoneChangedLast30d}`. Also `isOrgMember(userId, orgId)` (active or invited) for `SELLER_MEMBER_PURCHASE`. OTP **verify failures are not observable** (browser talks to Supabase directly); device id = first-party random `hl_did` sent as `X-Device-Id`, not a fingerprint [LAWYER: disclose in notice] |

### 15.2 Frontend contract

- `useSession()` (Supabase session, client), `getServerActor()` (server: `getClaims()` + `GET /v1/me`), `apiClient()` that injects `Authorization` and `X-Organisation-Id`.
- Protected prefixes: `/workspace`, `/onboarding`, `/account`, `/orders`, `/checkout`. Unauthenticated → `/auth/signin?redirect=<same-origin path>`.
- Inline checkout sign-in component `<PhoneOtpInline onVerified>` (Agent 2 checkout, Agent 3 G23).
- Post-auth landing: `/auth/continue`.
- **Attribution transport.** The API is cookie-less, so it cannot read `hl_aid`/`hl_attr`. The web reads them (non-HttpOnly, no PII) and sends `attribution` (validated by `attributionSchema` in `packages/contracts`, Agent 3's allow-list, ≤ 1 KB) and `anonymousId` in the body of `POST /v1/me/bootstrap`, Agent 2's `POST /checkout/preorders` and `POST /organisations`, and `POST /v1/waitlist`. The API rejects unknown keys.
- `X-Device-Id` (from `hl_did`) on every API call from the web.

### 15.3 API endpoints owned here

`GET /v1/me` · `POST /v1/me/bootstrap` · `PATCH /v1/me` · `GET/PUT /v1/me/buyer-profile` · `GET /v1/me/sessions` · `GET /v1/me/identities` · `GET/POST /v1/me/consents` · `POST /v1/me/data-export` · `POST|DELETE /v1/me/deletion-request` · `POST /v1/me/not-my-account` · `GET /v1/invitations/preview` · `POST /v1/invitations/accept` · `GET|POST /v1/organisations/:id/invitations` · `POST …/invitations/:invId/resend` · `DELETE …/invitations/:invId` · `GET /v1/organisations/:id/members` · `PATCH|DELETE …/members/:membershipId` · `POST /v1/organisations/:id/ownership-transfer` ⬆ · `POST /v1/waitlist` (public, Turnstile) · `POST /v1/invite-codes/redeem` · `GET /v1/me/referral-code` · `/v1/admin/users*`, `/v1/admin/staff*`, `/v1/admin/data-requests*` · `POST /v1/internal/auth-hooks/send-sms` (signed).

### 15.4 Outbox events emitted (ids only, no PII)

| Event | Payload |
|---|---|
| `user.registered` | userId, signupMethod (`phone_otp`/`email_otp`/`google`), primaryIntent?, anonymousId, firstTouch, lastTouch, inviteCodeUsed?, referralCode? |
| `user.contact_changed` | userId, field (`email`/`phone`), verified |
| `user.profile_completed` | userId, kind (`buyer_profile`) |
| `user.intent_set` | userId, primaryIntent |
| `user.suspended` / `user.reactivated` | userId, byStaffId |
| `user.deletion_requested` / `user.deletion_cancelled` / `user.erased` | userId |
| `user.mfa_enrolled` / `user.mfa_removed` | userId |
| `consent.granted` / `consent.withdrawn` | subjectType, subjectId, purpose, channel, noticeVersion, surface |
| `invitation.created` / `invitation.accepted` / `invitation.revoked` / `invitation.expired` | invitationId, organisationId, role |
| `membership.created` / `membership.role_changed` / `membership.removed` | membershipId, organisationId, userId, role(s) |
| `organisation.ownership_transferred` | organisationId, fromUserId, toUserId |
| `waitlist.joined` / `waitlist.invited` / `invite_code.redeemed` / `referral.attributed` | ids, role, programme |

Analytics (Agent 3 taxonomy): `auth.signup_started`, `auth.signup_completed`, `consent.granted`, `consent.withdrawn`, `waitlist.joined`, `waitlist.invited`, `referral.attributed` are emitted by this module. Transport (A1.7): PostHog Cloud with autocapture off, identified-only person profiles keyed by `userId`, IP discard, client events via a first-party `/ingest` rewrite on the web domain, server events from the worker; feature flags evaluated server-side with `experiment.exposed` logged. `packages/feature-flags` stays the typed flag registry.

### 15.5 Platform guarantees

Public HTTPS endpoint for webhooks: the Cloud Run service URL directly (§10.1), not `api.<domain>`; raw body via `rawBody: true` (already set in `apps/api/src/main.ts`) and HMAC over `req.rawBody`; long work goes to the worker. Browser traffic uses `api.<domain>` (60 s Hosting timeout). Also guaranteed: continuously running worker + Redis, Secret Manager per env, separate test/live provider credentials per env (A1-9), Data API off + RLS on + revokes (A1-10), ISR/CDN caching for public pages with `revalidate ≤ 600` and an OG image route on the Node runtime (A1.6, S-1 confirms `next/og` on App Hosting), `sitemap.xml`/`robots.txt` from the Next.js metadata routes, short links `/s/[code]` (X-16), DLT-registered transactional templates on request (A1.8), Turnstile + throttling on waitlist, interest-list and OTP endpoints (A1.9).

### 15.6 Feature flags and analytics transport (Plan 03 A1.7, G10, G28)

Today `packages/feature-flags/src/index.ts` exports only three research-era constants, and `packages/analytics/src/index.ts` holds the research event union plus an `AnalyticsTracker` interface. No app imports either.

| Piece | Design | Cut / owner |
|---|---|---|
| Flag registry | `packages/feature-flags` replaces the research keys with typed definitions `{ key, kind: 'ops' \| 'release' \| 'experiment', default, variants?, owner }`. Initial keys: `checkout_mode` (ops: `hold` \| `reservation`; Plan 03 D3), `checkout_requires_phone_verification` (ops, true), `seller_invite_only` (ops, true), `whatsapp_otp_enabled` (release, false), Plan 03's `discovery_page_enabled`, `seller_referrals_enabled`, `upi_reserve_pay_enabled`, `buyer_digest_enabled` (release, false) and `pricing_variant` (experiment) | P0-17, E3 |
| Ops and release flags | API `FlagService`: code default → per-env row in `feature_flag_overrides` (key, value JSON, optional allow-list of userIds/orgIds, reason, updatedById), editable in admin with `admin.flags:manage` (audited), cached 30 s. No third-party dependency, so a vendor outage cannot flip a kill switch. Public subset at `GET /v1/flags` | P0-17, E3 |
| Experiments | PostHog multivariate flags, evaluated **server-side** (API or Next.js server) and sticky on `userId` (or `anonymousId` before sign-up); the variant is passed to the client. Never used to vary a live batch's terms (Plan 03 §6.5). PostHog local-evaluation details [UNVERIFIED] | P1, E1 (G28) |
| Exposure logging | `FlagService` emits `experiment.exposed {flag, variant}` (Plan 03 §9.2) the first time a subject is evaluated for a flag each day (dedupe key in Redis), through the server tracker with context properties. Analysis does not depend on PostHog's own flag-called events | P1, E1 |
| Event taxonomy | `packages/analytics`: replace the union with Plan 03 §9.2 names (Agent 3 owns names); a zod schema per event; `assertNoPii()` rejects values that look like an email, phone, PAN, GSTIN or pincode, and free text over 64 characters | P0-21, E1 |
| Browser transport | posthog-js through a first-party `/ingest/*` rewrite on the web origin; autocapture and session recording off; `person_profiles: 'identified_only'`; IP capture off in project settings; `identify(userId)` after bootstrap merges the `anonymousId` history; `reset()` on sign-out. Not loaded on `/auth/*` or `/account/*` (CSP, §10.3) | P0-21, E1 |
| Server transport | `PostHogServerTracker` implements `AnalyticsTracker` in API and worker. Domain events are tracked from the outbox consumer so none are lost; ids only | P0-21, E1 |
| Consent | Whether pseudonymous product analytics of anonymous visitors needs consent under DPDP is [LAWYER] (D-10). Default: first-party only, no IP, no cross-site identifiers; add a banner if counsel requires it | D-10 |

### 15.7 Public endpoint protection (Plan 03 A1.9)

`PublicFormGuard` combines three checks:
- Turnstile server verification (`TURNSTILE_SECRET_KEY`, siteverify, action name checked);
- a Redis sliding-window throttle keyed on client IP (the `X-Forwarded-For` hop confirmed by S-2);
- a second throttle keyed on a salted contact hash.

Limits start as below and are tuned from logs.

| Endpoint | Owner | Auth | Turnstile | Per IP | Per contact / subject | Other |
|---|---|---|---|---|---|---|
| Supabase OTP send | Agent 1 | — | Yes | 30 / 5 min (Supabase) | 5/h and 10/day per phone (hook) | +91 allow-list, global SMS breaker (§3.5) |
| Supabase OTP verify | Agent 1 | — | — | 30 / 5 min (Supabase) | — | 6 digits, 300 s |
| `POST /v1/waitlist` | Agent 1 (E1 builds) | None | Yes | 10 / 10 min | 3/day per contact; dedupe on contact + role | Honeypot field. No automated marketing to an entry until its channel is confirmed: email double opt-in once Resend is wired (P0-8); WhatsApp only after a user-initiated message or OTP |
| `POST /public/batches/:id/interest`, `/public/products/:id/interest` (Plan 02 §11.5) | Agent 2, using `PublicFormGuard` | Optional | Yes when anonymous | 10 / 10 min | 5/day per contact; one active entry per (contact, batch) | Anonymous entries are email only, with double opt-in. SMS/WhatsApp notify requires sign-in with phone OTP, so nobody can enrol a third party's number |
| `GET /v1/invitations/preview` | Agent 1 | None | Yes | 20 / 10 min | — | Masked output |
| `POST /v1/invite-codes/redeem` | Agent 1 | Signed in | — | 10/h | 5 failures/day per user, then a 24 h lock | Codes ≥ 8 chars from a 32-char alphabet |
| `/s/[code]`, `/b/*`, OG images | Web | None | — | CDN | — | Cached ≤ 600 s; no `Set-Cookie` |
| `POST /v1/webhooks/*` | Agent 2 | HMAC | — | — | — | Direct Cloud Run URL, signature check, dedupe (Plan 02 §11.7) |

---

## 16. Assumptions about other modules

| # | Assumption | Owner |
|---|---|---|
| X-1 | Agent 2 owns `organisations` and calls `MembershipService.addOwner` inside `POST /organisations`; Agent 1 owns `memberships`, `invitations` and the role catalogue | Agent 2 |
| X-2 | Agent 2 enforces `@RequireVerified('phone')` on checkout and org creation, and `@RequireStepUp` on its ⬆ actions (its A1-6 list) | Agent 2 |
| X-3 | Agent 2 implements `PreorderRetentionPort.canErase` and keeps financial records (with minimal identifiers) under tax retention after erasure | Agent 2 |
| X-4 | Agent 2 blocks seller members from pre-ordering their own batches (its `SELLER_MEMBER_PURCHASE` rule), reading memberships through Agent 1's service | Agent 2 |
| X-5 | Agent 2 masks buyer PII unless `preorder:read_pii`/`dispatch:export`; OPERATIONS sees masked manifests only (confirmed in Plan 02 A1-4) | Agent 2 |
| X-6 | Agent 2's private document storage (KYB) is server-mediated (signed URLs from the API, secret key never in browsers). If Supabase Storage is used, buckets are private with no `anon`/`authenticated` storage policies | Agent 2 |
| X-7 | Agent 2's admin queues use `StaffGuard` + the platform permissions in §5.4 (its A1-5 names adopted) | Agent 2 |
| X-8 | Agent 3 defines the attribution allow-list, owns analytics event names and lifecycle content, and reads `consent_records` + suppression before every marketing send; transactional sends ignore marketing opt-out | Agent 3 |
| X-9 | Agent 3's waitlist scoring and cohort invites use `WaitlistEntry`/`InviteCode`; when the flag `seller_invite_only` is on, Agent 2's org creation requires `actor.sellerAccessGranted` | Agent 3 + Agent 2 |
| X-10 | Agent 3's referral rewards are paid by Agent 2's fee-credit ledger; Agent 1 only issues codes and records attribution | Agent 3 + Agent 2 |
| X-11 | Promotional SMS (if ever) uses a separate promotional DLT header/templates and TRAI customer-preference rules; Agent 3 owns content, Agent 1 registers | Agent 3 |
| X-12 | Both agree to one squashed baseline migration before the first staging deploy | All |
| X-13 | Agent 3 A1.1 asks for phone-OTP-only buyers. This plan makes **inline checkout** phone-OTP-only (`<PhoneOtpInline>`, no password, account auto-created) but still lets buyers use Google or email OTP on `/auth/signin`; a verified phone is required before any pre-order either way. Funnel metrics should segment by `signupMethod` | Agent 3 |
| X-14 | Agent 3 §5 "one org per verified PAN" is a KYB rule: Agent 2 enforces PAN uniqueness on `organisations`. Agent 1 supplies only one account per verified phone and verified email | Agent 2 + Agent 3 |
| X-15 | Creator/affiliate role (Agent 3 G18, "Later") is not an org role. When built, it is a user-level `CreatorProfile` + `ReferralCode(programme=creator)`, with no new permission in §5.4 | Agent 3 |
| X-16 | Short links (Agent 3 A1.6) are a Next.js route `/s/[code]` → 302 to the canonical `/b/{batchSlug}?ch=…&ref=…`, cacheable ≤ 600 s, no `Set-Cookie`; codes live in Agent 2's or Agent 3's table, resolved through a public API read | Agent 3 |
| X-17 | Pilot (Plan 03 §7.1): Agent 2 provides **staff-created organisations and batches** (`admin.seller:manage`, with payout details entered by staff under step-up). These orgs have `createdById` = a staff user and no members until an OWNER claim invitation at beta (§13A.2 P1). `POST /organisations` (self-serve) waits for week 9 | Agent 2 |
| X-18 | Reservation mode (Plan 03 D3(c)) is Agent 2's `checkout_mode=reservation` flag. Agent 2 links the payment to the reservation on our domain (`/r/{code}`), keeps per-buyer limits on the reserving user, and returns `canErase=true` for reservation-only users (§13A.5) | Agent 2 |

### 16A. Cross-plan coverage check (round 5)

**Plan 02 §15.1: what Agent 2 asks of Agent 1**

| Ask | Status | Where |
|---|---|---|
| A1-1 Verified JWT → `users.id`; email/phone/MFA verified; platform roles | Covered. Verified flags come from `auth.users` timestamps, because the JWT has no `email_verified` claim [V]. `mfaVerified = aal === 'aal2'` | §6.2, §6.3 |
| A1-2 `TenantContextGuard` + `@RequirePermission()` | Covered. Both decorator spellings exported; non-member gets 404 | §6.3, §15.1 |
| A1-3 Permission names | Covered: all 19 verbatim; kept and retired lists match | §5.4, §17 |
| A1-4 Default grants | Covered, with three deliberate differences: MANAGER lacks `batch:publish`, `batch:cancel` and `dispatch:export`; VIEWER lacks `finance:read`; OWNER-only `workspace:transfer_ownership` and `workspace:delete` added. OPERATIONS without `preorder:read_pii` was confirmed by Plan 02 | §5.4 |
| A1-5 Platform permissions, approver ≠ requester | Covered. Differences: MODERATOR also has `admin.catalog:manage`; SUPER_ADMIN has `admin.finance:read` but not refund/payout (separation of duties) | §5.4 |
| A1-6 Step-up list (7 actions) | Covered, all 7: fresh TOTP within 300 s | §7.2, §5.4 ⬆ |
| A1-7 One account per verified phone; audited, rate-limited phone change | Covered: ≤ 2 changes / 30 days, `audit_logs` row and `user.contact_changed` | §4.2, §4.3 |
| A1-8 Erasure deferred while pre-orders are active | Covered: `ErasureBlockerPort` / `canErase`. Automated in P2 (before 13 May 2027); manual during the pilot | §8.3, §13A.2 |
| A1-9 Public HTTPS for webhooks, raw body, worker + Redis, secrets, per-env PA credentials | Covered, and **fixed this round**: webhooks use the Cloud Run URL directly, so the raw body never crosses the Hosting rewrite; PA/KYC secrets listed per env (test in staging, live in prod) | §10.1, §10.6, §15.5, S-2 |
| A1-10 RLS deny-all / Data API locked | Covered, plus a CI check | K-5, §10.4, §10.7 |
| A1-11 Risk-profile feed | Covered, and **fixed this round**: added `accountCreatedAt`, `phoneHash`, `emailDomain`, `nameHash`, `isOrgMember`; `hl_did` cookie defined; IPs from `auth.sessions` | §15.1, §10.3 |
| A1-12 `addOwner`, `seller_invite_only`, erasure ports | Covered; pilot staff-created orgs added as X-17 | §15.1, §16 |

**Plan 03 §15: what Agent 3 asks of Agent 1**

| Ask | Status | Where |
|---|---|---|
| A1.1 Phone-OTP-only buyers, sellers any method | Covered. Checkout is phone OTP only; in the pilot it is the only buyer method | §2.2, X-13, §13A.1 |
| A1.2 Anonymous id merged at sign-up; first- and last-touch | Covered, and **fixed this round**: the API is cookie-less, so attribution travels in request bodies; PostHog `identify` merges anonymous history | §10.3, §11.2, §11.3, §15.2, §15.6 |
| A1.3 Buyer, owner/member and platform roles; dual role | Covered | §2.1, §5.4 |
| A1.4 Per-purpose, per-channel, versioned, append-only consent; withdrawal in ≤ 2 taps; suppression | Covered; withdrawal UI is in the pilot cut (P0-20) | §8.2, §11.2 |
| A1.5 Waitlist, invite codes, referral codes and attribution | Covered: waitlist in P0, codes in P1 | §11.2, §15.3, §13A.2 |
| A1.6 SSR/ISR, OG, sitemap/robots, short links, ≤ 10-min cache | Covered | §10.1, §15.5, X-16 |
| A1.7 Analytics transport with PII rules; flags with exposure logging | **Gap filled this round** | §15.6 |
| A1.8 DLT for OTP and transactional SMS | Covered; pilot receipt and payment-link templates registered in week 0 | §3.2, §13A.3 |
| A1.9 Rate limits and bot protection on waitlist, interest list and OTP | **Gap filled this round**: `PublicFormGuard` covers all public write endpoints, including Agent 2's interest list | §15.7 |

---

## 17. What transfers from the old research-concept docs, and what is obsolete

| Transfers (reuse) | Obsolete (identity/platform area) |
|---|---|
| `users`, `user_identities`, `organisations`, `memberships`, `invitations` (hashed tokens, expiry), `audit_logs`, `outbox_events`, `idempotency_records`, `consent_records`, `suppression_records` | `OrganisationRole` RESEARCHER/ANALYST; permissions `project:*`, `campaign:*`, `report:*` |
| Tenancy rule "organisationId derived from membership, never trusted" (`api-specification.md` §2.2) and `X-Organisation-Id` header | `PanelProfile` and respondent routes `(respondent)/studies`, `participate`, `rewards` (identity parts move to `/account`) |
| Platform roles + MFA for privileged ops (`docs/security/README.md`) | docx auth endpoints `/v1/auth/register…/refresh`, `sessions`/`VerificationToken` tables |
| Error envelope, request-id interceptor, redaction helper, rate-limit table (§15), Idempotency-Key | docx "Cloudflare CDN/WAF in front"; `SESSION_SECRET`; `SUPABASE_JWT_SECRET` |
| `@hunchlabs/api-client` token + org header injection; `test-utils` tenant context builder | Analytics events `campaign.*`, `response.submitted`; email keys `study_invitation`, `report_ready` (Agent 2 renames) |

---

## 18. Contradictions found in code and docs

| # | Where | Contradiction | Resolution |
|---|---|---|---|
| C1-1 | `auth-forms.tsx` | Sign-up is passwordless OTP; sign-in demands a password | K-1/K-2 |
| C1-2 | `auth-flow.ts` vs `verify/page.tsx` | `readPendingVerification` defaults to `seller`; verify signs in as `BUYER`; `enableBuyerAccess` is never set | Account types removed (§2.1) |
| C1-3 | `auth-forms.tsx` | Consent checkbox pre-ticked (`useState(true)`) | Unticked (§8.2) |
| C1-4 | OTP UI vs Supabase | 28 s resend vs 60 s per-user minimum [V]; "10 minutes" copy vs the 1 h Supabase default [V]; code prefilled (`482910`) | §3.4 values |
| C1-5 | `invite/page.tsx` | Trusts org/role/email from query string; accepts without auth | §5.3 |
| C1-6 | `tenant-context.guard.ts` | Comment promises JWT + membership checks; code accepts any Bearer | T9 |
| C1-7 | `apps/admin` | Role and MFA are client-side toggles | T16 |
| C1-8 | `.env.example` / `env.ts` | Legacy anon key + JWT secret alongside new publishable key; `SESSION_SECRET` required but unused; no secret key | §10.6 |
| C1-9 | `main.ts` | CORS only allows `APP_BASE_URL`; admin is blocked; `credentials: true` though API is Bearer-only | T9 |
| C1-10 | `Dockerfile.*` | Package tsconfigs extend `tsconfig.base.json`, which is never copied | T4 |
| C1-11 | `apps/web/package.json` | `next ^15.2` vs `eslint-config-next ^16.5.1` | T3 |
| C1-12 | docx v1.1 §21.2 | Cloudflare CDN/WAF in front of web vs Firebase hosting constraint | §10.2 |
| C1-13 | docx §21.3 / api-spec §2.1 | "Next.js manages HttpOnly cookies" vs `@supabase/ssr` browser-readable cookies | §10.3 (accepted, mitigated) |
| C1-14 | `docs/architecture/database-schema.md` §4.1 vs this plan | Separate internal `users.id` vs `users.id = auth.users.id` | K-4 (provider columns kept for portability) |
| C1-15 | Shared brief "owner/admin/member" vs code's 5 roles vs Agent 2's permission list | Five roles with new names | K-8 |
| C1-16 | `docs/architecture/ADR/README.md` ADR-004 "email/phone OTP" | Also Google OAuth in code | Google added (§2.2) |

---

## 19. Spikes and verification items (close before or during T1–T5)

| # | Question | How | Blocks |
|---|---|---|---|
| S-1 | Can App Hosting build `apps/web` and `apps/admin` from this pnpm + Turborepo workspace (GitHub-less local-source deploy, `rootDir`)? Does `next/og` work? SSR→API Mumbai latency? Can Log Router sinks capture App Hosting request logs into the Mumbai bucket? Default domain pattern? | Throwaway staging backend | T5, D-3 |
| S-2 | Firebase Hosting rewrite to Cloud Run, browser traffic: `Authorization` and `X-Organisation-Id` pass, which `X-Forwarded-For` hop is the real client IP (needed by `PublicFormGuard`), CORS preflight, request-size limit [UNVERIFIED]. Webhooks bypass the rewrite (§10.1), so a raw-body check is needed only for the direct run.app path (a plain Cloud Run proxy, expected intact) | Echo service | T4, P0-2 |
| S-3 | Send SMS hook: payload fields (any channel/type?), MSG91 latency vs 5 s budget, whether Supabase invalidates an OTP after N failed verifies (ask Supabase support) | Staging + support ticket | T10, D-4 |
| S-4 | Upstash availability in AWS `ap-south-1`; BullMQ command volume on fixed plan | Console | T1 |
| S-5 | `postgres` can read `auth.sessions`/`auth.mfa_factors`/`auth.identities` via `SECURITY DEFINER` on hosted Supabase; JWT `iss` value with custom domain | Staging SQL + token decode | T9 |
| S-6 | DLT: does `@<domain> #code` need URL whitelisting; effect of TCCCPR Third/Fourth Amendments 2026 on service SMS; MSG91 TM binding steps | MSG91 support + TRAI text | F-0, T10 |

---

## 20. Plan audit trail (rounds)

| Round | Found | Resolved by |
|---|---|---|
| 1 | Checklist coverage draft; code read (`auth-flow.ts`, forms, middleware, guard, env, Docker, schema) | Draft §1–§14 |
| 2 | App Hosting has no Mumbai region | K-10 split (web Singapore, API/DB Mumbai) + latency rules + D-3 |
| 2 | Cloud Run domain mapping unavailable in asia-south1, preview only | K-11 Hosting rewrite |
| 2 | Hosting strips cookies except `__session` | Rejected classic-Hosting Next.js; API stays cookie-less |
| 2 | Textlocal (Supabase's India-relevant built-in) is gone | K-3 hook + MSG91 |
| 2 | Supabase per-IP limits would see the server IP if OTP were proxied | Browser-direct OTP; `Sb-Forwarded-For` noted for later |
| 2 | Data API exposure risk; May 2026 default change | K-5 + CI check |
| 3 | JWT has no `email_verified` claim | Verified flags sourced from `auth.users` via DB snapshot |
| 3 | Sibling plans' requests (Agent 2 A1-1…A1-11, Agent 3 A1.1…A1.9) | Adopted Agent 2 permission names, 5-minute step-up, `PreorderRetentionPort`, risk profile; added waitlist/invite/referral/attribution/analytics transport for Agent 3 |
| 3 | CERT-In requires 180-day logs in India; Supabase Pro keeps 7 days | Mumbai log bucket + auth audit archive + D-8 |
| 3 | Pre-ticked consent box | §8.2 |
| 4 | Re-read Plans 02 and 03 after they referenced this draft. Plan 02 answered the OPERATIONS PII question; DPDP phase-3 date differed (13 vs 14 May 2027); Plan 03 assumes phone-OTP-only buyers, "one org per PAN", a creator role and short links | §5.4 note, §8.1 date, X-5, X-13…X-16 |
| 4 | Send SMS hook routed through the Hosting rewrite added a hop and a dependency inside a 5 s budget; API outage = no phone OTP | Hook targets the Cloud Run URL; availability row in §3.5 |
| 4 | Several claims were tagged [V] on weaker evidence (legacy-key revoke timing, App Hosting env precedence, SMS default expiry) | Reworded or tag removed |
| 5 (coordinator round 2) | Plan 03's week-5 pilot assigns no engineer to this plan's work (57.5 days) | §13A: P0/P1/P2 cuts (35 / 20.5 / 6.5 days), E3 + E4 required (D-12), calendar table, earliest prod phone-OTP checkout Wed 27 Jan 2027 |
| 5 | Twilio Verify was listed as the DLT stop-gap, but Twilio also needs DLT [S] | Email-OTP fallback (§3.1, §13A.4, D-2, D-13) |
| 5 | A1-9: webhook HMAC raw body would cross the Hosting rewrite (unverified) | Webhooks and the SMS hook use the Cloud Run URL directly; PA/KYC secrets added (§10.1, §10.6, §15.5, S-2) |
| 5 | A1-11 fields didn't cover Plan 02 §8.2 rules (`< 24 h` accounts, linked-to-seller contact match); `hl_did` was undefined | §15.1 fields, §10.3 cookie |
| 5 | A1.2: the API can't read web cookies | Attribution in request bodies (§15.2) |
| 5 | A1.7 flags/exposure and A1.9 interest-list protection were thin; interest lists could enrol third-party phone numbers | §15.6, §15.7 |
| 5 | Pilot has admin-created orgs with no owner; reservation fallback (D3(c)) | X-17, X-18, §13A.5 |
| 5 | No web search this round; new items are reconciled from the repo and the three plans, with new external claims tagged [UNVERIFIED] (Google Internal consent screen, MSG91 lead times, PostHog local evaluation, Hosting request-size limit) | — |

---

## 21. Decisions needed from the founder

| # | Decision | Recommendation |
|---|---|---|
| D-1 | Primary domain (e.g. `hunchlabs.in` vs `.com`), DLT header string, staff Google Workspace domain | Register `.in` as canonical (India-first, also used in DLT header proof); keep `.com` redirecting if owned |
| D-2 | SMS provider and OTP budget; who signs the DLT entity registration (company PAN/GST/CIN, authorised signatory) | MSG91 + own DLT, **submit the PE registration on Mon 28 Dec** together with the receipt and payment-link templates (§13A.3); daily breaker 2,000 SMS. If DLT is late, start the pilot on email-OTP checkout (§13A.4), not on Twilio |
| D-3 | Data residency: DB + API in Mumbai with SSR in Singapore (App Hosting has no Mumbai region), vs all-Singapore for lower SSR latency | Mumbai for data and API; revisit only if S-1 shows p95 app-page TTFB > 800 ms |
| D-4 | WhatsApp OTP (Meta business verification, BSP choice, number) | Phase 2, after SMS is live; it cuts per-OTP cost and works where SMS is filtered |
| D-5 | Age policy | 18+ only by self-declaration; no minors (confirm with counsel) |
| D-6 | Phone-SMS MFA add-on ($75/mo) for sellers who can't use authenticator apps | No at MVP; TOTP only; revisit on support evidence |
| D-7 | PITR ($100/mo for 7 days) | Turn on before real money flows (Agent 2's M4 gate) |
| D-8 | Legal: privacy notice + consent text, retention schedule (tax/GST), Grievance Officer/DPO, CERT-In log-location reading for Supabase logs, cross-border processors (PostHog/Resend), DPDP readiness by 13 May 2027 | Engage counsel in Q1 2027; ship the mechanics now so only text and periods change |
| D-9 | Monthly platform budget (~$175–210 + SMS growth) and billing alerts | Approve; budget alerts at 50/90/100 % |
| D-10 | Analytics vendor (PostHog Cloud, EU/US region) | Approve PostHog with pseudonymous IDs only; alternative is first-party events in Postgres |
| D-11 | Account merges (duplicate phone vs Google accounts) | Not offered at MVP; support handles case by case |
| D-12 | Staffing for this plan. Plan 03 §7.2 assigns only E1 (web/growth) and E2 (payments); nobody owns the 35-day pilot cut (§13A.2) | Hire or contract **E3 (identity/platform, full-time from Mon 4 Jan)** plus **E4 (DevOps contractor, ~15 days in weeks 1–4)**. With E3 only, live money moves to about 17 Feb; with neither, the week-5 pilot is not achievable |
| D-13 | Pilot auth scope | Buyers phone OTP only; staff Google (Internal consent screen) + TOTP; no seller sign-in until beta. If DLT is late, email-OTP checkout behind `checkout_requires_phone_verification=false` (with Agent 2) |

---

## 22. Sources (all accessed 2026-12-23)

Research limits in this session: the web-search budget ran out before every claim could be cross-checked; the MeitY DPDP Act PDF (403), the CERT-In FAQ (404) and the image-only TRAI 2026 amendment PDFs could not be read. Claims resting on those are tagged `[S]` or `[UNVERIFIED]` above and are listed in §19 for spikes.

**Supabase**
- Phone login (providers, WhatsApp, defaults): https://supabase.com/docs/guides/auth/phone-login
- Send SMS hook: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
- Auth hooks (plans, 5 s/2 s timeouts, retries): https://supabase.com/docs/guides/auth/auth-hooks
- Before User Created hook: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
- Rate limits (incl. `Sb-Forwarded-For`): https://supabase.com/docs/guides/auth/rate-limits
- JWT signing keys / JWKS: https://supabase.com/docs/guides/auth/signing-keys
- JWT claims: https://supabase.com/docs/guides/auth/jwt-fields
- Sessions: https://supabase.com/docs/guides/auth/sessions
- Identity linking: https://supabase.com/docs/guides/auth/auth-identity-linking
- MFA: https://supabase.com/docs/guides/auth/auth-mfa
- Passkeys (experimental): https://supabase.com/docs/guides/auth/passkeys ; changelog https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta
- CAPTCHA: https://supabase.com/docs/guides/auth/auth-captcha
- Redirect URLs: https://supabase.com/docs/guides/auth/redirect-urls
- Custom domains: https://supabase.com/docs/guides/platform/custom-domains
- Custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp
- Audit logs: https://supabase.com/docs/guides/auth/audit-logs
- Log drains: https://supabase.com/docs/guides/telemetry/log-drains
- Prisma guide: https://supabase.com/docs/guides/database/prisma
- Connecting to Postgres: https://supabase.com/docs/guides/database/connecting-to-postgres
- Next.js server-side auth: https://supabase.com/docs/guides/auth/server-side/nextjs
- Tables not auto-exposed (May 2026): https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
- API keys migration: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys ; https://supabase.com/docs/guides/api/api-keys
- Pricing: https://supabase.com/pricing

**Firebase / Google Cloud**
- App Hosting overview (frameworks, regions): https://firebase.google.com/docs/app-hosting/about-app-hosting
- `apphosting.yaml`: https://firebase.google.com/docs/app-hosting/configure
- Monorepos: https://firebase.google.com/docs/app-hosting/monorepos
- Alternative deploys (local source, Terraform): https://firebase.google.com/docs/app-hosting/alt-deploy
- Multiple environments: https://firebase.google.com/docs/app-hosting/multiple-environments
- App Hosting costs: https://firebase.google.com/docs/app-hosting/costs
- Hosting → Cloud Run: https://firebase.google.com/docs/hosting/cloud-run
- Hosting cache & cookies (`__session`): https://firebase.google.com/docs/hosting/manage-cache
- Cloud Run custom domains: https://docs.cloud.google.com/run/docs/mapping-custom-domains
- Cloud Run worker pools: https://docs.cloud.google.com/run/docs/deploy-worker-pools
- Cloud Run IAP: https://docs.cloud.google.com/run/docs/securing/identity-aware-proxy-cloud-run
- Cloud Run pricing: https://cloud.google.com/run/pricing
- Memorystore pricing: https://cloud.google.com/memorystore/docs/redis/pricing

**India regulation**
- DPDP Rules explainer (PIB, 17 Nov 2025): https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf
- DPDP Rules highlights [S]: https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/ ; https://chambers.com/articles/s-r-data-india-s-digital-personal-data-protection-regime-takes-effect
- CERT-In Directions 28 Apr 2022: https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf
- TRAI TCCCPR Second Amendment PR (12 Feb 2025): https://cms.trai.gov.in/sites/default/files/2025-02/PR_No.11of2025.pdf ; regulation https://trai.gov.in/sites/default/files/2025-02/Regulation_12022025.pdf ; suffix summary [S] https://www.chronicleindia.in/current-affairs/13444-amendments-to-tcccpr-2018
- TRAI URL/APK/callback whitelisting directions: https://trai.gov.in/sites/default/files/Direction_20082024.pdf ; https://trai.gov.in/sites/default/files/2025-11/Directions_18112025_0.PDF ; traceability PR https://cms.trai.gov.in/sites/default/files/2024-12/PR_No.92of2024.pdf
- TRAI Third Amendment 2026 (image PDF, not readable): https://www.trai.gov.in/sites/default/files/2026-09/PR_No119of2026.pdf ; Fourth Amendment [S] https://www.trai.gov.in/sites/default/files/2026-11/Regulation_TCCCPR_04112026.pdf
- DLT fees/timelines [S]: https://www.infobip.com/docs/essentials/asia-registration/dlt-registration ; https://developer.exotel.com/docs/sms-support/dlt-registration

**Providers**
- Twilio India SMS pricing: https://www.twilio.com/en-us/sms/pricing/in ; Verify pricing https://www.twilio.com/en-us/user-authentication-identity/pricing/verify ; India guidelines https://twilio.com/guidelines/in/sms
- Textlocal India shutdown: https://www.textlocal.in (notice) [via search]
- MSG91 pricing [S]: https://productgrowth.in/numbers/sms-otp-cost-india/ ; https://www.messagecentral.com/blog/sms-otp-pricing-india
- WhatsApp pricing: https://developers.facebook.com/docs/whatsapp/pricing ; India rates [S] https://www.interakt.shop/whatsapp-business-api/whatsapp-business-api-pricing/
- Resend pricing: https://resend.com/pricing
- Upstash pricing: https://upstash.com/pricing/redis
