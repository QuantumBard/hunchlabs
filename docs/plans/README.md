# HunchLabs plans: index and founder decisions

**Status:** planning converged after three rounds across three plans (23 Dec 2026). Implementation is in progress on branch `feat/preorder-platform-mvp`, using the recommendations below as defaults. Business numbers live in config or batch terms, so changing a decision means changing config, not code.

| Plan | Scope |
|---|---|
| [01 — Identity, auth & platform](01-identity-auth-platform.md) | Sign-up/sign-in (phone OTP, email OTP, Google), OTP & DLT, recovery, sessions, roles & permissions, MFA/step-up, DPDP, Firebase App Hosting + Cloud Run + Supabase, environments, CI/CD |
| [02 — Companies, products & pre-orders](02-companies-products-preorders.md) | Seller onboarding & KYB, products & compliance, batches, checkout, payment holds via an RBI-authorised PA, refunds, release policy, fees & tax, dispatch, trust & safety, data model, API |
| [03 — Growth & marketing](03-growth-marketing-strategy.md) | ICP, competition, positioning, cold start, channels, pricing, launch plan relative to P (pilot live-money date), metrics, growth features, marketing compliance, budgets, kill criteria |

The old research-platform docs (`docs/product/*`, `docs/architecture/database-schema.md`, `api-specification.md`) are superseded for this scope and were left unedited.

## The product in one line

Makers pre-sell their first production batch. Buyers pay into a hold at an RBI-authorised payment aggregator. If the **batch goal** is met by the cutoff, the batch is made and dispatched as a whole. If not, buyers get a full refund automatically.

## Time-critical actions (this week and next)

| # | Action | Deadline | Source |
|---|---|---|---|
| 1 | Apply to **Razorpay Route and PayU** (Route needs > ₹40 lakh turnover). Get **written** confirmation of holds ≥ 120 days, tranche releases and reversal-backed refunds | Confirmation by **Fri 22 Jan 2027**, else the pilot runs reservation-only (D3(c)) | 02 D-1, D-15 · 03 D3 |
| 2 | Submit **TRAI DLT** entity, header and OTP/receipt templates; open an MSG91 account | **Mon 28 Dec 2026** | 01 D-2, §13A.3 |
| 3 | Buy the domain (`.in` canonical) and confirm the staff Google Workspace domain | Week 0 | 01 D-1 |
| 4 | **Staffing:** a second commerce engineer (E2b), an identity/platform engineer (E3) and a DevOps contractor for about 3 weeks (E4), all from Mon 4 Jan | 4 Jan | 01 D-12 · 02 D-16 · 03 D15 |
| 5 | Engage a **lawyer and a CA**. The pilot legal subset (buyer terms, refund sentence, release and Buyer Protection wording, DPDP notices, e-commerce disclosures) must be signed off by **Fri 5 Feb** | 5 Feb | 01 D-8 · 02 §18 · 03 D14 |
| 6 | **Consumer Protection (E-Commerce) Amendment Rules 2026 take effect 1 Jan 2027.** Before any live listing: appoint nodal and grievance officers, join the National Consumer Helpline convergence programme, run a dark-pattern self-audit. Remove misleading site copy now ("escrow", flat "18% GST", the non-existent buyer network, ₹149/₹499/₹999 plans) | 1 Jan / before listings | 02 founder actions · 03 D6, §13 |
| 7 | Register HunchLabs for GST as an e-commerce operator and get a TAN (for TCS/TDS) | Before P | 02 founder actions |
| 8 | Confirm HunchLabs' own FSSAI obligation as an e-commerce food business operator | Before the first food batch | 02 founder actions |

**Pilot live-money date (P):** early **Mon 15 Feb 2027**, if staffed per #4 and #1 and #5 land on time. Base **Mon 15 Mar**. Phone-OTP checkout can be live by about 27 Jan if DLT clears (01 §13A.4).

## Business decisions (recommendation in bold)

| Topic | Recommendation | Source |
|---|---|---|
| Public name | Retire "Assured Batch Capital" (it reads like an assured-return investment). Use **"Batch goal"** and "all-or-nothing pre-orders" | 03 D1 · 02 D-6 |
| Money wording | **"Held by our RBI-regulated payment partner; released to the maker per the batch's release terms; automatic refund if the batch isn't funded."** No "escrow" unless a trustee escrow is used | 02 D-6 |
| Beachhead | **Shelf-stable packaged food & beverage plus up to 2 apparel slots, in one metro (Bengaluru by default)** | 03 D2 |
| Release of held money | **NEW sellers: ≤ 30% at goal, only against a verified supplier PO (maker-checker), then 60% at dispatch and 10% after the delivery window. ESTABLISHED: ≤ 50/40/10.** | 02 D-2, D-4 · 03 D4 |
| Buyer Protection | **Capped refund commitment of up to ₹5,000 per pre-order, backed by a reserve: ₹1,00,000 founder seed plus 0.5% of filled GMV.** Not offered in reservation-only mode | 02 D-5 · 03 D17 |
| Pricing | **Free until filled; 6% success fee on dispatched value + 18% GST on the fee; no buyer fee; 0% for the first 10 Founding Makers.** Contribution ≈ +1.25% / +1.8% of GMV at 50% / 70% fill. Switch to a deposit model if more than 50% of batches fail | 02 D-3, §6.6a · 03 D5 |
| Seller caps | **NEW ₹1.5 lakh, ESTABLISHED ₹5 lakh, TRUSTED admin-set ≤ ₹15 lakh** | 02 D-7 · 03 D9 |
| Time limits | **Live ≤ 30 days (+ one ≤ 14-day extension); dispatch ≤ cutoff + 45 days; holding ≤ 90 days planned, 120 days hard limit** | 02 D-8 · 03 D10 |
| Refund promise | **"If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days."** | 02 D-11 |
| Categories | **Pilot: food + ≤ 2 apparel. Beta: + home non-electrical. Personal care from Q2 2027. No hardware or B2B in 2027** | 02 D-9 · 03 D8 |
| GST-unregistered makers | **Allowed, intra-state delivery only, ₹1.5 lakh cap** | 02 D-10 |
| Return policies | **Food: damage or wrong item, 48 h. Apparel: defects or mislabelled size, 7 days. Home: damage, 48 h** | 02 D-12 |
| Public progress | **Show from 10% or 10 buyers, real counters only, never hidden once shown** | 03 D11 |
| Brand / marketplace role | **HunchLabs brand; HunchLabs operates the marketplace; buyer data shared with the seller for fulfilment only** | 03 D12, D13 |
| Marketing budget | **Lean (~₹50k/month) until the pilot gate** | 03 D7 |
| Launch date | **Plan on the base date and staff for the early one; announce no public date until the hold is confirmed and the ₹1 test batch passes** | 03 D16 |
| KYC vendor | **Get quotes from Setu and Cashfree Secure ID** | 02 D-14 |

## Platform decisions

| Topic | Recommendation | Source |
|---|---|---|
| Sign-in | **Buyers: phone OTP (inline at checkout). Sellers: email OTP or Google (from beta). Staff: Google Workspace plus mandatory TOTP** | 01 K-1, D-13 |
| Hosting | **Web and admin on Firebase App Hosting (Singapore; no Mumbai region). API and worker on Cloud Run in Mumbai. Supabase in Mumbai** | 01 K-10, D-3 |
| Cost | **About $175–210/month plus SMS**, with budget alerts at 50/90/100% | 01 D-9 |
| Database recovery | **Turn on point-in-time recovery before real money** (~$100/month) | 01 D-7 |
| Analytics | **PostHog with pseudonymous IDs only** | 01 D-10 |
| Age | **18+ only, self-declared** | 01 D-5 |
| WhatsApp OTP / SMS MFA / account merges | **Phase 2 / no / support-only** | 01 D-4, D-6, D-11 |
| Migration | **Squash the 14 Dec init migration into one baseline.** Confirm no remote Supabase database has data under the old migration before deploying | 02 D-13 |

## Still unverified

Web research ran out during round 1, so these items need checking (most are legal or tax, for counsel or a CA):

- Plan 01 §19: spikes S-1 to S-6 (App Hosting monorepo build, Hosting rewrite headers, Send-SMS hook, Upstash in Mumbai, auth-schema access, DLT).
- Plan 02 §18: L-1 to L-11 (lawyer) and CA-1 to CA-7 (CA), plus `[VERIFY]` tags. The biggest are written PA hold terms, PayU partial release, and the exact 2026 e-commerce rule text.
- Plan 03 §16: V1 to V19, including UPI zero-MDR below ₹2,000, Reserve Pay eligibility and the FSSAI thresholds.
