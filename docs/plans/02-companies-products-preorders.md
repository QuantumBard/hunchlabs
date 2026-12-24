# Plan 02: Companies, Product Listings & Pre-order Batches

| | |
|---|---|
| **Status** | Proposed plan (v1.1, round 2: joint values with Plan 03 and a pilot critical path; see §20). No code has changed yet |
| **Date** | 2026-12-23 |
| **Scope owner** | Agent 2: seller organisations, KYB, payout accounts, catalogue, media, categories, batches, pre-orders, checkout, buyer addresses, payments, escrow, refunds, payouts, fees and tax, dispatch, trust & safety, admin moderation |
| **Sibling plans** | `01-*` (Agent 1: identity, sessions, roles and permission catalogue, MFA/step-up, Firebase/Supabase platform, CI/CD). `03-growth-marketing-strategy.md` (Agent 3: growth) |
| **Supersedes (for this scope)** | `docs/product/roadmap.md`, `docs/product/pricing-model.md`, `docs/architecture/database-schema.md`, `docs/architecture/api-specification.md`, `packages/database/prisma/schema.prisma`. Those describe the earlier customer-validation concept and were left unedited, as instructed |

> **Legal note.** This is an engineering plan, not legal or tax advice. Every regulatory, tax or provider claim has a source and an access date (§19). Items marked **[CA]** need a chartered accountant to confirm. Items marked **[LAWYER]** need counsel. Items marked **[UNVERIFIED]** could not be confirmed from a primary source.

---

## 0. Decisions at a glance

| # | Decision | Rationale (section) | Rejected |
|---|---|---|---|
| P-1 | **HunchLabs never holds buyer money in its own account.** Collection, holding and refunds run through an RBI-authorised Payment Aggregator. HunchLabs is the marketplace merchant, with every seller onboarded as a sub-merchant/linked account | HunchLabs cannot become a PA (₹15 cr net worth; a PA may not run a marketplace). PA Directions 2025 require onboarded sellers and escrow at a scheduled bank (§6.1) | Pooling in a HunchLabs current account (unauthorised payment system and deposit risk); "HunchLabs escrow" wording |
| P-2 | **Razorpay Route: 100 % of each payment goes to the seller's linked account as on-hold transfers with no expiry.** Refunds use `reverse_all`. Release happens per the batch release policy. Fees come from a partial reversal at release | Indefinite hold, API release, reversal-backed refunds, and UPI/cards on one checkout. Nothing reaches HunchLabs before success (§6.3) | Cashfree Easy Split (45-day hold cap, then settles to us); manual capture (3-day limit); UPI OTM (limited coverage) |
| P-3 | **Provider fallback:** Route needs > ₹40 lakh turnover and use-case approval (D-1). If refused: PayU split → Cashfree Easy Split (quick-turn batches only) → trustee escrow for beta (Escrow+/OneEscrow/CastlerX; the only path that pays suppliers directly). If no written hold approval by 22 Jan: D3(c) seller-collected reservations for the pilot (§6.2a, §13.3, D-15) | Eligibility is the main launch risk | Building on an unconfirmed provider |
| P-4 | **Joint release policy (with Plan 03 D4), in the immutable terms:** NEW sellers ≤ 30 % at FUNDED, only against a verified supplier PO (maker-checker), then 60 % at dispatch and 10 % after the delivery window. ESTABLISHED ≤ 50/40/10. Buyer exposure ≤ 30 % of a pre-order, covered by Buyer Protection (D-2, D-4, D-5) | Honest, bounded "cash before cost" for first batches while buyers stay protected (§6.4) | 100 % at fill; Plan 03's original 60 % first-batch advance; 0 % for first batches |
| P-5 | **Money-holding: planned ≤ 90 days, hard ceiling ≤ 120 days** (first payment → dispatch deadline; joint with Plan 03 D10). Refunds start ≤ 24 h after the trigger and never later than 15 days | Normal refunds stop after 6 months. 365-day deposit exclusion. BUDS 15-day deemed-deposit rule (§5.1, §6.1) | 150/180-day bounds |
| P-6 | **Funding = committed capital ≥ target at close**, net of risk-held pre-orders. Overfunding allowed up to `maxUnits` | Matches the product promise. Bundles make a unit count misleading (§5.1) | Dual unit+capital test; hard stop at target |
| P-7 | **Immutable, versioned batch terms** (canonical JSON + SHA-256). Material changes only via amendments that let buyers choose. Free buyer cancellation until close | CP E-Com Rules: no cancellation charges, explicit consent (§5.3–5.6) | Editable live batches |
| P-8 | **Fees:** 6 % all-in success fee on dispatched value + 18 % GST on the fee, no buyer fee, Founding Maker waivers (aligned with Plan 03 D5, D-3). TCS 0.5 % (s.52) and TDS 0.1 % (ITA 2025 s.393) are withheld at release | Free until filled. Withholding happens when the supply happens (§6.5–6.6) | Listing fee by default; buyer protection fee |
| P-9 | **Sellers:** companies, LLPs, firms, proprietors and GST-unregistered individuals (enrolled; intra-state only). **Every NEW seller capped at ₹1.5 lakh goal** (joint with Plan 03 D9). PAN, bank penny-drop and GSTIN/FSSAI checks: manual in the pilot, then Setu (Cashfree fallback), ≈ ₹15–25 per seller | 2023 GST enrolment route for unregistered sellers via ECOs (§3) | GSTIN mandatory (excludes the core segment) |
| P-10 | **Categories (joint):** pilot = shelf-stable packaged food & beverage + ≤ 2 apparel slots; beta adds non-electrical home goods; Indian origin only. Personal care Phase 3 (≥ Q2 2027). Hardware/kits and B2B excluded in 2027. Apps/SaaS and services out | Compliance load (FSSAI, LM, BIS, Cosmetics) and the need for physical dispatch (§4.1) | All six site categories at launch |
| P-11 | **Disclosures built for the CP E-Com (Amendment) Rules 2026 in force 1 Jan 2027:** seller block, LM 6(10) declarations, total price breakup, 48 h acknowledgement + complaint copy, seller name on invoice at equal font size, yearly dark-pattern self-audit (§4.4, §4.5) | Rules change nine days from today | Building to the 2020 text |
| P-12 | **Media:** R2 + Cloudflare Images for public media. Supabase Storage (Mumbai, private, server-signed URLs) for KYB documents, invoices and proof of delivery (§4.6) | $0 egress for public assets. India residency for PII documents | Firebase Storage (Blaze, egress cost, no gain) |
| P-13 | **Dispatch:** whole-batch release at LOCKED; manifest and labels via the seller's own courier in the MVP, Shiprocket via the seller's account in Phase 2. Pincode zones. Late-delivery refund path (§7) | Smallest operational surface for the pilot | Platform-run 3PL |
| P-14 | **Trust & safety:** seller members cannot buy their own batches; linked or shared-instrument orders are held and excluded from capital; concentration and late-surge review before FUNDED (§8.2) | Prevents fake funding | Counting every paid order |
| P-15 | **Data:** new models in §9.2 on the existing ledger, outbox, audit and idempotency tables; research tables retired; one squashed baseline migration with Plans 01 and 03 (D-13) | No production data; one coordinated reset | Incremental migration of research tables |
| P-16 | **Pilot critical path (§13.3):** pilot cut ≈ 45 engineer-days (full plan ≈ 97). With 2 engineers, first held-money batch **Mon 15 Feb 2027**, if a PA confirms holds by 22 Jan. Otherwise D3(c) seller-collected reservations as a time-boxed fallback. E2 alone means ≈ 15 Mar | Week 5 (Plan 03) is not reachable for held money with one engineer | Going live without written PA hold confirmation |

---

## 1. What exists today and what changes

### 1.1 Codebase reality check (read on 2026-12-23)

| Area | What the code actually has | Consequence for this plan |
|---|---|---|
| `packages/database/prisma/schema.prisma` + `migrations/20261214130341_init` | 34 tables for the research concept: `projects`, `campaigns`, `campaign_versions`, `participations`, `responses`, `price_books`, `campaign_quotes`, `campaign_orders`, `payments` (FK to `campaign_orders`), `campaign_budget_ledger`, `reports`. Shared tables: `users`, `organisations`, `memberships`, `invitations`, `assets`, `categories`, `moderation_cases`, `audit_logs`, `outbox_events`, `idempotency_records`, `payment_events`, `consent_records`, `suppression_records` | Keep the shared tables. Replace the research tables (§9.3). The only migration is a 9-day-old dev init with no production data (to confirm, D-13), so a squash-and-reset is cheaper than an incremental migration |
| `OrganisationRole` enum | `OWNER, ADMIN, RESEARCHER, ANALYST, VIEWER`. The UI relabels `RESEARCHER` as "Batch Manager" and `ANALYST` as "Ops Analyst" (`team/page.tsx:95-97`, `workspace-shell.tsx:234-236`) | The shared vocabulary says "owner/admin/member", but the code has five roles. Agent 1 owns the rename (§15.1). This plan names **permissions**, not roles |
| `packages/auth/src/permissions.ts` | `workspace:*`, `member:*`, `project:*`, `campaign:*`, `billing:*`, `report:*` | Needs a new catalogue of permissions (§15.1). The `project:*`, `campaign:*` and `report:*` families become obsolete |
| `apps/api` | Stub controllers (`projects`, `campaigns`, `workspace`, `health`). `TenantContextGuard` only checks that the headers are present. `rawBody: true` is already enabled for webhook signatures | All endpoints in §11 are new. The webhook raw-body prerequisite is already met |
| `packages/domain` | `Money` (bigint paise, add/subtract/multiplyByInteger). State machines for Campaign, Quote and Order only | Add percentage/bps math with explicit rounding, proportional `allocate()`, GST-inclusive extraction, and new state machines (§10) |
| `packages/contracts` | Zod schemas for the research concept. `moneyMinorSchema = z.number().int()` allows negatives | Add new modules (§12.3). Add `nonNegativeMoneyMinorSchema` |
| `apps/worker` | Queue names (`payment-reconciliation`, `incentive-payout`, …). Outbox poller skeleton that does not publish yet | Add queues for batch cutoff, refunds, releases, KYC and reconciliation (§11.6) |
| `apps/web` | Every page runs on `lib/mock-service.ts` (localStorage). Copy is already reworded for pre-orders, but the data shapes are survey shapes: questions, `PRICE_TEST` blocks, incentives, credits | The routes get rebuilt on real contracts (§12) |
| `apps/admin` | One `AdminConsole` component with sections `moderation`, `quality`, `finance`, `flags`, `audit`, all mock data | Becomes real queues (§12.2) |
| Storage | ADR-006 chose Cloudflare R2. `S3_*` env vars and an `Asset` model with `storageProvider = cloudflare_r2` exist. No Firebase code anywhere | The storage decision is in §4.6 |
| `packages/email` | Template keys are research names (`study_invitation`, `campaign_approved`), but the copy is already about pre-orders | Rename the keys (§12.4) |

### 1.2 Reuse, adapt or retire

| Existing artefact | Verdict | Notes |
|---|---|---|
| `User`, `UserIdentity` | Reuse (Agent 1) | Buyers and seller members are the same `User` |
| `Organisation` | **Adapt** | Becomes the seller company: add `legalEntityType`, `displayName`, `status` enum, `publicSlug` rules. Compliance data moves to a 1:1 `SellerProfile` |
| `Membership`, `Invitation` | Reuse | Role names are Agent 1's call |
| `Category` | **Adapt** | Add `fulfilmentClass`, `preorderEnabled`, a compliance schema id, and `status` as an enum |
| `Asset` (+ `AssetScanStatus`) | **Adapt** | Add `purpose` and `PUBLIC` visibility, image dimensions, and `moderationStatus` |
| `ModerationCase` | **Adapt** | Add `priority`, `slaDueAt`, `checklist` JSON and `subjectVersion`. Rename `founderVisibleNotes` to `sellerVisibleNotes` |
| `AuditLog`, `OutboxEvent`, `IdempotencyRecord` | Reuse as is | Every money and state change writes all three in one transaction |
| `PaymentEvent` | **Adapt** | Becomes the webhook inbox for all providers: add `payloadEncrypted`, `attempts`, `lastError`, `subjectType/subjectId` |
| `Payment` | **Replace** | Re-pointed from `CampaignOrder` to `Preorder` (or `PlatformCharge`) |
| `PriceBook`, `PriceBookItem` | **Reuse for platform fees** | Holds versioned platform fee schedules (commission bps, listing fee) with effective dates. Batch terms snapshot the price-book version |
| `ConsentRecord` | Reuse | Buyer acceptance of batch terms is recorded separately (`Preorder.termsVersionId` + `AgreementAcceptance`). Marketing consent belongs to Agents 1 and 3 |
| `SuppressionRecord` | Reuse (Agent 3) | Messaging suppression |
| `Project` | Retire → `Product` | |
| `Campaign`, `CampaignVersion`, `CampaignAsset` | Retire → `Batch`, `BatchTermsVersion`, `ProductMedia` | |
| `ExperimentTemplate`, `AudienceDefinition`, `AudienceQuota`, `PanelProfile`, `Participation`, `Response`, `ResponseAnswer` | Retire | Delivery zones replace audience quotas. There are no surveys |
| `CampaignQuote(Item)`, `CampaignOrder`, `CampaignBudgetLedger` | Retire | Replaced by `PlatformCharge`, `Preorder` and the double-entry `LedgerJournal/LedgerEntry` |
| `Report`, `ReportVersion` | Retire | Ledger statements and manifests are generated on demand (`Asset` exports) |
| Respondent "incentives", "rewards", workspace "credits" (UI) | **Retire** | Paying buyers to pre-order manufactures fake demand (§8.2). Credits made sense for research purchases and have no role here |

---

## 2. Glossary and invariant vocabulary

| Term | Definition |
|---|---|
| **Seller organisation** | An `Organisation` that lists products. It has exactly one `SellerProfile` |
| **Product** | A seller's product family, e.g. "Baked Millet Chips" |
| **Variant (SKU)** | A sellable physical unit, e.g. "60 g pouch". It carries net quantity, weight, dimensions, HSN and GST rate |
| **Batch** | One production run (funding round) of one product. Batch #1 is the first production batch |
| **Tier** | A purchasable offer inside a batch: a variant × pack size × price, e.g. "10-pack carton ₹490". It consumes `unitsPerItem` base units |
| **Base unit** | The unit the manufacturer MOQ is counted in (one pouch) |
| **Assured Batch Capital (target)** | `targetCapitalMinor`, the GST-inclusive goods value of confirmed pre-orders needed for the batch to be funded. It excludes delivery fees. Public label "Batch goal" if D-6 is adopted (Plan 03 D1) |
| **Committed capital** | The sum of `itemsSubtotalMinor` over pre-orders in a counting state (`CONFIRMED`, `LOCKED`, `SHIPPED`, `DELIVERED`, `COMPLETED`) that are not risk-held |
| **Terms version** | An immutable, checksummed snapshot of everything a buyer agrees to (§5.3) |
| **Cutoff** | The instant a batch stops taking pre-orders. It is stored in UTC and displayed in IST |
| **Release** | Moving the seller's share from on-hold to settleable at the payment provider |
| **Manifest** | The locked list of shipments for a batch, grouped by zone |

---

## 3. Company (seller organisation) onboarding

### 3.1 Steps

| # | Step | Fields | Checks | Can skip to continue drafting? |
|---|---|---|---|---|
| 0 | Account | Agent 1: sign-up, **phone verified** (required for seller owners) | Agent 1 | No |
| 1 | Create company | `displayName` (brand), `slug`, `legalEntityType`, primary category, home state | Slug rules (§3.4). Category not `PROHIBITED` | — |
| 2 | Business identity (KYB) | Per entity type (§3.2): legal name, PAN, GST mode + GSTIN or enrolment ID, CIN/LLPIN, Udyam (optional), registered address, authorised signatory | PAN verify + name; GSTIN verify (status Active, legal name, state, registration type); CIN/LLPIN verify (status Active); Udyam (optional) | Yes (drafts allowed) |
| 3 | Operations | Pickup/warehouse address (pincode must be in the GSTIN state for registered sellers), return address, public support email + phone, **grievance contact** (name, email, phone) | Pincode valid (`PincodeDirectory`) | Yes |
| 4 | Category licences | Food: FSSAI licence/registration no. + certificate + validity. Cosmetics (Phase 3): manufacturing licence. Others per §4.4 | FSSAI number format + vendor/registry lookup where available; manual review of certificate (name, premises, kind of business, expiry) | Yes, but products in that category can't be submitted |
| 5 | Payout account | Account holder name, account no., IFSC | Penny-drop (or UPI reverse penny-drop) + name match vs legal name. Then create the PA linked account | Yes, but cannot publish |
| 6 | Agreements | Seller agreement vX, Rule 6 undertaking (accuracy of information), PA sub-merchant/linked-account terms | `AgreementAcceptance` (OWNER) | No |
| 7 | Submit for review | — | Checklist complete → `ModerationCase(SELLER_KYB)`, SLA 2 business days | — |

### 3.2 Indian business forms supported

| `legalEntityType` | PAN holder type (4th char) | Identity evidence | Extra documents | MVP? |
|---|---|---|---|---|
| `INDIVIDUAL` (maker without a registered business) | P | PAN (name + DOB), DigiLocker-sourced proof of address (consented) | None | **Yes, with limits:** if GST-unregistered, intra-state only (§3.3), target ≤ ₹1,50,000 |
| `SOLE_PROPRIETORSHIP` | P (proprietor's PAN) | Proprietor PAN, GSTIN (trade name) or Udyam or shop licence | One business proof | Yes |
| `PARTNERSHIP` | F | Firm PAN, GSTIN | Partnership deed, authorised partner's PAN | Yes |
| `LLP` | F | Firm PAN, LLPIN (MCA status Active), GSTIN | Designated partner's PAN, LLP agreement or authorisation letter | Yes |
| `PRIVATE_LIMITED` / `ONE_PERSON_COMPANY` | C | Company PAN, CIN (Active), GSTIN | Signatory (director) PAN; board resolution or authorisation letter if the signatory is not a director | Yes |
| `PUBLIC_LIMITED` | C | as above | as above | Later (rare for first-batch makers) |
| HUF, trust, society, co-operative | H / T / A / … | — | — | Not supported in MVP |

**Decision:** individual makers are allowed, because the target market includes first-time makers. **Rationale:** GST law now allows unregistered intra-state e-commerce supply of goods (§3.3), and the tier caps limit the risk. **Rejected:** "registered business only" (excludes the core segment) and "anyone, nationwide" (illegal without GST registration for inter-state supply).

### 3.3 GST registration: when it is mandatory (drives zones and invoicing)

| Seller situation | GST position | Platform behaviour |
|---|---|---|
| Ships to **any other state** | Inter-state supply of goods needs regular GST registration regardless of turnover (CGST s.24(i)/(ix)). The Oct-2023 relaxations exclude inter-state supply [S-T1, S-T2, S-T3] | `gstMode=REGULAR` required for multi-state zones |
| Intra-state only, turnover below the s.22(1) threshold, **not registered** | Exempt from registration if the seller declares PAN + business address on the GST portal and gets an **enrolment number** before supplying; one State only; no inter-state supply (Notification 34/2023-CT, from 1 Oct 2023) [S-T1]. The ECO must allow only enrolled suppliers, must not allow inter-state supply, **must not collect TCS** on them, and reports them in GSTR-8 (Notification 37/2023-CT) [S-T2] | `gstMode=UNREGISTERED_ENROLLED`, `gstEnrolmentId` required. Zones restricted to `gstStateCode` (I-11). No TCS. Bill of supply/receipt instead of tax invoice. Threshold value (₹20 lakh vs ₹40 lakh) **[CA]** |
| Composition taxpayer | Since 1 Oct 2023 composition dealers may supply **goods** through an ECO, intra-state only. The ECO must block inter-state supply and **does collect TCS** (Notification 36/2023-CT) [S-T3, S-T4] | `gstMode=COMPOSITION`: zones restricted to home state; TCS applies; seller issues a bill of supply. Composition dealers likely owe tax on advances (Notification 66/2017 excludes them) **[CA]** |
| Regular GST-registered | Normal | Full features |

HunchLabs itself must register as an ECO that collects TCS, irrespective of turnover (CGST s.24(x)) **[CA]**, and needs its own GSTIN for commission invoices.

### 3.4 Slug

`^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$`, unique and case-folded. Reserved words: `admin`, `api`, `b`, `brands`, `checkout`, `orders`, `workspace`, `auth`, `help`, `legal`, `hunchlabs`, … Trademark-sensitive deny-list maintained in admin. **Changeable until the first batch goes LIVE**, then locked (`slugLockedAt`), because it appears in shared links and on invoices. Admin can change it later with a 308 redirect from a `slug_history` row.

### 3.5 Verification checklist (what the reviewer sees; also the seller's progress UI)

1. PAN verified, name match ≥ 85 (or reviewer override with reason).
2. GSTIN Active + legal name match + state = pickup state, **or** enrolment ID for an unregistered intra-state seller.
3. CIN/LLPIN Active (companies/LLPs); signatory authority document.
4. Registered, pickup and return addresses complete; pickup pincode valid.
5. Support + grievance contacts present (email verified by OTP link; phone format valid).
6. Category licence(s) valid for ≥ 90 days beyond the planned dispatch date (else warn).
7. Payout account VERIFIED; PA linked account ACTIVATED.
8. Agreements accepted by an OWNER.
9. Sanctions/adverse screening of legal name + signatory against public lists (manual Google/MCA check in MVP; vendor later).

### 3.6 Capabilities before vs after verification

| Capability | Unverified (NOT_STARTED…IN_REVIEW) | VERIFIED (NEW tier) | ESTABLISHED / TRUSTED |
|---|---|---|---|
| Invite team, create products & drafts, upload media | ✓ | ✓ | ✓ |
| Submit product for review | ✓ (review can run in parallel) | ✓ | ✓ |
| Submit batch for review | ✓ (approval waits for KYB) | ✓ | ✓ |
| Preview buyer page (private link, `noindex`) | ✓ | ✓ | ✓ |
| Publish batch / accept money | ✗ | ✓ (1 live batch, goal cap ₹1,50,000 for every NEW seller: joint with Plan 03 D9) | ESTABLISHED: 3 live / ₹5,00,000. TRUSTED: admin-set ≤ ₹15,00,000 |
| Public brand page indexed | ✗ | ✓ | ✓ |
| Release timing (§6.4) | — | ≤ 30 % at fill against a verified supplier PO · 60 % at dispatch · 10 % after the delivery window | ESTABLISHED: ≤ 50/40/10; TRUSTED: admin-set ≤ 70 % (D-2, D-4) |

Caps are config (`SellerProfile.maxLiveBatches`, `maxBatchTargetMinor`). The values are recommendations for D-7.

### 3.7 KYC/KYB provider options and cost

| Provider | Checks relevant here | Public price | Notes |
|---|---|---|---|
| **Cashfree Secure ID** | PAN, GSTIN, CIN, bank account (penny-drop sync/async/bulk), reverse penny-drop, UPI, name match, DigiLocker | Not public (volume-based, prepaid wallet) [S-K1] | Aadhaar OTP discontinued; DigiLocker recommended [S-K1] |
| **Setu** | PAN (incl. Aadhaar-link status), PAN→GST, GST detail, CIN, Udyam, penny-drop, reverse penny-drop | PAN ≈ ₹1.5 per successful check up to 1,000/month **[UNVERIFIED snippet]** [S-K2] | Good docs/playground |
| **Surepass**, **Digio**, **HyperVerge**, **IDfy**, **Signzy**, **Decentro** | Similar catalogues | Not public / sales-led [S-K3] | — |
| **Razorpay Route linked account** | **Bank account penny test** on linked-account creation; activates or fails | Included in the Route/transfer fee [S-K4] | Does **not** do our KYB. PAN/GST are passed "depending on business requirements" |
| Public benchmark (Message Central) | PAN ₹1.49, GSTIN ₹0.90, CIN ₹2.99, Udyam ₹2.99, bank account ₹2.99, DigiLocker ₹2.49 | Public [S-K5] | Useful for budgeting |

**Decision:** one aggregator behind `KycProviderPort`. The default candidate is **Setu** (public pricing, covers PAN/GST/CIN/Udyam/penny-drop), with Cashfree Secure ID as fallback/second quote. Bank verification uses the PA's own linked-account penny test where it exists (no extra cost), plus our own penny-drop only if the PA's result lacks the beneficiary name. **Budget:** about ₹15–25 per seller onboarding (PAN + GSTIN + CIN + 1–2 penny drops + name match) at benchmark prices. **Rejected:** building on raw government portals (no SLA, scraping risk) and Aadhaar OTP e-KYC (needs AUA/KUA or SWIK approval; offline OVSE registration is entity-specific [S-K6]). Use DigiLocker for proprietor/individual address proof, never store Aadhaar numbers, and mask any Aadhaar image.


---

## 4. Categories, products, variants, media and listing moderation

### 4.1 Categories in scope for physical pre-orders

| Marketing category (site) | Physical, batch-produced? | Scope | Gating requirement (category config) | Why |
|---|---|---|---|---|
| **Food & snacks** | Yes | **Pilot + MVP: shelf-stable packaged food & beverage only** (ambient, declared shelf life ≥ 90 days) | Seller FSSAI licence/registration (displayed); label declarations; shelf-life-at-delivery rule (§4.4) | Beachhead (sample product). Agent 3 D2 agrees |
| **Fashion & apparel** | Yes | **Pilot: ≤ 2 slots (Plan 03 D2). MVP** | Legal Metrology Rule 26(f) particulars shown online (maker, consumer care, size with cm, MRP) [S-C5] | Low regulatory load, natural size variants |
| **Home & lifestyle** | Yes | **Public beta (from Mar 2027), not the pilot: non-electrical, not toys, not items under a BIS QCO** (config deny-list) | Dimensions where relevant (LM 6(1)(f)); BIS R-number if a QCO applies | Ceramics, textiles, décor are simple |
| Beauty & personal care | Yes | **Phase 3, no earlier than Q2 2027** (joint with Plan 03 D8); never with therapeutic claims | Cosmetics manufacturing licence from the State Licensing Authority (Form COS-8), label batch/licence/expiry [S-C7] | Licence verification workflow first. Therapeutic claims excluded |
| Hardware & smart kits (`apps` id on site) | Yes | **Excluded for all of 2027** (joint with Plan 03 D8); review for 2028 | BIS CRS registration for each covered component (adaptors, Li cells, power banks, LED drivers…) [S-C8]; Toys QCO if aimed at under-14s [S-C9] | Compliance burden is per component |
| Wholesale & B2B (`services` id on site) | Yes | **Excluded in 2027** | Buyer GSTIN, B2B tax invoices, ITC, e-invoicing | Different buyer, invoice and consumer-law posture |
| Apps / SaaS, consumer services (image names `cat_apps_saas`, `cat_consumer_services`) | **No** | **Out** | — | No production batch, no dispatch. Services bring different GST/s.9(5) issues |
| Always prohibited | — | Out | Category `PROHIBITED` + keyword deny-list | Alcohol, tobacco/pan masala, drugs/AYUSH medicines, nutraceuticals/health supplements, infant food, chilled/frozen/fresh perishables, toys for under-14 without BIS mark, weapons, imported goods (MVP: `countryOfOrigin = IN` only, which avoids importer duties and the 1 Jul 2027 country-of-origin filter for imports [S-C6]), used goods, digital goods, gift cards, investment-like offers |

Category tree (seed): `food` → `snacks`, `breakfast-cereals`, `spreads-condiments`, `beverages-shelf-stable`, `sweets-shelf-stable`; `apparel` → `tops`, `bottoms`, `outerwear`, `accessories`; `home` → `kitchen-dining-nonelectrical`, `textiles`, `decor`, `storage`. Each leaf has `complianceSchemaId` and `requiredLicenceTypes`.

### 4.2 Product, variant and pricing fields

| Level | Fields | Rules |
|---|---|---|
| Product | title (≤ 80), brand, short description (≤ 160), long description (markdown subset), category leaf, story (Agent 3 G4), HSN, GST rate, country of origin, manufacturer + packer name/address (for food, per FSS labelling rules instead [S-C5]), claims[] | HSN/GST are seller declarations. Claims like "high protein", "no preservatives" go to the moderator. Health/disease claims are rejected |
| Variant (SKU) | SKU code, name, attributes (size/colour/flavour), net quantity + unit, MRP (incl. all taxes, INR), unit sale price (auto: per 100 g/kg/ml/l or per unit, LM 6(11)), shipping weight + dimensions | `priceMinor` (in batch tiers) ≤ MRP |
| Tier (in batch terms, §5.1) | label, variant, `unitsPerItem`, price, max per buyer | Total price in a single figure with breakup (goods, delivery, tax) at checkout [S-C1] |
| Media | PRIMARY (1), GALLERY (≤ 8), LABEL_FRONT + LABEL_BACK (packaged goods; final print-ready artwork accepted pre-production), NUTRITION_PANEL (food), SIZE_CHART (apparel), VIDEO (≤ 60 s) | Every image needs alt text. Renders/prototypes carry an `isRender` badge ("3D render: final product may differ in finish only"), otherwise it would be a bait-and-switch risk |

### 4.3 Category compliance schemas (`Category.complianceSchemaId` → JSON Schema in `packages/contracts/src/catalog/compliance/*.ts`)

| Field | Food (packaged) | Apparel | Home (non-elec.) |
|---|---|---|---|
| FSSAI licence/registration no. of seller/brand owner (+ manufacturer's if co-packed) | **required**; must match a `ComplianceLicence` valid to ≥ dispatch + 90 d | — | — |
| Ingredients, allergens, veg/non-veg mark, nutrition per 100 g, storage instructions | required | — | — |
| Best-before / use-by period (e.g. "6 months from manufacture") and declared shelf life (days) | required; ≥ 90 days for MVP | — | — |
| Net quantity, MRP, unit sale price | required | net qty "1 N" (or pieces) + MRP | required |
| Size chart with cm/m measurements | — | required [S-C5] | — |
| Fibre composition, care instructions | — | required | textiles: required |
| Material, dimensions (where relevant), warnings | — | — | required |
| Manufacturer/packer/marketer name & address, consumer care email + phone | required | required | required |
| Country of origin | required (IN for MVP) | required | required |
| BIS R-number / licence (if QCO-covered) | — | — | conditional |
| Return policy code | `FOOD_DAMAGE_ONLY_48H` (fixed) | `APPAREL_DEFECT_7D` or more generous | `HOME_DAMAGE_48H` or more generous |

Schema versions are immutable. Products store `complianceSchemaVersion`. New mandatory fields → products get a "needs update" flag and new batches are blocked until fixed. Live batches keep their snapshot.

### 4.4 Mandatory disclosures and where they render

These follow the Consumer Protection (E-Commerce) Rules 2020 as amended in 2021 and by the **Amendment Rules 2026 (G.S.R. 789(E), 9 Sep 2026, in force 1 Jan 2027)** [S-C1, S-C2, S-C3], Legal Metrology (Packaged Commodities) Rules 2011 r. 6(10) [S-C5], and FSSAI Labelling & Display Regulations 2020 r. 4(2) [S-C4]. All listing-level items are copied into the immutable terms snapshot.

| Surface | Must show | Source |
|---|---|---|
| **Platform footer / legal page** | HunchLabs' legal name, HQ and branch addresses, website, customer-care and grievance-officer email/landline/mobile; grievance officer name and designation; nodal officer (company); ranking parameters "in descending order"; yearly **dark-pattern self-audit certificate**; National Consumer Helpline convergence (mandatory from 2027) | Rules 4(1), 4(2), 4(4), 4(7), 4(15), 5(3)(f) [S-C1–C3] |
| **Seller block on every batch page** | Business name (registered or not), geographic address, customer-care number, website/email, grievance officer (name, contact, designation), GSTIN or MSME number, FSSAI licence (food), ratings (later) | Rules 5(3)(a), 6(5)(e), 6(5)(j) [S-C1, S-C3]; FSSAI display directions [S-C4] |
| **Listing / batch page** | All LM 6(1) declarations **except** month/year of manufacture (name/address, generic name, net qty, best-before, MRP incl. taxes, dimensions where relevant); unit sale price; consumer-care details; country of origin; FSS label particulars except batch no., best-before date, expiry, MFG date; return/refund/exchange/warranty and **cost of return shipping**; delivery & shipment terms with the **stated delivery schedule** (estimated dispatch window + transit); modes of payment; "Sponsored" label on any paid placement; **prior price** if any price reduction is announced (2026 rule: lowest price in the prior 30 days **[UNVERIFIED detail]**) | LM r. 6(10) [S-C5]; FSS L&D 4(2) [S-C4]; Rules 5(3)(c), 6(5)(b)–(i), 4(12), 4(13) [S-C1–C3] |
| **Checkout** | Total in a single figure with breakup (goods, delivery, applicable tax); payment methods and their security; charge-back options; PA contact; explicit unticked consent to batch terms vX.Y; **no cancellation charges** | Rules 5(3)(d), 6(5)(b), 4(8), 4(9) [S-C1] |
| **Invoice / receipt** | Seller's name in the **same font size** as HunchLabs' name | Rule 4(14) (2026) [S-C3] |
| **Complaint flow** | Ticket number at once; acknowledgement ≤ 48 h **with a copy of the complaint as recorded**; redressal ≤ 1 month | Rules 4(5), 5(3)(b) [S-C1, S-C3] |
| **Late delivery** | Seller may not refuse refund when goods are delivered late versus the stated schedule (except force majeure) | Rule 6(3) [S-C1]. Our `dispatchDeadlineAt` path (§7.4) implements it |

**Pre-orders of goods not yet made.** The rules have no pre-order provision [S-C1]. Our approach:
- Require **final label artwork** (print-ready proof) carrying every mandatory declaration.
- Display declared periods ("best before 6 months from manufacture") rather than dates. MFG date and batch number are exempt from online display under LM 6(10) and FSS L&D 4(2) [S-C4, S-C5].
- Badge renders as renders.
- **[LAWYER]** must confirm that this satisfies LM 6(10) and the FSSAI principal-display-panel requirement before the goods exist [S-C4].

**Shelf life at delivery (food):** FSSAI directions require food delivered by e-commerce to have **30 % or 45 days** of shelf life remaining [S-C4]. Enforced through a declared shelf life ≥ 90 days and **manufacture → handover ≤ 30 days**. The seller attests to the manufacturing date at manifest lock, and older stock is blocked from release.

**HunchLabs' own FSSAI position.** FSSAI's operationalised e-commerce directions say e-commerce FBOs, including platforms that facilitate orders, "shall obtain central license" [S-C4]. Their legal force is unclear, so **[LAWYER]** must decide this before the first food batch goes live (founder action).

**Product liability.** A marketplace is likely a "product seller" under CPA 2019 s.2(37). It becomes liable under s.86 if, among other triggers, the manufacturer cannot be identified or served [S-C10]. KYB, the verified addresses and the manufacturer fields above are the mitigation.

### 4.5 Listing moderation workflow (`apps/admin`)

| Queue | Trigger | Reviewer checklist (stored in `ModerationCase.checklist`) | SLA | Outcomes |
|---|---|---|---|---|
| Seller KYB | `seller.kyb_submitted` | §3.5 | 2 business days | VERIFIED / CHANGES_REQUESTED / REJECTED |
| Product | `product.submitted`, or an edit to compliance fields/label media | Category allowed; compliance schema complete; label artwork shows every declaration and matches the fields (net qty, MRP, FSSAI no.); claims substantiated or removed; images real or badged; no prohibited terms; IP/rights declaration | 2 business days | APPROVED / CHANGES_REQUESTED / REJECTED |
| Batch terms | `batch.submitted` | MOQ evidence (co-packer quote) supports target ≥ MOQ × unit cost; timeline plausible (lead time vs dates; ≤ 90-day plan, ≤ 120-day ceiling); zones legal for GST mode; tiers ≤ MRP; seller tier caps; refund/return policy codes per category; release policy within tier; net-proceeds acknowledged | 2 business days | APPROVED / CHANGES_REQUESTED / REJECTED |
| Media | upload complete | CSAM/illegal content (hash match), nudity, text-in-image claims | 1 business day | APPROVED / REJECTED |
| Minor terms version | v1.x edit while LIVE | Diff view; only non-material fields | Auto-approve, plus a 24 h post-review sample | — |

Decisions use the existing `moderationDecisionSchema` (`APPROVE` / `REQUEST_CHANGES` / `REJECT`) plus a structured checklist. `sellerVisibleNotes` are shown to the seller and `internalNotesRestricted` stay internal. Every decision requires MFA and is audit-logged, as the admin console already assumes.

**Dark-pattern rules for buyer surfaces** (Guidelines 2023 [S-C11]; the yearly self-audit becomes mandatory from 1 Jan 2027 [S-C3]):
- Progress, buyer counts and "units left" come only from server counters (I-3).
- Countdowns show only the real `closeAt`.
- No pre-ticked boxes, no pre-added extras (basket sneaking).
- No fees revealed after the first price (drip pricing).
- The "Cancel pre-order" button is as visible as "Keep" (interface interference).
- No confirm-shaming copy.
- Progress becomes visible from 10 % or 10 buyers and cannot be hidden again (Plan 03 D11).


### 4.6 Media storage decision

| Option | Pros | Cons |
|---|---|---|
| **Cloudflare R2** (baseline ADR-006) | **$0 egress**; $0.0185/GB-month for subscriptions from 2027-01-01; S3 API; public custom-domain buckets behind Cloudflare CDN; Cloudflare Images transformations (5,000 free/month, then $0.50 per 1,000) [S-S1, S-S2]. `S3_*` env + `Asset.storageProvider='cloudflare_r2'` already exist | **No India jurisdiction** (EU/US/FedRAMP only; "apac" is a best-effort hint) [S-S3] |
| **Supabase Storage** | Same vendor and region as the DB (**ap-south-1 Mumbai**) [S-S4]; S3-compatible incl. presigned URLs [S-S5]; RLS on `storage.objects`; image transforms on Pro ($5 per 1,000 origin images after 100) [S-S6] | Egress beyond 250 GB cached/uncached costs $0.03–0.09/GB [S-S7]; per-request signed URLs defeat its CDN cache [S-S8] |
| Cloud Storage for Firebase | Same console as hosting; asia-south1 available | Blaze required for default buckets since 30 Oct 2024 [S-S9]; egress ≈ $0.12/GiB to Asia [S-S10]; App Hosting's `next/image` optimisation is **off by default** and needs the Image Processing extension + Cloud Functions [S-S11]; adds GCP IAM for no gain |

**Decision:** two buckets behind the existing S3-compatible `StoragePort`, chosen by `Asset.purpose`:
- **Public catalogue media** (`PRODUCT_MEDIA`, `LABEL`, batch update images) → **R2 public bucket on a custom domain** (e.g. `media.hunchlabs.in`). Derivatives (thumb 320, card 640, detail 1280, WebP/AVIF) are produced by Cloudflare Images/transformations. The Next.js apps use a custom `next/image` loader pointing at Cloudflare, which sidesteps App Hosting's disabled optimiser.
- **Private documents** (`KYB_DOC`, `POD`, `GRIEVANCE_EVIDENCE`, manifest exports, invoices) → **Supabase Storage private bucket in ap-south-1**: India residency for PAN/bank/KYB documents, same region as the DB. Access is only through API-minted short-lived signed URLs (≤ 5 min), and every access is audited.

**Rationale:** egress-free public media for share-heavy batch pages (Agent 3's growth loops), and in-country storage for the sensitive files. Both use the S3 API, so a single adapter with two configurations suffices. **Rejected:** Firebase Storage (cost and complexity, no benefit; the Firebase constraint covers hosting only) and a single R2 bucket for everything (KYB documents offshore). The Firebase constraint therefore **does not force a storage change**, and ADR-006 stands for public media.

Upload pipeline: `POST /uploads` → presigned PUT (max 10 MB images, 50 MB video, 15 MB PDF; mime allow-list; sha256 required) → `complete` → worker: magic-byte check, malware scan (ClamAV container in the worker) → `scanStatus=CLEAN` → derivatives → `ProductMedia.moderationStatus=PENDING` → moderator approves. Strip EXIF. Unapproved media are served only via signed URLs to the owning org and to admins.


---

## 5. Batches (funding rounds)

### 5.1 Batch parameters

| Field | Rule | Example (millet pouch) |
|---|---|---|
| `targetCapitalMinor` | GST-inclusive goods value needed. Excludes delivery fees. Must be ≥ MOQ × quoted unit production cost (reviewer check) and ≤ tier cap | ₹2,45,000 |
| `moqUnits` | Manufacturer MOQ in base units. Informational and reviewer-checked; **funding is decided on capital** | 500 pouches |
| `maxUnits` | Production capacity, the hard cap on base units sold (≥ MOQ, ≤ 3 × MOQ default) | 750 |
| Tiers | 1–5 per batch. Each = variant + `unitsPerItem` + `priceMinor` (≤ MRP) + `maxQtyPerBuyer` | Single pouch ₹49 (1 u); 10-pack ₹490 (10 u); 20-pack ₹940 (20 u); 50-pack ₹2,250 (50 u) |
| `maxUnitsPerBuyer` | Batch-wide cap per buyer (anti-concentration) | 100 |
| Delivery zones | ≥ 1 zone. Fee per pre-order (can be 0). GST mode restrictions apply (I-11) | KA ₹0; MH ₹40; rest-of-India ₹60 (registered seller) |
| `opensAt`, `cutoffAt` | Live window 7–30 days (Plan 03 D10). Cutoff fixed at 23:59:59 IST of a date | 1 Feb → 28 Feb 2027 |
| `estProductionStartAt` | ≤ 7 days after cutoff | 3 Mar |
| `estDispatchFrom` / `estDispatchBy` | `estDispatchBy` ≤ cutoff + **45 days** (joint with Plan 03 D10). Products whose stated lead time is longer wait for Phase 2 | 20–31 Mar |
| `dispatchDeadlineAt` | `estDispatchBy` + 7 days grace; after it the buyer is refunded | 7 Apr |
| Refund/return policy codes | Platform standard texts per category (§4.4), immutable in the terms | `FOOD_NO_RETURN_DAMAGE_ONLY_48H` |

**Money-holding time (joint with Plan 03 D10).** Two numbers, both enforced at submit and on every amendment:
- **Planned ≤ 90 days**, from first payment to `estDispatchBy`: 30-day window + 14-day extension + 45 days = 89. This is the number shown to buyers and used in copy.
- **Hard ceiling ≤ 120 days**, from first payment to the latest possible `dispatchDeadlineAt`: 89 + one delay of ≤ 21 days + 7 days grace = 117.

Reasons: (1) Razorpay cannot do normal refunds on payments older than 6 months [S-R14], so ≥ 60 days of margin remain for post-delivery refunds. (2) It stays far inside the 365-day "advance for goods" exclusion from deposits [S-P8]. (3) It bounds buyer-protection exposure. The earlier 150-day value is retired. **[LAWYER]** must confirm the BUDS Act 2019 treatment for non-company sellers (§6.1).

**Decision: funding criterion = capital, not units.** `FUNDED ⇔ committedCapitalMinor ≥ targetCapitalMinor` at close (after risk exclusions). **Rationale:** matches the product promise ("Assured Batch Capital"), and bundles at different per-unit prices make a units test misleading. **Rejected:** the dual test (units AND capital), which is confusing for buyers. MOQ protection is handled instead by the reviewer check that target ≥ MOQ × unit cost.

**Decision: overfunding is allowed up to `maxUnits`, then sold out.** **Rationale:** extra units lower the seller's per-unit cost and capacity is the real limit. **Rejected:** a hard stop at target (it turns away demand at the moment of momentum and invites gaming near the threshold) and unlimited sales (capacity risk). Sold-out batches link to the Batch #2 waitlist (Agent 3).

### 5.2 Submit-time validation (server)

Tier `priceMinor ≤ mrpMinor`. Target ≤ seller cap. Cutoff 7–30 days after `opensAt`. Dispatch window rules above. Zones valid for GST mode. Product APPROVED with all category-required fields. At least 1 `LABEL_*` media for packaged goods (§4.4). Target ≥ the minimum tier price × 10 (sanity). Net-proceeds preview computed and acknowledged by the seller (checkbox recorded in the terms snapshot).

### 5.3 Immutable, versioned terms ("Immutable batch terms v1.0")

- The `BatchTermsVersion.snapshot` holds the canonical JSON the buyer sees and accepts: seller legal name/address/GSTIN/support/grievance contacts, product disclosures (category fields, country of origin, net quantity, MRP), tiers, zones and fees, target, cutoff, all dates, refund/return/cancellation policy text, platform buyer-terms version, and the funding/refund rules in plain language.
- `checksumSha256` over RFC 8785 canonical JSON. The buyer's pre-order stores `termsVersionId` and the checksum, and the receipt shows "Batch terms v1.0 · checksum abcd…".
- **Minor version (v1.x)** for non-material edits while LIVE: typo fixes in description, extra gallery images, extra FAQ. Re-review is light (auto-approve if only those fields changed). Existing pre-orders stay on their version.
- **Material fields can't be edited while LIVE**: price, tiers, target, dates, zones, policies, seller identity. The only material changes allowed go through `BatchAmendment` (§5.6) and create a **major version (v2.0)**. Buyers on v1 must be given a choice when the change is adverse.
- Price changes mid-batch are not allowed. The seller cancels and relaunches instead, which keeps the "same price for everyone in a batch" promise.

### 5.4 Close and funding evaluation

1. `closeAt = min(cutoffAt, early-close time)`. At `closeAt` new checkouts stop (409 `BATCH_CLOSED`).
2. **30-minute payment grace**: payments started before `closeAt` may still capture. After the grace, PENDING_PAYMENT pre-orders expire.
3. The evaluator (worker, idempotent, `SELECT … FOR UPDATE` on the batch) recomputes I-3 from rows, applies risk exclusions, and transitions to FUNDED, FAILED, or `NEEDS_REVIEW` (stays CLOSING with an admin task due in 24 h when `CONCENTRATION` or `LATE_SURGE` are open).
4. FUNDED → pre-orders LOCKED, notifications, manifest available. FAILED → REFUNDING with a refund fan-out (§6.3).

**Early close** (seller, when threshold met): 24 h notice to all buyers ("Batch closes tomorrow 18:00 IST; you can cancel until then"), so buyers keep their cancellation right.

### 5.5 Buyer cancellation and seller cancellation

| Who / when | Allowed? | Money |
|---|---|---|
| Buyer, batch LIVE/PAUSED/CLOSING before `closeAt` | **Yes**, one click, no fee | Full refund (items + delivery fee) |
| Buyer, after FUNDED (production committed) | No, except via an adverse amendment (delay) or a dispatch-deadline miss | — |
| Seller, any time before dispatch | Yes (OWNER, step-up, reason required) | Full refund to every buyer. Any listing fee or deposit (if D-3 adopts one) is forfeited. A seller cancellation after FUNDED counts against seller tier/risk |
| Admin | Any non-terminal state (fraud, compliance, seller unreachable) | Full refund |

No cancellation charges are imposed on buyers. CP E-Com Rules prohibit buyer cancellation charges unless the entity bears similar charges when it cancels [S-C1] **[LAWYER]**.

### 5.6 Delays and amendments

| Amendment | Allowed when | Buyer impact |
|---|---|---|
| `CUTOFF_EXTENSION` | LIVE, once, ≤ 14 days, ≥ 48 h before the original cutoff, threshold not met | Notify all; buyers may cancel until the new cutoff. The dispatch dates shift by the same amount (within the 120-day ceiling) |
| `DISPATCH_DELAY` ≤ 21 days (first delay) | FUNDED/IN_PRODUCTION, reason + evidence required | Notify; each buyer may choose **REFUND** within 7 days; default **CONTINUE** |
| `DISPATCH_DELAY` > 21 days, or any second delay | Same | Each buyer must explicitly choose **CONTINUE** within 7 days; default **REFUND**. Admin review of the seller |
| Missed `dispatchDeadlineAt` with no amendment | — | Auto non-delivery path (§7.4) |

Defaults (CONTINUE vs REFUND, 21-day threshold) are founder/lawyer decision D-8.


---

## 6. Payments, escrow, refunds, payouts, fees and tax

### 6.1 Can HunchLabs hold buyer money itself? No.

| Rule (current instrument: **RBI (Regulation of Payment Aggregators) Directions, 2025**, Master Direction of 15 Sep 2025, updated 11 Nov 2026; it repealed the 2020/2021 PA circulars) [S-P1] | Consequence |
|---|---|
| Non-bank PAs need RBI authorisation, with **net worth ₹15 crore at application and ₹25 crore by the end of the third year** (para 6(a)) [S-P1] | HunchLabs cannot become a PA at this stage |
| "A PA business shall not carry out marketplace business" (para 10(b)). The definition of merchant includes "an entity or a marketplace that sells goods" (4(f)). The repealed 2021 clarification said marketplaces using a PA "shall be considered as merchants" and covered "payment … in advance while the goods are delivered in a deferred manner" [S-P1, S-P2] | HunchLabs operates as a **merchant/marketplace onboarded by an authorised PA**. It must not pool buyer money in its own current account for later onward payment to sellers |
| "A PA shall ensure that a marketplace onboarded by it does not accept payments for a seller not onboarded" (13(f)) [S-P1] | Every seller must be onboarded on HunchLabs **and** known to the PA (linked account / child merchant) before its batch takes money (I-6, publish guard) |
| Funds collected for merchants sit in a separate escrow account with a scheduled commercial bank. Permitted debits include payments to merchants, refunds to payers and PA commission. The day-end balance must cover amounts payable to merchants but unsettled (para 16, Table 1) [S-P1] | Money on hold at the PA sits in the PA's regulated escrow, not with HunchLabs. Correct wording: "held by our RBI-regulated payment partner", not "HunchLabs escrow" (D-6) |
| **Settlement to merchant: "As per the agreement between the PA and the merchant. Such an agreement should be fair, equitable and must transparently mention the settlement timelines."** The old fixed Ts+1 / Td+1 / Tr+1 rules (shipment/delivery/refund-period) no longer appear [S-P1, S-P3] | Holding until dispatch (and a holdback until the return window ends) is permissible **if the PA agreement and our seller agreement say so explicitly**. Put the release triggers in the seller agreement and the batch terms **[LAWYER]** |
| "All refunds shall be made to the original method of payment, unless specifically instructed by the payer…" (10(f)). Refunds are routed through escrow (18(h)) [S-P1] | Refund through the PA API. Manual VPA/bank payouts (§6.7) only on the buyer's explicit instruction, and recorded |

**Deposit-law guard-rails:** for company sellers, an advance for goods is not a "deposit" if appropriated against supply within **365 days** (Companies (Acceptance of Deposits) Rules 2014, r. 2(1)(c)(xii)(a)) [S-P8, secondary text]. Under the BUDS Act 2019, s. 2(4)(l), advances for goods "repayable in the event the goods … are not in fact sold" are excluded, **but if they become refundable they are deemed deposits 15 days after falling due** [S-P9, Bill text]. Hence two rules: **refunds are initiated within 24 h, and always within 15 days, of any refund trigger**, and the holding window is bounded (§5.1: ≤ 90 days planned, ≤ 120 days hard) **[LAWYER]**.


### 6.2 Options compared

| Option | How funds are held | Max hold | Partial / staged release | Refund on failure | Seller onboarding | Cost (public) | Verdict |
|---|---|---|---|---|---|---|---|
| **Razorpay Route, transfers `on_hold`** | Buyer pays HunchLabs' Razorpay account. The payment is transferred to the seller's **linked account with settlement on hold**, so funds stay in the PA's nodal/escrow until we PATCH `on_hold=false` [S-R2, S-R3] | "If no value is passed, the settlement is put on hold indefinitely"; no maximum documented [S-R2] | Yes: several transfers per payment (main + holdback), and partial reversals [S-R4] | `refund` with `reverse_all` pulls the on-hold transfer back first [S-R4] | Linked account by API (`/v2/accounts`) + bank penny test [S-R1, S-K4] | PG 2 % (UPI also carries the 2 % platform fee) + Route 0.25 % (promo 0.1 %) + 18 % GST [S-R5] | **Recommended**, subject to **eligibility**: HunchLabs needs "domestic turnover exceeding ₹40 Lakhs or export turnover exceeding ₹5 Lakhs" and Razorpay's written use-case approval (5–7 business days) [S-R1] |
| PayU split settlements (aggregator) | Child (seller) splits are not settled until `release_settlement` is called [S-R8] | Not documented | Per split | Only the parent refunds; capped at "the amount available after the split in its share" [S-R8] | Child merchant API with PAN, bank name match, KYC docs, agreement [S-R8] | Not public | **Fallback 1.** Hold limit, refund-after-split mechanics and eligibility must be confirmed with PayU in writing |
| Trustee escrow (Razorpay Escrow+, Cashfree OneEscrow, CastlerX) | A bank escrow account with a trustee. The PA settles collections into it; releases follow the escrow agreement [S-R6, S-R7, S-R9] | Per agreement | Per agreement (milestones) | Payout to buyer from escrow (not "to source") unless refunded through the PA first | Trustee/bank agreements | Not public; sales-led | **Fallback 2** (legally strongest, operationally heaviest). Revisit at scale or if counsel requires a true escrow |
| Cashfree Easy Split with settlement delay | Vendor settlement held | **45 days**, then "the held amount settles to the merchant… cannot currently be extended" [S-R10] | Early release by API | Pro-rata from vendor balance | Vendor docs + review | 1.95 % + 0.2 %/split [S-R11] | **Rejected**: 45 days < window (≤ 30 d) + extension (≤ 14 d) + production (≤ 45 d), and expiry settles to **HunchLabs**, the very thing we must avoid |
| UPI one-time mandate / pre-authorisation ("block") | Amount blocked in the **buyer's** bank account and debited once before mandate expiry; no money moves until debit [S-R12]. Cashfree: "For UPI, you can capture the transaction for up to one year or until the expiry date" [S-P5]. UPI Reserve Pay (single-block-multiple-debit): mandate "valid for up to 90 days", blockable amount ₹10,000 for most merchants [S-P6] | OTM: not stated by Razorpay; up to 1 year per Cashfree (**[UNVERIFIED]** against NPCI) | Single debit | Revoke or let the block expire, so no refund is needed | n/a | Not public | **Phase 2 A/B** for UPI buyers: removes failed-batch refunds and the gateway cost on failure. After the debit at FUNDED, funds still need Route-style hold until dispatch. NPCI limits must be confirmed with the PA |
| Card pre-authorisation (manual capture) | Auth hold on the card | Razorpay manual-capture timeout "maximum value (default) is 3 days", then auto-refund [S-P7]. Cashfree: 7 days [S-P5] | — | Auth lapses | — | — | **Rejected**: the window is far shorter than a funding round |
| HunchLabs' own bank or nodal account | — | — | — | — | — | — | **Prohibited** without PA authorisation (§6.1) |

### 6.2a Provider decision and fallback sequence

**Decision: Razorpay Route with on-hold transfers is the primary.** **Rationale:** it is the only documented product that offers all of the following [S-R1–S-R4]:
- indefinite per-transfer holds released by API;
- multiple transfers per payment, so a holdback is possible;
- reverse-on-refund;
- API-created linked accounts with a bank penny test.

It also covers UPI, cards and netbanking on one checkout. **Gate:** Route requires HunchLabs (the account holder) to show domestic turnover above ₹40 lakh (or export above ₹5 lakh) and to get Razorpay's approval of a written use-case declaration of payer-payee transparency [S-R1]. A newly formed HunchLabs entity may fail this, so it is **D-1**.

| Order | Path | Trigger to move on | Work to do now |
|---|---|---|---|
| 1 | Razorpay Route | Denied, or turnover gate not met | Submit the Route use-case letter (seller = supplier, named on checkout, receipt and invoice; HunchLabs = marketplace merchant). Ask Razorpay in writing: max hold duration, partial reversal of on-hold transfers for commission, two transfers per payment, refunds after 6 months |
| 2 | PayU split settlements (`release_settlement`) | PayU won't confirm in writing a hold of ≥ 120 days and refund-with-split mechanics | Request PayU marketplace/aggregator onboarding in parallel with step 1 (no cost to ask) |
| 3 | Trustee escrow (Razorpay Escrow+ / Cashfree OneEscrow / CastlerX) collecting via a normal PA | Setup time/cost unacceptable | Get quotes (setup fee, annual trustee fee, per-payout fee) and the refund mechanics. The escrow agreement must permit refunds to payers via the PA, to respect "original method of payment" (§6.1) |
| 4 | **Constrained pilot**: Cashfree Easy Split with hold ≤ 40 days | — | Quick-turn batches only (window ≤ 14 days, dispatch ≤ 21 days after cutoff), so Tranches A and B release inside the 45-day hold limit. Tranche C is not possible (the hold expires) [S-R10] |

`PaymentProviderPort` (§12.4) isolates the choice. The ledger, state machines and UI do not change between paths 1–3. Path 4 changes the release trigger only.

### 6.3 Recommended flow (Razorpay Route): "nothing in HunchLabs' bank account before success"

| Step | Razorpay mechanics | HunchLabs ledger journal (§9.2) |
|---|---|---|
| **Seller activation** | `POST /v2/accounts` (+ stakeholder, product config with bank details). Penny test → `activated`. Transfers are not allowed while `verification_pending` [S-R1] | — |
| **Checkout** | Create an Order for `totalMinor` with **order-level transfers** per the batch `releasePolicy`: T-advance = Tranche A (`advanceBps`, omitted if 0), T-main = Tranche B, T-holdback = Tranche C (`holdbackBps`), split with `allocate`. All go to the seller's linked account with `on_hold: true` and no `on_hold_until`. `notes.preorderId`. Checkout opens UPI-first, then cards and netbanking | — |
| **FUNDED** (only if `advanceBps > 0`) | After PO verification and maker-checker approval (§6.4), PATCH T-advance (Tranche A) `on_hold:false` for the largest pre-order shares that fit min(requested, the held shares' total, PO amount) (rule 1). No deductions, except TDS if the CA says the first credit triggers it | `PAYOUT_RELEASED` (Tranche A): Dr BUYER_LIABILITY / Cr SELLER_PAYABLE, then Dr SELLER_PAYABLE / Cr PROVIDER_CLEARING |
| **Capture** (webhook `payment.captured`, auto-capture on) | Transfers are created on capture | `PAYMENT_CAPTURED`: Dr PROVIDER_CLEARING / Cr BUYER_LIABILITY (total). Counters updated |
| **Fees** | PG + Route fees debit **HunchLabs' own Razorpay balance** (we retain 0 at capture) | `GATEWAY_FEE` (from daily settlement recon): Dr GATEWAY_FEE_EXPENSE (+ GST input) / Cr PLATFORM_CASH |
| **Buyer cancels / batch fails / cancelled** | `POST /payments/:id/refund` with `reverse_all: 1`, which reverses both on-hold transfers into our balance and refunds the buyer from it [S-R4]. Refund speed `normal` by default | `REFUND_PROCESSED`: Dr BUYER_LIABILITY / Cr PROVIDER_CLEARING |
| **Dispatch (first handover)** | Per pre-order: **partial reversal** of T-main for `commission + GST on commission + TCS + TDS`, moving it to our balance as platform revenue and statutory collections. Then `PATCH /transfers/:id {on_hold:false}` on T-main. Settles to the seller's bank around the next working day [S-R3] | `REVENUE_RECOGNISED`: Dr BUYER_LIABILITY / Cr SELLER_PAYABLE, PLATFORM_FEE_REVENUE, GST_OUTPUT_ON_FEE, TCS_PAYABLE, TDS_PAYABLE. Then `PAYOUT_RELEASED`: Dr SELLER_PAYABLE / Cr PROVIDER_CLEARING |
| **Holdback release** | After DELIVERED + `returnWindowDays` with no open grievance: PATCH T-holdback `on_hold:false`. Upheld damage claims are refunded by reversing T-holdback first | `PAYOUT_RELEASED` (holdback) or `REFUND_PROCESSED` |
| **Chargeback** | `payment.dispute.*` webhooks. Amount debited from **our** balance when lost [S-R13] | `CHARGEBACK`: Dr CHARGEBACK_LOSS (or Dr SELLER_PAYABLE recovery) / Cr PLATFORM_CASH |

Why 100 % on hold rather than retaining commission at capture: if a batch fails, no part of the buyer's money has ever reached HunchLabs' bank account. Revenue is taken only when the supply happens, matching D-3 "success fee". **[VERIFY WITH RAZORPAY]**: (a) partial reversal of an on-hold transfer for fee collection is an accepted pattern, and (b) two order-level transfers to the same linked account per payment are allowed. If (a) is refused, fall back to retaining `commission+GST` at capture (the standard Route split) and refunding it from our balance on failure.

**Timing constraint:** Razorpay states "Normal refunds are not possible for a payment which is more than 6 months old" [S-R14]. Therefore **first payment → `dispatchDeadlineAt` ≤ 120 days** (§5.1), which leaves ≥ 60 days for post-delivery refunds through the normal path. Anything older → manual payout to the buyer's VPA/bank (`MANUAL_REQUIRED`).

### 6.4 Settlement release policy to the seller (joint with Plan 03 D4; round 2)

**Joint recommendation.** First batches get a real but bounded "cash before cost" tranche. It is released only against a verified supplier order and never as free cash.

| Tier (§3.6) | Goal cap | Tranche A: at FUNDED | Tranche B: at dispatch (first handover) | Tranche C: after delivery + return window | Max buyer money at risk before goods exist |
|---|---|---|---|---|---|
| **NEW** (every Founding Maker; every first batch) | ₹1,50,000 | **Up to 30 %**, and never more than the verified supplier PO/proforma (co-packer, packaging or raw material) | 60 % (fee, GST on fee, TCS, TDS deducted here) | 10 % | 30 % of each pre-order |
| **ESTABLISHED** (≥ 1 batch delivered on time, grievance rate < 3 %) | ₹5,00,000 | Up to 50 %, against PO | 40 % | 10 % | 50 % |
| **TRUSTED** (admin, ≥ 3 settled batches) | admin-set, ≤ ₹15,00,000 | Admin-set, ≤ 70 % | Rest minus 10 % | 10 % | ≤ 70 % |

**Rules that make Tranche A safe:**
1. **Evidence first.** The seller uploads the supplier PO or proforma (supplier GSTIN, amount, delivery date) in the FUNDED state. Ops verifies it, including a call to the supplier, and Finance approves (maker-checker, D-4). Tranche A is paid in whole pre-order shares: each share is that pre-order's held T-advance, `advanceBps` of what the buyer paid (delivery included), so a full request can release every share. The release is the largest shares that fit min(requested, the shares' total, PO amount). Route releases whole transfers, so it can be below the request; the seller form previews the exact amount (`GET /batches/:id/advance-availability`) before submitting.
2. **Spend proof.** Within 5 business days of release, the seller uploads the supplier's payment receipt. If it is missing, `Batch.riskHold` is set, Tranche B is frozen and Support contacts the seller.
3. **Paid straight to the supplier where the payment path allows it** (table below). Under Route, the PA may settle only to the seller's own linked account, so the advance goes to the seller and rule 2 applies.
4. **Pre-order size limit on advance-taking batches: ≤ ₹10,000 per pre-order.** Then 30 % is at most ₹3,000, below the ₹5,000 Buyer Protection cap (D-5), so "full refund" stays literally true.
5. **No deductions from Tranche A.** All fees and withholdings come from Tranche B. Exception: TDS may fall due at the first credit or payment **[CA]**. If so, 0.1 % of gross is deducted from Tranche A.

**Mechanics per payment path:**

| Path | Tranche A at FUNDED | B at dispatch | C after delivery | Pay supplier directly | Verdict |
|---|---|---|---|---|---|
| Razorpay Route, on-hold transfers (§6.3) | ✓ Three on-hold transfers per payment (A, B, C), each released by `PATCH on_hold:false`. If the PO is below 30 %, release A for the oldest pre-orders until the sum reaches the PO amount | ✓ | ✓ | ✗ Settles only to the seller's linked account [S-P1 13(f), S-R1] | **Primary.** **[VERIFY WITH RAZORPAY]** that several transfers to the same linked account per payment are allowed |
| PayU split + `release_settlement` | **[UNVERIFIED]** Partial release of one split is undocumented [S-R8]. Assume no: Tranche A only if PayU confirms it in writing | ✓ (hold the whole split) | Only if partial release exists; otherwise 100 % at dispatch | ✗ | Fallback 1. Without partial release: NEW sellers get 0 % at fill |
| Trustee escrow (Escrow+, OneEscrow, CastlerX) | ✓ Trustee pays out on a disbursement instruction that matches the escrow agreement | ✓ | ✓ | **✓** Any beneficiary the escrow agreement allows **[VERIFY]** | Best buyer protection and the only path that pays the co-packer directly. Slowest to set up (§13.3) |
| Cashfree Easy Split (hold ≤ 45 days, then auto-settles) | ✓ | Only if dispatch happens ≤ 40 days after each payment | ✗ (the hold expires) | ✗ | Pilot only, for quick-turn batches (window ≤ 14 days, dispatch ≤ 21 days after cutoff) |
| D3(c) reserve-then-pay, seller-collected (§13.3) | n/a: the seller receives 100 % when the buyer pays after the goal is met | — | — | The seller pays the supplier itself | No HunchLabs control after payment. Buyers' money is at risk from payment to delivery (≤ ~50 days) |

**Buyer exposure and what the reserve covers (worked on Plan 03's example: 200 packs × ₹450 = ₹90,000):**

| Moment | Held by the PA/trustee | Released to the seller | Buyer exposure if the seller vanishes | Covered by |
|---|---|---|---|---|
| LIVE → FUNDED | 100 % | 0 | 0 | Held funds (refund by reversal) |
| FUNDED, Tranche A released (30 %) | 70 % (₹63,000) | 30 % (₹27,000) | ₹135 per ₹450 pre-order; ₹27,000 per batch | 70 % from reversal of B+C. 30 % from the **Buyer Protection reserve (D-5)**, then recovered from the seller |
| After dispatch | 10 % (₹9,000) | 90 % | Non-delivery or damage beyond 10 % | Holdback first, then courier proof, chargeback rules and reserve (D-5) |

Worst case at the NEW cap: ₹1,50,000 × 30 % = **₹45,000 per batch**. Reserve sizing (D-5): a **₹1,00,000 founder-funded seed** covers about two total defaults at the cap. Then accrue **0.5 % of filled GMV** on batches that take Tranche A. The basis is an estimated 3 % of funded NEW batches defaulting after the advance with 50 % recovery, which gives 0.45 %. This is an estimate: re-base it at week 13 on real data. The reserve is a HunchLabs ledger account (`BUYER_PROTECTION_RESERVE`) funded from platform revenue, never from buyer money. **[LAWYER]**: the "Buyer Protection" promise must be worded as a HunchLabs refund commitment with a cap, not as insurance.

**Copy contract (Plan 03 renders from this; §14.3-8).** `releasePolicy` = `{advanceBps, advanceRequiresPo: true, dispatchBps, holdbackBps, buyerProtectionCapMinor}` is in the immutable terms. Templates:
- Seller: "When your goal is met you can draw up to {advancePct} % ({advanceAmount}) to pay your supplier against a verified order. {dispatchPct} % comes when you ship, and the last {holdbackPct} % after delivery."
- Buyer, if `advanceBps > 0`: "When the goal is met, the maker can draw up to {advancePct} % to pay their supplier against a verified order. The rest is released only when your order ships ({dispatchPct} %) and after delivery ({holdbackPct} %). If the maker doesn't ship, you get a full refund: the held amount plus HunchLabs Buyer Protection for the rest (up to ₹5,000 per pre-order)."
- Buyer, if `advanceBps = 0`: "The maker is paid only when your order ships."

So Plan 03's "Cash before cost" (its §3.2) becomes true but bounded for first batches: "Up to 30 % of your goal, as soon as it's met, to pay your supplier."

### 6.5 Fees, GST, TCS, TDS and invoicing

| Item | Rule (current, see sources) | Implementation |
|---|---|---|
| **GST on goods** | Seller's liability at the seller's HSN rate. For goods, non-composition registered persons pay GST at time of supply, not on advances (Notification 66/2017-CT) [S-T5]. Time of supply/invoice for goods = before or at removal (CGST s.31(1)(a)) | Prices are GST-inclusive. `PreorderItem.gstRateBps` snapshot. Tax invoice generated at handover |
| **Receipt voucher on advance** | CGST s.31(3)(d) requires a receipt voucher on receipt of an advance. A refund voucher may be issued if no supply follows (s.31(3)(e)) [S-T6] | Auto-generate `SellerInvoice(kind=RECEIPT_VOUCHER)` in the seller's name at capture (registered sellers), and `REFUND_VOUCHER` on refund. **[CA]** confirm format and whether the platform may issue them on the seller's behalf |
| **Who invoices the buyer** | The seller (supplier) under its own GSTIN. Unregistered-enrolled sellers cannot issue a tax invoice | Platform renders the invoice **on behalf of** the seller with a seller-specific series (`HL/<orgShort>/26-27/000001`). Bill of supply for composition/unregistered **[CA]** |
| **Platform commission** | HunchLabs supplies a service to the seller: 18 % GST, forward charge. s.9(5) applies only to notified services and never to goods [S-T7] | `PlatformInvoice` per batch at release (commission + GST), place of supply = seller's registered state (CGST+SGST if same as HunchLabs' state, else IGST). SAC to confirm **[CA]** (commonly 998599) |
| **TCS (CGST s.52)** | ECO collects on the **net value of taxable supplies** made through it where it collects the consideration. Current rate **0.25 % CGST + 0.25 % SGST (0.5 % IGST)** since 10 Jul 2024 (Notification 15/2024-CT) [S-T8]. Deposit and GSTR-8 by the 10th of the following month [S-T9]. **Not collected** on unregistered-enrolled sellers (Notification 37/2023) but **collected** on composition sellers (Notification 36/2023) [S-T2, S-T3] | Base = taxable value (ex-GST) of supplies **in the month of supply (handover)**, net of returns. Deducted at release via the partial reversal. Monthly `TaxWithholding` + GSTR-8 export. Month of liability for pre-orders **[CA]** |
| **TDS on e-commerce (income tax)** | The Income-tax Act 2025 replaced the 1961 Act from **1 Apr 2026** [S-T10]. The former s.194-O sits in **s.393(1) Table** (reported as Sl. 8(v)) at **0.1 %** of the gross amount of sales, deducted at credit or payment, whichever is earlier. Exemption for resident individual/HUF sellers with gross sales ≤ ₹5 lakh who furnish PAN/Aadhaar. Higher rate (5 %) without PAN/Aadhaar [S-T11, secondary] | Base = gross sales value (ex-GST if GST shown separately, per earlier CBDT guidance **[CA]**). **Open:** whether the on-hold transfer to the linked account at capture counts as "credit" (would trigger TDS at capture). Ledger design credits the seller only at dispatch **[CA]**. Quarterly return/certificate exports |
| **E-invoicing / e-way bill** | Seller obligations (e-invoice above ₹5 cr AATO; e-way bill for consignments > ₹50,000) **[UNVERIFIED text]** [S-T12] | Show a checklist to sellers at manifest lock. A whole-batch dispatch often crosses ₹50,000 |
| **HunchLabs' own registration** | ECO must register (s.24(x)) and file GSTR-8 | Ops task before M7 **[CA]** |

Note: the CGST (Amendment) Bill 2026 was reported introduced on 21 Dec 2026 and narrows the s.9(5) platform scope. It does not affect goods, but **[CA]** should re-check when it is enacted [S-T13, **UNVERIFIED by me**].

### 6.6 Worked example per batch (illustrative; ESTABLISHED seller, because ₹2,45,000 is above the NEW cap; 6 % all-in success fee per D-3 / Plan 03 D5)

500 × 10-pack at ₹490 = **₹2,45,000** GST-inclusive. Assume 5 % GST on the snack **[CA: HSN]**. Registered seller, delivery fee ₹0, all orders paid by UPI at standard rates.

| Line | Amount |
|---|---|
| Gross collected (on hold as Tranches A/B/C = 50/40/10) | ₹2,45,000.00 |
| Taxable value (₹2,45,000 × 100/105) | ₹2,33,333.33 |
| Success fee 6 % of gross | ₹14,700.00 |
| GST 18 % on fee | ₹2,646.00 |
| TCS 0.5 % of taxable value | ₹1,166.67 |
| TDS 0.1 % of taxable value (if GST excluded) | ₹233.33 |
| **Net to seller**: ₹1,22,500 at fill (A), ₹79,254 at dispatch (B, after all deductions), ₹24,500 after the delivery window (C) | **₹2,26,254.00** |
| Seller's own GST payable on goods (seller files, net of ITC) | ₹11,666.67 |
| HunchLabs' gateway + Route cost: 2.25 % ex-GST (the 18 % GST on it is input credit) | ₹5,512.50 |
| HunchLabs' margin on this batch before failed-batch leakage, ops and reserve (§6.6a) | ₹9,187.50 (3.75 %) |
| Founding Maker (0 % fee, Plan 03): HunchLabs' cost for this batch | ₹5,512.50 |
| **If the batch fails at 60 %**: refunds ₹1,47,000 (300 pre-orders). HunchLabs' unrecovered cost per §6.6a-F: gateway ₹3,307.50 + messaging ₹252 | **₹3,559.50 ex-GST (2.42 % of collected)**. Cash including GST: ₹4,200.21 (2.86 %) until the GST is used as input credit |

### 6.6a Joint unit economics per ₹1,00,000 of filled GMV (round 2; Plan 03 §6.3 cites this table)

**Assumptions** (all estimates unless marked):
- Fee and orders: 6 % fee. Average pre-order ₹500, so 200 paid pre-orders per ₹1 lakh. 80 % UPI / 20 % cards and netbanking (Plan 03). Average batch goal ₹80,000 (Plan 03 90-day targets).
- Failed batches: each collects 40 % of its goal before failing (Plan 03). Failed volume per ₹1 lakh filled = 0.4 × (1 − f)/f × ₹1 lakh, where f is the fill rate.
- Gateway rates: standard = Razorpay 2 % on every method including UPI, plus Route 0.25 % [S-R5]. HunchLabs is GST-registered as an ECO, so the 18 % GST on gateway fees is input credit, not cost. Gateway fees on refunded payments are assumed not returned **[VERIFY]**.
- Per-seller and messaging costs: KYC ₹25 per seller onboarded (§3.7 estimate). OTP SMS ₹0.20 (Plan 01 §3.1: ₹0.13–0.25), 3 sends per paid pre-order. Utility WhatsApp/email ≈ ₹0.12 per message **[UNVERIFIED]**: 4 per filled pre-order, 2 per refunded pre-order.
- Ops ₹750 per ₹1 lakh filled (Plan 03). Buyer Protection accrual 0.5 % of GMV on Tranche A batches (§6.4).

| Line (₹, ex-GST) | Standard rates, f = 50 % | Standard rates, f = 70 % | Upside: UPI ≤ ₹2,000 at zero charge **[UNVERIFIED]**, f = 50 % | Upside, f = 70 % |
|---|---:|---:|---:|---:|
| Success fee (6 %) | +6,000 | +6,000 | +6,000 | +6,000 |
| Gateway + Route on filled GMV | −2,250 (2.25 %) | −2,250 | −650 (0.65 %: Route 0.25 % assumed still charged on UPI **[UNVERIFIED]**) | −650 |
| Failed-batch leakage (₹40,000 / ₹17,143 refunded) | −900 | −386 | −260 | −111 |
| Refund processing (normal refunds; instant would add ≈ ₹8–15 each, D-11) | 0 | 0 | 0 | 0 |
| KYC/KYB (2.5 / 1.8 sellers per ₹1 lakh filled) | −63 | −45 | −63 | −45 |
| OTP SMS (280 / 234 paid pre-orders × 3 × ₹0.20) | −168 | −140 | −168 | −140 |
| Utility messages | −115 | −104 | −115 | −104 |
| Ops / support (Plan 03 estimate) | −750 | −750 | −750 | −750 |
| Buyer Protection reserve accrual (0.5 %) | −500 | −500 | −500 | −500 |
| **Contribution** | **+1,254 (1.25 %)** | **+1,825 (1.8 %)** | **+3,494 (3.5 %)** | **+3,700 (3.7 %)** |
| Same, for batches without Tranche A (no accrual) | +1,754 (1.75 %) | +2,325 (2.3 %) | +3,994 | +4,200 |
| GST on fee (18 % × ₹6,000 = ₹1,080) | Collected from the seller in Tranche B and remitted net of gateway ITC. P&L-neutral for HunchLabs. A real cost for unregistered sellers (no ITC): their effective fee is 7.08 % | | | |
| TCS 0.5 % (₹476) + TDS 0.1 % (₹95) on taxable value ₹95,238 | Withheld from Tranche B and deposited monthly: TCS by the 10th [S-T9]; TDS timing under ITA 2025 **[CA]**. Zero P&L. HunchLabs carries a ≤ 40-day float as a liability. The seller gets a tax credit. Seller net payout per ₹1 lakh at 6 %: **₹92,349** (₹99,429 for a Founding Maker at 0 %) | | | |

**§6.6a-F: Failed-batch cost, derived from first principles (round 3).** Per ₹100 collected and then refunded in full. Standard rates; average pre-order ₹500.

| Component | Ex-GST (P&L) | GST 18 % | Cash incl. GST | Basis |
|---|---:|---:|---:|---|
| PG fee (2 %) not returned on refund | ₹2.000 | ₹0.360 | ₹2.360 | [S-R5]; non-return **[VERIFY]** |
| Route fee (0.25 %) not returned | ₹0.250 | ₹0.045 | ₹0.295 | [S-R5] **[VERIFY]** |
| Normal refund fee | ₹0 | ₹0 | ₹0 | Normal refunds assumed free **[VERIFY]**. Instant refunds would add ₹7.99–14.99 + GST each, i.e. ₹1.6–3.0 per ₹100 at ₹500 per pre-order (D-11) |
| Transfer reversal (`reverse_all`) | ₹0 | ₹0 | ₹0 | No fee documented **[UNVERIFIED]** |
| Messaging: 3 OTP SMS × ₹0.20 + 2 utility × ₹0.12 = ₹0.84 per pre-order | ₹0.168 | ₹0.030 | ₹0.198 | Plan 01 §3.1; utility rate **[UNVERIFIED]** |
| **Total** | **₹2.418 (2.42 %)** | ₹0.435 | **₹2.853 (2.85 %)** | |

**Which figure was wrong:** round 1's "≈ 1.6 % of the amount collected" was wrong. It divided ₹3,903 by the ₹2,45,000 **goal**, not by the ₹1,47,000 actually collected. Agent 3's 2.655 % (gateway only, GST counted as cost) is right as a cash figure. The P&L cost is 2.25 % for the gateway, or 2.42 % with messaging, because HunchLabs is GST-registered and the GST is input credit. While no output GST exists to offset it (Founding Makers at 0 %), the credit carries forward: a cash cost, not a lost cost.

**The contribution table above does not change.** It already charges failed volume at 2.25 % ("failed-batch leakage") and counts failed pre-orders' messaging in the SMS (280 / 234 pre-orders) and utility lines: ₹67 at f = 50 % and ₹29 at f = 70 %. That is 2.42 % in total. On a cash basis before input credit is used, contribution is ≈ +₹625 (f = 50 %) and ≈ +₹1,299 (f = 70 %).

**Break-even fill rate** (standard rates, with the reserve accrual): contribution = ₹2,284 − ₹31/f − ₹968 × (1 − f)/f, which reaches zero at **f ≈ 31 %, i.e. ≈ 69 % of batches failing**. Without the reserve accrual: f ≈ 27 %.

**Reconciliation with Plan 03 §6.3 (≈ ₹1,530, 1.5 %):**

| Step | ₹ |
|---|---:|
| Plan 03's figure | 1,530 |
| Add back GST on gateway fees, which is input credit (Plan 03 counted 2.655 % as cost): ₹405 on filled + ₹162 on failed | +567 |
| Subtract costs Plan 03 left out: KYC ₹63, SMS ₹168, utility messages ₹115 | −346 |
| Subtract the Buyer Protection accrual Plan 03 left out | −500 |
| **Result: this table at standard rates, f = 50 %** | **≈ 1,251 ≈ 1,254** |

Plan 03's failed-batch assumption (failed batches collect 40 % of filled volume) is exactly f = 50 % here.

**Implications:**
1. At standard rates, 6 % covers variable cost only thinly. Break-even fee ≈ 4.75 % at f = 50 %.
2. Fixed platform cost (Plan 01 §10.8: ≈ ₹15–19k/month) needs ≈ ₹12–15 lakh of filled GMV per month at standard rates, or ≈ ₹5 lakh in the UPI upside case. Plan 03's 90-day target (₹8–12 lakh in total) is a validation phase, not break-even.
3. The two biggest levers are negotiated gateway rates and the UPI ≤ ₹2,000 position, both to confirm with the PA (D-1). Fill rate matters less, worth about ₹500 between f = 50 % and f = 70 %.
4. Founding Makers at 0 % cost about ₹2,250 + leakage per ₹1 lakh. Budget it as marketing.

### 6.7 Refunds, failures and chargebacks: operating rules

- **Buyer-facing refund promise (joint with Plan 03 §3.3/D10; replaces "full refund within 7 days").** The exact sentence: **"If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days."** This is true under the flow: the refund is created ≤ 24 h after close (`refunds` queue), it is the whole amount including delivery (§5.5), and normal refunds settle in 5–7 working days [S-R14, S-P4]. "Within 7 days" is not guaranteed, because 7 working days can be 9–11 calendar days. Do not use it unless D-11 switches failed-batch refunds to instant (₹7.99–14.99 each [S-R5]). Instant refunds are not available for every method **[VERIFY]**. Internal hard SLA: every refund is **initiated ≤ 24 h and credited or escalated to `MANUAL_REQUIRED` ≤ 15 days** after its trigger (BUDS deemed-deposit rule, §6.1). There is no RBI-mandated TAT for merchant-initiated refunds; the 2019 TAT circular covers failed transactions only [S-P4].
- **Fan-out:** the `refunds` queue processes a failed batch at ≤ 20 req/s, with per-pre-order idempotency key `refund:<preorderId>:<reason>`.
- **Failed refunds** (`refund.failed`): retry ×3 over 24 h. Then `MANUAL_REQUIRED`: the buyer is asked for a VPA or bank account in-app (verified by penny-drop), and Finance pays out from the platform balance where the reversed amount sits. Every manual refund needs a second approver.
- **Late capture** (payment captured after reservation expiry or after close): auto-refund, reason `LATE_PAYMENT_CAPTURE`.
- **Chargebacks:** card buyers can raise chargebacks for up to 120 days from the transaction [S-P10]. A pre-order paid by card 60 days before cutoff is therefore still chargeback-exposed around dispatch. Razorpay response deadlines are short: chargeback T+3 business days, pre-arbitration T+2, arbitration T+1 [S-P10]. Respond by the `respond_by` date on the dispute [S-R13]. Evidence pack per §8.4, generated automatically. A chargeback on a pre-order of a still-LIVE batch → offer cancellation instead. The platform balance is debited when a dispute is lost [S-R13], so recovery from the seller is contractual or via holdback.
- **Reconciliation:** daily import of Razorpay settlements, transfers, reversals and refunds. I-2 must be zero. Diffs > ₹0 open a Finance task, and diffs > ₹10,000 or on more than 10 pre-orders put `Batch.riskHold` on.

### 6.8 Payments implementation notes

- `PaymentProviderPort` hides Razorpay so PayU/escrow fallbacks can be swapped in. Contract tests run against provider sandboxes.
- Webhook security: HMAC-SHA256 on `rawBody` with the webhook secret. Reject if older than 5 min (timestamp header where available). The event id is unique.
- Never trust the client callback. Always fetch the payment from the API before transitioning.
- Store the provider's instrument identifiers only as hashes (`instrumentFingerprint`), for dedupe. HunchLabs stores **no card data**, so it stays out of PCI scope (hosted checkout).


---

## 7. Dispatch and fulfilment

### 7.1 Whole-order dispatch flow

| Step | Trigger | System behaviour |
|---|---|---|
| 1. Lock | Batch → FUNDED | Every CONFIRMED pre-order → LOCKED. Buyer name, phone and address are **unmasked to the seller** (until now the seller saw city/state/pincode only, matching the promise on `legal/page.tsx`). Outbox `batch.funded` |
| 2. Production | Seller presses "Production started" (≤ 7 days after FUNDED, else a nudge and then an admin flag) | IN_PRODUCTION. Seller posts `BatchUpdate`s. The buyer page shows the timeline |
| 3. Manifest draft | Seller opens the Dispatch tab | `DispatchManifest(DRAFT)` with **packing breakdown per zone**: orders, items per tier, base units, total declared weight, plus a per-order packing slip (pre-order no., tier × qty, address, phone) |
| 4. Manifest lock | Seller locks (🔑) | The order set is frozen. Pre-orders refunded after lock are struck through, not removed. CSV/PDF export (step-up, logged) |
| 5. Handover | Seller records carrier + AWB per order (bulk CSV or form). Phase 2: Shiprocket creates AWBs | Shipment → HANDED_OVER. Pre-order → SHIPPED. **First handover moves the batch to DISPATCHING**, and that is the shipment-intimation event for settlement (§6.4) |
| 6. Tracking | Manual status updates, buyer confirmation, or the aggregator webhook | `ShipmentEvent` stream. Buyer sees the tracking link |
| 7. Delivered | Carrier DELIVERED, buyer confirmation, or (manual carriers only) deemed delivered 10 days after handover with no grievance | Pre-order → DELIVERED. When every shipment is terminal → batch DISPATCHED/DELIVERED |
| 8. Close | Return window (`returnWindowDays`, default 7) elapses for all orders with no open grievance/chargeback | Holdback release (§6.4) → SETTLED |

Constraints: `dispatchDeadlineAt` = `estDispatchBy` + 14-day grace (it is in the terms). Missing it triggers the non-delivery path (§7.4). E-way bills are the seller's responsibility for consignments over the threshold (§6.5). Tax invoices are generated at handover because time of supply for goods is removal (§6.5).

### 7.2 Logistics: decision

**Decision:** MVP = **manual** (seller ships with any courier and uploads AWBs). Phase 2 = **Shiprocket** through the seller's own Shiprocket account (seller-supplied API user), so HunchLabs never resells freight or holds a shipping wallet. **Rationale:** whole-batch dispatch happens once per batch, and early sellers already have courier relationships. Shiprocket's public API covers order create, AWB assignment, pickup, labels, manifests, tracking and NDR, with free plans (Lite) and per-shipment pricing from about ₹20/500 g [S-L1, S-L2]. **Rejected:** a platform-managed shipping account (HunchLabs becomes the shipper of record, carries a wallet, and runs weight-dispute ops), and direct Delhivery (a single carrier, weaker pincode reach). ClickPost is aggregator-of-aggregators and enterprise-priced [S-L5].

Engineering notes for Phase 2 (from Shiprocket docs [S-L3]): webhooks authenticate by a static header token only, are **not retried**, must answer within 5 s, and can arrive duplicated or out of order. So: ack fast → inbox table → async process, with a 30-minute polling job on `track/awb` for non-terminal shipments. Reuse our `order_id` on create retries to avoid duplicate orders. NDR shipments auto-RTO in roughly 24–48 h unless actioned, so surface NDRs to the seller with a 12 h SLA.

### 7.3 Delivery eligibility (pincodes)

- `PincodeDirectory` is seeded from the India Post all-India pincode directory open dataset [S-L6, **UNVERIFIED** field list] and used to validate pincodes and derive state/district.
- Zones are rules over `{states[] | pincodePrefixes[] | pincodes[]}`. Checkout resolves the address pincode to the first matching zone. No match → "not deliverable for this batch".
- GST-unregistered (enrolled) sellers: zones are limited to their home state (I-11).
- Phase 2: an optional courier serviceability check (Shiprocket `courier/serviceability`) at checkout, as a warning rather than a block.

### 7.4 Failure paths

| Situation | Policy |
|---|---|
| **Damaged / wrong / missing item** | Buyer reports within 48 h of delivery with photos (grievance `DAMAGED`/`WRONG_ITEM`). Seller has 3 business days to choose replace (from spare stock) or refund. If the seller does not respond, auto-refund from holdback. The holdback is why release is not 100% at handover |
| **Quality complaint after the window** | Standard grievance. No automatic refund. Escalates to platform support (§8.3) |
| **RTO (buyer unreachable)** | One re-attempt. On RTO the buyer is refunded `itemsSubtotal` minus 0 (MVP: full refund, and the seller bears the RTO freight; revisit with data) |
| **Lost in transit** | Seller re-ships if stock exists, else refund. Seller claims from the courier |
| **Returns for change of mind** | Not offered by default for first batches (food: never). The policy is shown pre-purchase (CP E-Com Rules) and is set per category in §4.4 |
| **Seller never dispatches** (past `dispatchDeadlineAt`) | Buyers are notified on day 0. Admin review within 3 business days, then the batch → REFUNDING and all unshipped pre-orders are refunded **from funds still on hold**. If shipments are partial, only the unshipped orders are refunded |
| **Seller dispatched, then disappears / goods never arrive** | Refund from holdback. If the holdback is insufficient, refund from the reversal of released transfers (if the linked-account balance allows), then from the **buyer protection reserve** (D-5), and pursue the seller contractually. This is the reason for a reserve and tier caps |
| **Funds already released (production advance, Phase 3)** | The same chain applies. That residual risk is why the advance is gated to TRUSTED sellers and capped (§6.4) |


---

## 8. Trust & safety, grievances, disputes

### 8.1 Seller-side controls

| Control | Rule |
|---|---|
| KYB before go-live | No batch publishes until the seller is `VERIFIED` (§3), the payout account is `VERIFIED` and the PA linked account is `ACTIVATED` |
| Name consistency | PAN name ≈ GST legal name ≈ bank account holder name (name-match ≥ 85 auto-pass; 60–84 manual review; < 60 reject). Licence `issuedTo` must match legal name or trade name |
| Tier caps (§3.6) | NEW sellers: 1 live batch, goal ≤ ₹1,50,000, Tranche A ≤ 30 % against a PO. ESTABLISHED (≥ 1 batch delivered on time, grievance rate < 3 %): 3 live batches, ≤ ₹5,00,000, Tranche A ≤ 50 %. TRUSTED: admin-granted, ≤ ₹15,00,000 (§6.4) |
| MOQ evidence | Batch review requires a private upload of a manufacturer/co-packer quotation or PO showing MOQ, unit cost and lead time. The reviewer checks that target capital ≥ MOQ × quoted unit cost, so the batch is not underfunded by construction |
| Payout account change | Step-up + 72 h cooling-off + email/SMS to every OWNER/ADMIN. No release to an account changed in the last 72 h |
| Prohibited content | Category deny-list + keyword filter on title/description/claims (e.g. "cures", "guaranteed returns", "investment") → moderation flag |

### 8.2 Fake or self-funded pre-orders and duplicate buyers

The threat: a seller (or their friends) buys their own batch to cross the threshold. Fake momentum misleads real buyers, and if the seller then fails to deliver, real buyers bear the loss. Money cycling also hides who really funded the batch.

| Signal (`RiskSignal.code`) | Detection | Effect |
|---|---|---|
| `SELLER_MEMBER_PURCHASE` | Buyer is an active/invited member of the seller org | **Blocked at checkout** ("you can't pre-order your own batch") |
| `LINKED_TO_SELLER` | Buyer shares phone, email domain + name, address hash, device fingerprint or payment-instrument fingerprint with a seller member or the seller's KYB data | Pre-order `riskStatus=HELD`, **excluded from committed capital** until reviewed |
| `SHARED_INSTRUMENT` | One card/VPA fingerprint across > 2 buyer accounts in the same batch | HELD |
| `ADDRESS_CLUSTER` | > 3 buyer accounts with the same normalised address hash in one batch (offices and hostels are legitimate, so this is reviewed, not auto-voided) | HELD above 5 |
| `CONCENTRATION` | Top-5 buyers > 25 % of committed capital, or one buyer > 10 % | Batch cannot auto-transition to FUNDED; manual review |
| `LATE_SURGE` | > 30 % of committed capital arriving in the final 6 h before cutoff from accounts < 7 days old | Manual review before FUNDED |
| `NEW_ACCOUNT_VELOCITY` | Accounts created < 24 h before ordering, > N per batch per hour | Rate-limit + HELD |
| Per-buyer limits | `maxUnitsPerBuyer` (batch) and `maxQtyPerBuyer` (tier), keyed on `userId` **and** on the verified phone (one account per phone, A1-7) | Hard block |

Resolution: a moderator clears (CLEAR) or voids (VOIDED → refund). A batch that drops below target after voids is FAILED at evaluation. Repeat offences → seller SUSPENDED. Agent 3's referral rules (§14.3) close the "pay people to pre-order" route.

### 8.3 Grievances (Consumer Protection (E-Commerce) Rules 2020)

- HunchLabs appoints a **grievance officer** and displays name, contact details and designation on the platform. Every grievance gets a **ticket number** at once, is **acknowledged within 48 hours together with a copy of the complaint as recorded** (2026 amendment, from 1 Jan 2027) and **redressed within one month** [S-C1, S-C3]. HunchLabs must also join the National Consumer Helpline convergence programme (mandatory from 1 Jan 2027) [S-C3]. `Grievance.acknowledgeBy = createdAt + 48h` and `resolveBy = createdAt + 30d` drive SLA timers, with breach alerts at 80 %.
- Sellers also display their own grievance contact (Rule 6, §4.4). Seller-facing tickets route to the seller with a 3-business-day response SLA. A seller miss → platform decides.
- Channels: in-app form (`POST /me/grievances`), email alias, and later WhatsApp (Agent 3). Each one creates the same record.
- The FAQ form in `faq/page.tsx` becomes the logged-out entry point.

### 8.4 Payment disputes and chargebacks

| Case | Handling |
|---|---|
| Chargeback received (PA webhook) | Create `Chargeback`. Freeze the pre-order's refund path. Build the evidence pack automatically: terms version accepted (checksum, timestamp, IP hash), batch status timeline, shipment AWB + POD, buyer communications. Respond before the PA deadline (§6.7) |
| Chargeback on a pre-order whose batch is still LIVE/FUNDED | Usually the buyer forgot. Contact the buyer, offer cancellation/refund, and accept the chargeback if the batch hasn't locked (cheaper than fighting) |
| Chargeback lost after release | Recovered from the seller: offset against holdback or future payouts. Otherwise the platform absorbs it via `CHARGEBACK_LOSS` and pursues the seller under the seller agreement |
| Buyer claims non-delivery after DELIVERED status | POD/OTP-on-delivery evidence. If none (manual carrier), seller must provide proof within 3 days, else refund from holdback |

### 8.5 Data protection and retention (PII this module owns)

- Buyer addresses and phone numbers are masked to sellers until LOCKED. Seller PII access (`preorder:read_pii`, manifest export) is audit-logged.
- Retention: financial records, invoices and ledger entries are kept for the GST/income-tax record period (8 years is the conservative default [CA]). Address snapshots are anonymised 180 days after the pre-order is terminal (keep pincode/state for tax). KYB documents are kept for the life of the seller relationship + 8 years [CA/LAWYER].
- DPDP Rules 2025 (G.S.R. 846(E), 13 Nov 2025). The substantive data-fiduciary obligations (Rules 3, 5–16, 22, 23: notice, security safeguards, breach intimation, retention/erasure, children's data) apply from **13 May 2027** [S-C12]. The pilot can run under current law, but buyer/seller notices, breach runbooks and erasure (A1-8) must be ready before that date. Agent 1 owns consent/erasure mechanics. This module supplies `PreorderRetentionPort` and the retention jobs.


---

## 9. Data model

### 9.1 Conventions (kept from the baseline)

- UUID PKs. `timestamptz(6)` in UTC. Money is `BigInt` paise (`*_minor`) plus `currency CHAR(3) DEFAULT 'INR'`. Rates are integer **basis points** (`*_bps`, so 18% = 1800). No floats anywhere in money or tax paths.
- Immutable rows are enforced with Postgres triggers (`BEFORE UPDATE OR DELETE … RAISE EXCEPTION`), not only by convention. This applies to `batch_terms_versions` (after `PUBLISHED`), `ledger_journals`, `ledger_entries`, `payment_events`, `audit_logs`, `kyc_checks` and `agreement_acceptances`.
- **Supabase exposure:** every table in this plan must have RLS enabled with **no** `anon`/`authenticated` policies, or live in a schema that is not exposed to the Data API. Prisma connects with a privileged role, so RLS does not get in its way. The browser holds a publishable key, and without this, PostgREST would expose PII and ledgers (Agent 1 owns the platform setting; see §15.1).
- Encrypted columns (`*_enc`): AES-256-GCM application-level encryption using `ENCRYPTION_KEY` (already in `apiEnvSchema`). Store a `*_last4` or masked twin for display. Encrypted fields: PAN, bank account number, Aadhaar reference (never the number itself), buyer phone in address snapshots older than the retention window.
- Every tenant-owned row carries `organisation_id` for guard scoping, including child rows (cheap, and it avoids join-based tenancy bugs).

### 9.2 New and changed models (Prisma sketch)

Field lists are abbreviated to the decision-relevant columns. `id`, `createdAt` and `updatedAt` are implied.

```prisma
// ---------- Seller organisation ----------
enum LegalEntityType { INDIVIDUAL SOLE_PROPRIETORSHIP PARTNERSHIP LLP PRIVATE_LIMITED ONE_PERSON_COMPANY PUBLIC_LIMITED }
enum SellerVerificationStatus { NOT_STARTED SUBMITTED IN_REVIEW CHANGES_REQUESTED VERIFIED REJECTED SUSPENDED OFFBOARDED }
enum GstRegistrationMode { REGULAR COMPOSITION UNREGISTERED_ENROLLED }   // §3.3
enum SellerTier { NEW ESTABLISHED TRUSTED }                             // §3.6

model Organisation {            // existing: adapt
  // + displayName, legalEntityType, status (ACTIVE/SUSPENDED/OFFBOARDED), slugLockedAt
  // + onboardingProfile Json  (Plan 03 G22 buckets: audience size, main channels, planned batch month, source)
  // + adminTags String[]      (Plan 03 G24: cohort, founding-maker, at-risk)
  // + attribution Json        (Plan 03 G2 snapshot at creation; no PII)
  // - gstin, verificationStatus (moved to SellerProfile; keep columns until migration squash)
  sellerProfile SellerProfile?
}

model SellerProfile {           // 1:1 with Organisation
  organisationId      String @unique @db.Uuid
  legalName           String          // exactly as on PAN/GST/MCA
  tradeName           String?
  legalEntityType     LegalEntityType
  panEnc              Bytes   ; panLast4 String ; panHolderType String // P,F,C,…(4th char)
  panHash             String  @unique  // HMAC(PAN): one seller org per PAN (abuse control; brands = products)
  gstMode             GstRegistrationMode
  gstin               String? @unique  // null when UNREGISTERED_ENROLLED
  gstEnrolmentId      String?          // GST portal enrolment no. for unregistered ECO suppliers
  gstStateCode        String  @db.Char(2)   // home state; drives intra-state-only rule
  cinOrLlpin          String?
  udyamNumber         String?
  registeredAddressId String @db.Uuid
  pickupAddressId     String @db.Uuid
  returnAddressId     String @db.Uuid
  supportEmail        String ; supportPhoneE164 String          // displayed publicly (CP E-Com Rules)
  grievanceName       String ; grievanceEmail String ; grievancePhoneE164 String
  authorisedSignatoryName String ; authorisedSignatoryDesignation String ; signatoryPanEnc Bytes?
  verificationStatus  SellerVerificationStatus @default(NOT_STARTED)
  verifiedAt          DateTime? ; verifiedById String? @db.Uuid
  tier                SellerTier @default(NEW)
  maxLiveBatches      Int  @default(1)
  maxBatchTargetMinor BigInt                                   // risk cap (§3.6)
  riskHold            Boolean @default(false)                  // blocks releases
}

model OrganisationAddress {     // REGISTERED | PICKUP | RETURN | WAREHOUSE
  organisationId String @db.Uuid ; kind String
  line1 String ; line2 String? ; city String ; district String? ; stateCode String @db.Char(2) ; pincode String @db.Char(6)
  verifiedFrom String?   // "GSTIN" | "MCA" | "MANUAL"
}

model KycCheck {                // append-only evidence of every verification call
  organisationId String @db.Uuid ; subjectType String ; subjectId String @db.Uuid
  checkType   KycCheckType      // PAN | GSTIN | CIN_LLPIN | UDYAM | BANK_ACCOUNT | FSSAI | DIGILOCKER | NAME_MATCH
  provider    String ; providerRef String?
  status      KycCheckStatus    // PENDING | PASSED | FAILED | MISMATCH | ERROR
  nameMatchScore Int?           // 0-100
  resultSummary Json            // redacted: no raw PAN/account number
  requestHash String ; performedAt DateTime ; expiresAt DateTime?
}

model KybDocument {             // uploaded evidence (deed, COI, FSSAI cert, cancelled cheque)
  organisationId String @db.Uuid ; docType String ; assetId String @db.Uuid
  status String                 // PENDING | ACCEPTED | REJECTED
  reviewedById String? @db.Uuid ; rejectionReason String?
}

model ComplianceLicence {       // FSSAI, Cosmetics manufacturing licence, BIS R-number…
  organisationId String @db.Uuid ; licenceType String ; number String
  issuedTo String ; validFrom DateTime? ; validUntil DateTime?
  scope Json                    // e.g. FSSAI kind of business, premises address
  verificationStatus String ; documentAssetId String? @db.Uuid
  @@unique([licenceType, number])
}

model PayoutAccount {
  organisationId String @db.Uuid
  accountHolderName String ; accountNumberEnc Bytes ; accountLast4 String ; ifsc String
  status PayoutAccountStatus    // PENDING_VERIFICATION | VERIFIED | NAME_MISMATCH_REVIEW | FAILED | DISABLED
  verificationCheckId String? @db.Uuid
  isPrimary Boolean @default(false)
  coolingOffUntil DateTime?     // no releases to a newly changed account for 72h (§8.2)
}

model ProviderLinkedAccount {   // seller's sub-merchant / linked account / vendor at the PA
  organisationId String @db.Uuid ; provider String ; providerAccountId String
  status LinkedAccountStatus    // CREATED | UNDER_REVIEW | NEEDS_CLARIFICATION | ACTIVATED | SUSPENDED
  payoutAccountId String @db.Uuid ; lastSyncedAt DateTime?
  @@unique([provider, providerAccountId])
}

model AgreementAcceptance {     // seller agreement, seller undertaking (CP E-Com Rule 6), PA sub-merchant terms
  userId String @db.Uuid ; organisationId String? @db.Uuid
  documentCode String ; documentVersion String ; acceptedAt DateTime ; ipHash String ; userAgentHash String
}

// ---------- Catalogue ----------
model Category {                // existing: adapt
  // + fulfilmentClass (AMBIENT_FOOD | APPAREL | HOME_NONELECTRICAL | COSMETICS | ELECTRONICS…)
  // + preorderEnabled Boolean, complianceSchemaId String, requiredLicenceTypes String[]
  // + status enum ACTIVE | HIDDEN | PROHIBITED
}

model Product {
  organisationId String @db.Uuid ; categoryId String @db.Uuid
  slug String ; title String ; brandName String ; shortDescription String ; description String
  countryOfOrigin String @db.Char(2) @default("IN")
  hsnCode String ; gstRateBps Int           // seller-declared; seller is responsible [CA]
  manufacturerName String ; manufacturerAddress String ; packerName String? ; packerAddress String?
  complianceAttributes Json                 // validated against Category.complianceSchemaId (§4.3)
  claims Json @default("[]")                // marketing claims needing substantiation review
  status ProductStatus                      // DRAFT | IN_REVIEW | CHANGES_REQUESTED | APPROVED | REJECTED | ARCHIVED
  approvedRevision Int @default(0) ; currentRevision Int @default(1)
  @@unique([organisationId, slug])
}

model ProductVariant {          // = SKU
  organisationId String @db.Uuid ; productId String @db.Uuid
  sku String ; name String                  // "60 g pouch", "M / Charcoal"
  attributes Json                           // {size:"M", colour:"Charcoal"} or {flavour:"Peri-peri"}
  netQuantityValue Int ; netQuantityUnit String     // 60 g; 1 N (number); 500 ml
  mrpMinor BigInt                           // printed MRP, inclusive of all taxes
  shippingWeightGrams Int ; lengthMm Int ; widthMm Int ; heightMm Int
  status String                             // ACTIVE | DISCONTINUED
  @@unique([organisationId, sku])
}

model ProductMedia {
  organisationId String @db.Uuid ; productId String @db.Uuid ; variantId String? @db.Uuid
  assetId String @db.Uuid ; role MediaRole  // PRIMARY | GALLERY | LABEL_FRONT | LABEL_BACK | NUTRITION_PANEL | SIZE_CHART | VIDEO
  altText String ; displayOrder Int ; isRender Boolean   // "3D render / prototype" disclosure badge
  moderationStatus String                   // PENDING | APPROVED | REJECTED
}

// ---------- Batches ----------
model Batch {
  organisationId String @db.Uuid ; productId String @db.Uuid
  number Int                                // Batch #1, #2 … per product
  publicCode String @unique                 // 8-char share code (/b/:code)
  status BatchStatus
  currentTermsVersionId String? @db.Uuid
  // live counters (denormalised, recomputable; updated in the same tx as the triggering event)
  reservedUnits Int @default(0)             // PENDING_PAYMENT reservations (expire)
  committedUnits Int @default(0) ; committedCapitalMinor BigInt @default(0) ; confirmedPreorderCount Int @default(0)
  thresholdReachedAt DateTime? ; closeRequestedAt DateTime? ; closedAt DateTime?
  fundedAt DateTime? ; failedAt DateTime? ; productionStartedAt DateTime?
  dispatchStartedAt DateTime? ; dispatchedAt DateTime? ; deliveredAt DateTime? ; settledAt DateTime?
  cancelledAt DateTime? ; cancelReason String? ; cancelledById String? @db.Uuid
  riskHold Boolean @default(false)
  paymentMode String @default("HELD_UPFRONT") // HELD_UPFRONT | RESERVE_THEN_PAY (D3(c) pilot fallback) | UPI_BLOCK (Phase 2); in terms snapshot
  reservedCapitalMinor BigInt @default(0) ; paymentWindowEndsAt DateTime?   // RESERVE_THEN_PAY only; shown as "reserved, not paid"
  progressPublicAt DateTime?                // set once ≥ 10 % or ≥ 10 buyers; never cleared (Plan 03 D11)
  featuredUntil DateTime? ; isSponsored Boolean @default(false) ; adminTags String[]   // Plan 03 G24/G27; Sponsored is labelled (rule 4(12))
  @@unique([productId, number])
  @@index([status, organisationId])
}

model BatchTermsVersion {       // immutable once PUBLISHED (trigger)
  batchId String @db.Uuid ; organisationId String @db.Uuid
  major Int ; minor Int                     // "v1.0", "v1.1" (§5.3)
  status TermsVersionStatus                 // DRAFT | PUBLISHED | SUPERSEDED
  targetCapitalMinor BigInt ; moqUnits Int ; maxUnits Int
  maxUnitsPerBuyer Int
  opensAt DateTime ; cutoffAt DateTime
  estProductionStartAt DateTime ; estDispatchFrom DateTime ; estDispatchBy DateTime ; dispatchDeadlineAt DateTime
  refundPolicyCode String ; returnPolicyCode String ; returnWindowDays Int
  advanceBps Int @default(0) ; dispatchBps Int ; holdbackBps Int @default(1000)   // release policy (§6.4), shown to buyers; Σ = 10000
  advanceRequiresPo Boolean @default(true) ; buyerProtectionCapMinor BigInt @default(500000) ; maxPreorderTotalMinor BigInt? // ≤ ₹10,000 when advanceBps > 0
  platformFeeBookId String @db.Uuid ; platformFeeBookVersion Int ; commissionBps Int
  buyerTermsDocVersion String               // platform buyer terms the batch is bound to
  snapshot Json                             // full canonical render: product disclosures, seller details, tiers, zones
  checksumSha256 String
  publishedAt DateTime? ; publishedById String? @db.Uuid
  @@unique([batchId, major, minor])
}

model BatchTier {               // belongs to a terms version, so price changes create a new version
  termsVersionId String @db.Uuid ; batchId String @db.Uuid ; variantId String @db.Uuid
  code String ; label String                // "10-pack Starter Carton"
  unitsPerItem Int                          // base units consumed
  priceMinor BigInt                         // GST-inclusive selling price per item
  mrpMinor BigInt                           // ≥ priceMinor
  maxQtyPerBuyer Int ; maxItems Int?        // tier-level cap
  sortOrder Int
}

model BatchDeliveryZone {
  termsVersionId String @db.Uuid ; batchId String @db.Uuid
  code String ; label String                // "BLR", "Karnataka", "Metro-South"
  rule Json                                 // {states:["KA"]} | {pincodePrefixes:["560"]} | {pincodes:[…]}
  deliveryFeeMinor BigInt                   // per pre-order, GST-inclusive; 0 = free
  estTransitDays Int
}

model BatchAmendment {          // cutoff extension, dispatch delay, seller cancellation notice
  batchId String @db.Uuid ; type String     // CUTOFF_EXTENSION | DISPATCH_DELAY | EARLY_CLOSE
  fromValue Json ; toValue Json ; reason String
  buyerResponseDueAt DateTime? ; defaultOutcome String   // CONTINUE | REFUND
  createdById String @db.Uuid
}

model BatchUpdate {             // production updates buyers see
  batchId String @db.Uuid ; title String ; body String ; mediaAssetIds String[] ; visibility String ; postedById String @db.Uuid
}

model ExternalPayment {         // RESERVE_THEN_PAY: buyer paid the seller directly (seller's own PG link/UPI); HunchLabs never holds it
  preorderId String @db.Uuid @unique ; organisationId String @db.Uuid
  method String ; providerRef String ; amountMinor BigInt ; paidAt DateTime
  recordedById String @db.Uuid ; evidenceAssetId String?   // seller/admin entry; Phase 2: seller-PG webhook
  // memo only: no BUYER_LIABILITY journal, because the money is not with the platform
}

model RefundObligation {        // seller-owed refunds in RESERVE_THEN_PAY (and any seller-side refund)
  preorderId String @db.Uuid ; organisationId String @db.Uuid ; amountMinor BigInt
  dueStartBy DateTime ; dueCompleteBy DateTime   // trigger + 24 h / + 15 days (BUDS)
  status String ; proofAssetId String? ; escalatedAt DateTime?
}

model BatchInterest {           // Plan 03 G5 "notify me" (SCHEDULED batch, or next batch of a product)
  batchId String? @db.Uuid ; productId String @db.Uuid ; organisationId String @db.Uuid
  userId String? @db.Uuid ; contactRef String?   // Agent 1 contact/consent reference; no raw PII here
  channel String ; consentRecordId String @db.Uuid
  notifiedAt DateTime? ; convertedPreorderId String? @db.Uuid
  // never counted as demand, never shown as pre-orders (§14.3)
}

model PincodeDirectory {        // seeded from India Post open data; read-only reference
  pincode String @id @db.Char(6) ; district String ; stateCode String @db.Char(2) ; deliveryStatus String
}

// ---------- Buyers, pre-orders ----------
model Address {                 // buyer shipping address book
  userId String @db.Uuid ; name String ; phoneE164 String
  line1 String ; line2 String? ; landmark String? ; city String ; district String? ; stateCode String @db.Char(2) ; pincode String @db.Char(6)
  normalisedHash String                     // for duplicate/cluster detection (§8.2)
  isDefault Boolean ; deletedAt DateTime?
}

model Preorder {
  number String @unique                     // "HL-PO-26-000123"
  batchId String @db.Uuid ; organisationId String @db.Uuid ; termsVersionId String @db.Uuid
  buyerUserId String @db.Uuid ; addressId String? @db.Uuid
  shippingAddressSnapshot Json              // frozen at payment; PII (masked to seller until LOCKED)
  deliveryZoneCode String ; buyerStateCode String @db.Char(2)
  status PreorderStatus
  itemsSubtotalMinor BigInt ; deliveryFeeMinor BigInt ; totalMinor BigInt
  units Int                                 // Σ quantity × unitsPerItem
  paidMinor BigInt @default(0) ; refundedMinor BigInt @default(0)
  reservationExpiresAt DateTime?            // PENDING_PAYMENT hold (15 min)
  confirmedAt DateTime? ; cancelledAt DateTime? ; cancelReason String?
  riskStatus String @default("CLEAR")       // CLEAR | HELD | VOIDED  (HELD ⇒ excluded from committed capital)
  attribution Json @default("{}")           // Agent 3: {channel, shareCode, referralCode, utm…}; no PII
  publicDisplayConsent Boolean @default(false)  // Plan 03 G4 "recent pre-orders" ticker (initial + city only)
  idempotencyKey String @unique
  @@index([batchId, status])
  @@index([buyerUserId, createdAt(sort: Desc)])
}

model PreorderItem {
  preorderId String @db.Uuid ; tierId String @db.Uuid ; variantId String @db.Uuid
  quantity Int ; unitsPerItem Int ; unitPriceMinor BigInt ; lineTotalMinor BigInt
  hsnCode String ; gstRateBps Int           // snapshots for invoicing
}

// ---------- Payments, ledger, refunds, payouts ----------
model Payment {                 // replaces existing Payment (re-pointed)
  purpose String                            // PREORDER | PLATFORM_CHARGE
  preorderId String? @db.Uuid ; platformChargeId String? @db.Uuid
  provider String ; providerOrderId String ; providerPaymentId String?
  method String?                            // upi | card | netbanking | wallet
  instrumentFingerprint String?             // hashed VPA / card fingerprint from provider, for dedupe (§8.2)
  amountMinor BigInt ; status PaymentStatus ; capturedAt DateTime? ; failureCode String?
  providerFeeMinor BigInt? ; providerTaxMinor BigInt?   // from settlement recon
  idempotencyKey String @unique
  @@unique([provider, providerPaymentId])
}

model ProviderTransfer {        // e.g. Razorpay Route transfer to the seller's linked account
  paymentId String @db.Uuid ; batchId String @db.Uuid ; linkedAccountId String @db.Uuid
  providerTransferId String @unique ; amountMinor BigInt
  kind String                               // ADVANCE | MAIN | HOLDBACK (§6.4)
  onHold Boolean ; onHoldUntil DateTime?
  status String                             // CREATED | ON_HOLD | RELEASED | SETTLED | PARTIALLY_REVERSED | REVERSED | FAILED
  reversedMinor BigInt @default(0) ; settlementId String?
}

model Refund {
  paymentId String @db.Uuid ; preorderId String @db.Uuid ; batchId String @db.Uuid
  amountMinor BigInt ; reason RefundReason ; status RefundStatus
  providerRefundId String? @unique ; speed String   // normal | optimum/instant
  arn String?                               // bank reference shown to buyer
  attempts Int @default(0) ; lastError String? ; manualPayoutRef String?
  initiatedBy String                        // SYSTEM | BUYER | SELLER | ADMIN:<userId>
  idempotencyKey String @unique
}

model SellerFeeCredit {         // promotional fee waivers (Founding Makers, seller referrals: Plan 03 G9); never cash
  organisationId String @db.Uuid ; source String   // FOUNDING_10 | FOUNDING_50 | REFERRAL_REFEREE | REFERRAL_REFERRER
  gmvCapMinor BigInt ; gmvUsedMinor BigInt @default(0) ; commissionBpsOverride Int @default(0)
  validUntil DateTime? ; referenceId String?       // referral attribution id (Agent 1/3)
}

model PlatformCharge {          // seller-paid listing fee / managed launch fee (if adopted, D-3)
  organisationId String @db.Uuid ; batchId String? @db.Uuid ; code String ; amountMinor BigInt ; gstMinor BigInt ; status String
}

model Payout {                  // a release decision; executes as transfer hold-release at the PA
  organisationId String @db.Uuid ; batchId String @db.Uuid
  type PayoutType                           // PRODUCTION_ADVANCE (Tranche A; NEW ≤ 30 %, ESTABLISHED ≤ 50 %) | DISPATCH_RELEASE | HOLDBACK_RELEASE
  evidenceAssetIds String[]                 // PO/proforma for PRODUCTION_ADVANCE (D-4)
  grossMinor BigInt ; commissionMinor BigInt ; gstOnCommissionMinor BigInt
  tcsMinor BigInt ; tdsMinor BigInt ; adjustmentsMinor BigInt ; netMinor BigInt
  status PayoutStatus                       // SCHEDULED | AWAITING_APPROVAL | APPROVED | RELEASING | RELEASED | FAILED | CANCELLED | CLAWED_BACK
  requestedById String? @db.Uuid ; approvedById String? @db.Uuid ; approvedAt DateTime?  // maker-checker
  idempotencyKey String @unique
}

model LedgerJournal {           // double-entry; append-only
  batchId String? @db.Uuid ; organisationId String? @db.Uuid
  type String                               // PAYMENT_CAPTURED | REFUND_PROCESSED | GATEWAY_FEE | REVENUE_RECOGNISED | PAYOUT_RELEASED | CHARGEBACK | REVERSAL …
  referenceType String ; referenceId String @db.Uuid
  idempotencyKey String @unique ; occurredAt DateTime ; memo String?
  entries LedgerEntry[]
}

model LedgerEntry {
  journalId String @db.Uuid ; account LedgerAccount
  batchId String? @db.Uuid ; preorderId String? @db.Uuid ; organisationId String? @db.Uuid
  amountMinor BigInt                        // signed: +debit / −credit; Σ per journal = 0 (deferred constraint trigger)
}
// LedgerAccount adds BUYER_PROTECTION_RESERVE (funded from platform revenue: ₹1,00,000 seed + 0.5 % of filled GMV on Tranche A batches; §6.4)

model SellerInvoice {           // tax invoice / bill of supply issued in the seller's name (on its behalf)
  organisationId String @db.Uuid ; preorderId String @db.Uuid @unique
  series String ; number String ; kind String  // TAX_INVOICE | BILL_OF_SUPPLY | RECEIPT_VOUCHER | REFUND_VOUCHER | CREDIT_NOTE
  taxableMinor BigInt ; cgstMinor BigInt ; sgstMinor BigInt ; igstMinor BigInt ; totalMinor BigInt
  placeOfSupplyState String @db.Char(2) ; issuedAt DateTime ; pdfAssetId String? @db.Uuid
  @@unique([organisationId, series, number])
}

model PlatformInvoice {         // HunchLabs → seller (commission + GST), and monthly TCS/TDS statements
  organisationId String @db.Uuid ; batchId String? @db.Uuid ; number String @unique
  taxableMinor BigInt ; gstMinor BigInt ; totalMinor BigInt ; issuedAt DateTime ; pdfAssetId String? @db.Uuid
}

model TaxWithholding {          // per seller per period: TCS (CGST s.52) and TDS (e-commerce) basis + amounts
  organisationId String @db.Uuid ; period String  // "2027-01"
  kind String ; baseMinor BigInt ; rateBps Int ; amountMinor BigInt ; filedRef String?
  @@unique([organisationId, period, kind])
}

// ---------- Dispatch ----------
model DispatchManifest {
  batchId String @db.Uuid @unique ; organisationId String @db.Uuid
  status ManifestStatus                     // DRAFT | LOCKED | IN_PROGRESS | COMPLETED
  zoneSummary Json                          // per zone: orders, items per tier, base units, weight
  lockedAt DateTime? ; exportAssetId String? @db.Uuid
}

model Shipment {
  manifestId String @db.Uuid ; preorderId String @db.Uuid @unique ; organisationId String @db.Uuid
  carrier String ; awb String? ; trackingUrl String? ; aggregator String?   // MANUAL | SHIPROCKET
  status ShipmentStatus ; handedOverAt DateTime? ; deliveredAt DateTime? ; podAssetId String? @db.Uuid
  @@unique([carrier, awb])
}

model ShipmentEvent { shipmentId String @db.Uuid ; status String ; rawStatus String ; occurredAt DateTime ; source String }

// ---------- Trust & safety ----------
model RiskSignal {
  subjectType String ; subjectId String @db.Uuid ; batchId String? @db.Uuid
  code String                               // SELLER_MEMBER_PURCHASE | SHARED_INSTRUMENT | ADDRESS_CLUSTER | VELOCITY | CONCENTRATION …
  score Int ; details Json ; resolvedAt DateTime? ; resolution String?
}

model Grievance {
  ticketNumber String @unique ; preorderId String? @db.Uuid ; batchId String? @db.Uuid ; organisationId String? @db.Uuid
  raisedByUserId String @db.Uuid ; category String  // NOT_DELIVERED | DAMAGED | WRONG_ITEM | QUALITY | REFUND_DELAY | LISTING_CONCERN | OTHER
  status GrievanceStatus ; acknowledgeBy DateTime ; resolveBy DateTime
  acknowledgedAt DateTime? ; resolvedAt DateTime? ; resolution String? ; refundId String? @db.Uuid
}

model Chargeback {
  paymentId String @db.Uuid ; providerDisputeId String @unique ; reasonCode String
  amountMinor BigInt ; status ChargebackStatus ; respondBy DateTime ; evidenceAssetIds String[]
}

model Review {                  // Phase 2 (Plan 03 G21): only for DELIVERED/COMPLETED pre-orders
  preorderId String @db.Uuid @unique ; batchId String @db.Uuid ; organisationId String @db.Uuid ; buyerUserId String @db.Uuid
  rating Int ; body String? ; mediaAssetIds String[] ; publishConsent Boolean
  moderationStatus String ; publishedAt DateTime?
  // sellers/members cannot review own batches (Rule 6(2): sellers must not pose as consumers)
}

// Read model (SQL view, refreshed on batch transitions): seller_track_record
//   organisationId, batchesFunded, batchesDelivered, onTimeDispatchCount, grievanceRateBps, verificationBadges[]
//   → public badges & maker profile (Plan 03 G4, G11, A2.1)
```

### 9.3 Retire list (migration)

Drop `projects`, `campaigns`, `campaign_versions`, `campaign_assets`, `experiment_templates`, `audience_definitions`, `audience_quotas`, `panel_profiles`, `participations`, `responses`, `response_answers`, `campaign_quotes`, `campaign_quote_items`, `campaign_orders`, `campaign_budget_ledger`, `reports`, `report_versions`, and the enums only they use. The migration strategy is decision D-13: squash to a new `init` because no production data exists.

### 9.4 Invariants (each one gets a DB constraint, a nightly checker job, or both)

| # | Invariant | Enforcement |
|---|---|---|
| I-1 | Σ `amountMinor` of every `LedgerJournal`'s entries = 0 | Deferred constraint trigger |
| I-2 | For each batch: `balance(BUYER_LIABILITY) + balance(SELLER_ON_HOLD) + balance(SELLER_PAYABLE)` = funds held at the PA for that batch (captured − refunded − released − fees), and equals the PA's reported on-hold transfer total for the batch's payments | Nightly `ledger.reconcile` job against the PA's settlement and transfer reports. A non-zero diff pages Finance |
| I-3 | `Batch.committedCapitalMinor` = Σ `itemsSubtotalMinor` of counting pre-orders with `riskStatus = CLEAR`. `committedUnits` follows the same rule with units | Recomputed on every cutoff evaluation and nightly. A mismatch freezes the batch |
| I-4 | `committedUnits + reservedUnits ≤ maxUnits` | Atomic `UPDATE … WHERE committed_units + reserved_units + :n <= max_units` |
| I-5 | `Preorder.refundedMinor ≤ paidMinor`, and Σ `Refund.amountMinor` (non-failed) per payment ≤ captured amount | CHECK + application guard |
| I-6 | No `Payout` reaches `RELEASING` unless the batch is in `DISPATCHING` or a later state (or, for `type = PRODUCTION_ADVANCE` only: the batch is FUNDED, its terms carry `advanceBps > 0`, the seller tier allows it, and Finance has approved the PO evidence, D-4), the payout account is `VERIFIED` and past cooling-off, the linked account is `ACTIVATED`, `SellerProfile.riskHold = false` and `Batch.riskHold = false` | `Payout` state machine guard plus DB check of `approved_by_id <> requested_by_id` |
| I-7 | `Preorder.termsVersionId` = the batch's `currentTermsVersionId` at the moment of creation, and that version is `PUBLISHED` | Checked in the create transaction |
| I-8 | A `PUBLISHED` `BatchTermsVersion` never changes, and its `checksumSha256` = sha256(canonical JSON of `snapshot`) | Trigger, plus a checksum re-verify on read in the buyer API |
| I-9 | `itemsSubtotalMinor = Σ lineTotalMinor`, `totalMinor = itemsSubtotalMinor + deliveryFeeMinor`, and each `lineTotalMinor = quantity × unitPriceMinor` | CHECK constraints |
| I-10 | `BatchTier.priceMinor ≤ mrpMinor`, and `targetCapitalMinor ≤ SellerProfile.maxBatchTargetMinor` at submit time | Validation at submit |
| I-11 | An unregistered-enrolled seller's batch has only zones inside `gstStateCode`, and the checkout rejects any address outside that state | Validation at submit and at checkout (§3.3) |
| I-12 | Money never comes from client input. Prices and totals are recomputed server-side from the tier rows, and the client's `confirmTotalMinor` must match (existing API principle) | Application |


---

## 10. Domain state machines (`packages/domain/src/state-machines.ts`)

Each machine follows the existing pattern, a `Record<State, readonly State[]>` plus an `assertXTransition()` that throws `InvalidStateTransitionError`. Guards (preconditions) live in `packages/application` use cases. Every transition writes `AuditLog` and `OutboxEvent` in the same transaction.

### 10.1 Seller verification (`SellerProfile.verificationStatus`)

```
NOT_STARTED → SUBMITTED → IN_REVIEW → VERIFIED | CHANGES_REQUESTED | REJECTED
CHANGES_REQUESTED → SUBMITTED
VERIFIED → SUSPENDED → VERIFIED | OFFBOARDED
VERIFIED → IN_REVIEW            (material change: legal name, GSTIN, entity type, signatory)
REJECTED → SUBMITTED            (only after 30 days, or when an admin re-opens)
```

### 10.2 Product

```
DRAFT → IN_REVIEW → APPROVED | CHANGES_REQUESTED | REJECTED
CHANGES_REQUESTED → IN_REVIEW
APPROVED → IN_REVIEW            (edit to compliance fields / label media; live batches keep their snapshot)
APPROVED → ARCHIVED             (only when no batch is in LIVE…SETTLED)
```

### 10.3 Batch

```
DRAFT ─submit→ IN_REVIEW ─approve→ APPROVED ─publish→ SCHEDULED ─opensAt→ LIVE
                   │  └─request changes→ CHANGES_REQUESTED ─resubmit→ IN_REVIEW
                   └─reject→ REJECTED (terminal)
APPROVED ─publish (opensAt ≤ now)→ LIVE
LIVE ⇄ PAUSED                         (new orders blocked; cutoff unchanged; cancellations allowed)
LIVE ─close-early (threshold met, 24h notice)→ CLOSING
LIVE | PAUSED | CLOSING ─cutoff / close-at evaluation→ FUNDED | FAILED
FUNDED ─seller confirms production start→ IN_PRODUCTION
IN_PRODUCTION ─manifest locked & first handover→ DISPATCHING
DISPATCHING ─all shipments handed over or refunded→ DISPATCHED
DISPATCHED ─all shipments terminal + return window over→ DELIVERED
DELIVERED ─holdback released, no open grievance/chargeback→ SETTLED (terminal)
FAILED ─auto→ REFUNDING
DRAFT | IN_REVIEW | CHANGES_REQUESTED | APPROVED | SCHEDULED → CANCELLED (terminal, no money)
LIVE | PAUSED | CLOSING | FUNDED | IN_PRODUCTION ─seller/admin cancel→ CANCELLED → REFUNDING
IN_PRODUCTION ─dispatchDeadlineAt passed without dispatch→ REFUNDING (admin confirm)
REFUNDING ─all refunds PROCESSED / PROCESSED_MANUALLY→ REFUNDED (terminal)
```

`RESERVE_THEN_PAY` batches only (D3(c) pilot fallback, §13.3):
```
LIVE | CLOSING ─cutoff, or early when reservedCapital ≥ 1.4 × target→ COLLECTING   (72-h payment window)
COLLECTING ─window closes→ FUNDED (paid capital ≥ target) | FAILED (seller refunds anyone who paid, ≤ 24 h start)
```
`FUNDED` with `advanceBps > 0` also opens the Tranche A request (PO evidence → maker-checker → release, §6.4). This is not a state change.

Guards: `publish` needs seller `VERIFIED`, linked account `ACTIVATED` (not needed for `RESERVE_THEN_PAY`), product `APPROVED`, and terms `PUBLISHED`. `FUNDED` needs `committedCapitalMinor ≥ targetCapitalMinor` after risk exclusions, no unreviewed `CONCENTRATION` signal, and no pending payments inside the 30-minute post-cutoff grace. `DISPATCHING → DISPATCHED` allows refunded pre-orders, which count as terminal.

### 10.4 Pre-order

```
PENDING_PAYMENT → CONFIRMED | PAYMENT_FAILED | EXPIRED
PAYMENT_FAILED → PENDING_PAYMENT          (retry within reservation window)
CONFIRMED → LOCKED                        (batch FUNDED)
CONFIRMED → REFUNDING                     (buyer cancel before close | batch FAILED | batch CANCELLED | fraud void)
LOCKED → SHIPPED → DELIVERED → COMPLETED  (return window over)
LOCKED → REFUNDING                        (seller cancel | delay opt-out | dispatch deadline missed)
SHIPPED → DELIVERY_EXCEPTION → SHIPPED (re-ship) | REFUNDING   (RTO / lost / damaged)
DELIVERED → REFUNDING                     (upheld damage/defect grievance; full or partial)
REFUNDING → REFUNDED | PARTIALLY_REFUNDED
EXPIRED → (terminal; a payment captured after expiry triggers an auto-refund, reason LATE_PAYMENT_CAPTURE)
# RESERVE_THEN_PAY only:
RESERVED → PAYMENT_REQUESTED (batch COLLECTING) → CONFIRMED (seller-collected payment recorded) | LAPSED (unpaid at window close)
RESERVED → CANCELLED_BY_BUYER (any time before the window; no money involved)
```

### 10.5 Payment, refund, payout, shipment, grievance

```
Payment:  CREATED → AUTHORIZED → CAPTURED → PARTIALLY_REFUNDED → REFUNDED
          CREATED|AUTHORIZED → FAILED ;  CAPTURED → DISPUTED → CAPTURED (won) | REFUNDED (lost)
Refund:   PENDING → PROCESSING → PROCESSED | FAILED ; FAILED → PROCESSING (retry ≤3, backoff)
          FAILED → MANUAL_REQUIRED → PROCESSED_MANUALLY        (buyer supplies VPA/bank; Finance pays)
Payout:   SCHEDULED → AWAITING_APPROVAL → APPROVED → RELEASING → RELEASED | FAILED
          FAILED → RELEASING ; SCHEDULED|AWAITING_APPROVAL → CANCELLED ; RELEASED → CLAWED_BACK
Shipment: PENDING → LABEL_CREATED → HANDED_OVER → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED
          IN_TRANSIT|OUT_FOR_DELIVERY → DELIVERY_FAILED → OUT_FOR_DELIVERY | RTO_IN_TRANSIT → RTO_DELIVERED
          any in-flight → LOST | DAMAGED
Grievance: OPEN → ACKNOWLEDGED → IN_PROGRESS ⇄ AWAITING_BUYER → RESOLVED → CLOSED ; any → ESCALATED → IN_PROGRESS
```

The old `CampaignState`, `QuoteState` and `OrderState` machines are deleted along with their tables. `apps/web/tests/workflow.test.ts` (which asserts campaign transitions) must be rewritten in the same PR.


---

## 11. API (NestJS `/v1`)

Conventions are kept from `api-specification.md` §1–3: envelope `{data, requestId}`, cursor pagination, `X-Organisation-Id` header for seller context (verified against `memberships` server-side, never trusted alone), and `Idempotency-Key` on every money or irreversible command (marked 🔑). Step-up auth is marked ⬆ (Agent 1 provides the guard; §15.1). Permission names are proposals for Agent 1's catalogue.

### 11.1 Seller organisation & KYB (`modules/sellers`)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/organisations` | authenticated, `phone_verified` | Creates the org, an OWNER membership and a `SellerProfile(NOT_STARTED)`. Body: `displayName, slug, legalEntityType, primaryCategoryId, stateCode` |
| GET | `/organisations/slug-availability?slug=` | authenticated | Reserved words, profanity and trademark deny-list |
| GET / PATCH | `/seller-profile` | `seller_profile:read` / `seller_profile:manage` | Legal details, addresses, support and grievance contacts. PATCH on a VERIFIED profile with material fields → `IN_REVIEW` |
| POST | `/seller-profile/checks/pan` · `/gstin` · `/cin` · `/udyam` · `/fssai` | `seller_profile:manage` | Synchronous provider call. Writes `KycCheck`. Rate-limited to 5/day/check type |
| POST | `/seller-profile/documents` | `seller_profile:manage` | Takes an `assetId` from an upload intent (purpose `KYB_DOC`, private bucket) |
| POST | `/seller-profile/submit` | `seller_profile:manage` + OWNER | Validates the checklist (§3.5) and opens a `ModerationCase(SELLER_KYB)` |
| GET | `/seller-profile/verification` | `seller_profile:read` | Checklist status, reviewer notes visible to the seller, capabilities matrix (§3.6) |
| POST | `/payout-accounts` 🔑⬆ | `payout_account:manage` (OWNER only) | Runs penny-drop + name match, then creates or updates the PA linked account. A changed account sets `coolingOffUntil` |
| GET | `/payout-accounts` | `finance:read` | Masked view |
| POST | `/agreements/:code/accept` | OWNER/ADMIN | Seller agreement and Rule-6 undertaking |

### 11.2 Catalogue (`modules/catalog`)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/categories` · `/categories/:slug/compliance-schema` | public | The schema drives the dynamic form (§4.3) |
| GET / POST | `/products` | `product:read` / `product:write` | |
| GET / PATCH | `/products/:productId` | `product:read` / `product:write` | |
| POST | `/products/:productId/submit` | `product:submit` | Opens a `ModerationCase(PRODUCT)` |
| POST | `/products/:productId/archive` | `product:write` | Guard: no active batch |
| POST / PATCH | `/products/:productId/variants` · `/variants/:variantId` | `product:write` | |
| POST | `/uploads` | `media:upload` | Body `{purpose, mimeType, sizeBytes, sha256}` → signed PUT URL (§4.6). Purposes: `PRODUCT_MEDIA`, `LABEL`, `KYB_DOC`, `POD`, `GRIEVANCE_EVIDENCE` |
| POST | `/uploads/:assetId/complete` | `media:upload` | Verifies size/hash, queues scan and image derivatives |
| POST / PATCH / DELETE | `/products/:productId/media` · `/media/:mediaId` | `product:write` | Role, alt text, order, `isRender` |

### 11.3 Batches (`modules/batches`)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/products/:productId/batches` | `batch:write` | Creates a DRAFT batch plus a DRAFT terms version |
| GET | `/batches` · `/batches/:batchId` | `batch:read` | |
| PATCH | `/batches/:batchId/terms` | `batch:write` | Edits the DRAFT terms version only: target, MOQ, max, dates, policies |
| PUT | `/batches/:batchId/tiers` · `/batches/:batchId/zones` | `batch:write` | Replaces the whole set on the DRAFT version |
| GET | `/batches/:batchId/preview` | `batch:read` | Canonical buyer-facing render + **net proceeds calculator** (§6.6) |
| POST | `/batches/:batchId/submit` | `batch:submit` | Validates I-10, I-11 and §5.2 and opens a `ModerationCase(BATCH_TERMS)` |
| POST | `/batches/:batchId/publish` 🔑 | `batch:publish` | APPROVED → SCHEDULED/LIVE. Freezes terms (checksum) |
| POST | `/batches/:batchId/pause` · `/resume` | `batch:manage` | |
| POST | `/batches/:batchId/close-early` 🔑 | `batch:manage` | Requires threshold met. Schedules `closeAt = now + 24h` and notifies buyers |
| POST | `/batches/:batchId/amendments` 🔑 | `batch:manage` | `CUTOFF_EXTENSION` (once, ≤14 days, LIVE only) or `DISPATCH_DELAY` (§5.6) |
| POST | `/batches/:batchId/cancel` 🔑⬆ | `batch:cancel` (OWNER) | Any non-terminal state. Paid pre-orders → REFUNDING |
| POST | `/batches/:batchId/production-started` | `batch:manage` | FUNDED → IN_PRODUCTION. Optional evidence assets |
| POST | `/batches/:batchId/updates` | `batch:manage` | Production update shown to buyers |
| GET | `/batches/:batchId/progress` | `batch:read` | Counters, by-tier, by-zone, by-channel (attribution aggregates, no PII) |
| GET | `/batches/:batchId/preorders` | `preorder:read` | Names and addresses **masked** until LOCKED; full after, with `preorder:read_pii` |

### 11.4 Dispatch & finance (seller)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/batches/:batchId/manifest` | `dispatch:manage` | Builds the DRAFT manifest (allowed from IN_PRODUCTION) |
| POST | `/manifests/:manifestId/lock` 🔑 | `dispatch:manage` | Freezes the order set and address snapshots |
| GET | `/manifests/:manifestId/export?format=csv\|pdf` | `dispatch:export` ⬆ | Async export → short-lived URL. Logged |
| POST | `/manifests/:manifestId/shipments:bulk` | `dispatch:manage` | CSV upload of `preorderNumber, carrier, awb, handedOverAt` |
| PATCH | `/shipments/:shipmentId` | `dispatch:manage` | Manual status, POD upload |
| GET | `/batches/:batchId/statement` | `finance:read` | Ledger summary, fees, TCS/TDS, payouts |
| GET | `/payouts` · `/platform-invoices` · `/tax-withholdings` | `finance:read` | |
| POST | `/batches/:batchId/advance-requests` 🔑 | `payout_account:manage` ⬆ (OWNER) | Tranche A request: supplier PO/proforma asset ids, supplier name + GSTIN, amount. Batch must be FUNDED with `advanceBps > 0` (§6.4) |
| POST | `/advance-requests/:id/spend-proof` | `payout_account:manage` | Supplier receipt within 5 business days of release, or `riskHold` freezes Tranche B |
| GET | `/grievances` · POST `/grievances/:id/responses` | `grievance:respond` | Seller-side responses |

### 11.5 Buyer and public (`modules/storefront`, `modules/checkout`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/public/batches?category=&status=live&cursor=` | none | Discovery |
| GET | `/public/brands/:orgSlug` · `/public/brands/:orgSlug/products/:productSlug` | none | Seller disclosures, active batch, past batches |
| GET | `/public/b/:publicCode` | none | Share-code resolution (Agent 3 share links) |
| GET | `/public/batches/:batchId/serviceability?pincode=` | none | Zone match + delivery fee + estimated delivery window |
| GET / POST / PATCH / DELETE | `/me/addresses` | buyer | |
| POST | `/checkout/preorders` 🔑 | buyer, `phone_verified` | Body `{batchId, termsVersionId, items[{tierId, qty}], addressId, confirmTotalMinor, attribution}`. Reserves units (15 min) and returns `{preorder, providerCheckout}` |
| POST | `/checkout/preorders/:id/payment-callback` | buyer | Client-side signature check, **advisory only**. The webhook is the source of truth |
| GET | `/me/preorders` · `/me/preorders/:id` | buyer (owner) | Status timeline, refund ARN, tracking, invoice link |
| POST | `/me/preorders/:id/cancel` 🔑 | buyer (owner) | Only while CONFIRMED and the batch is LIVE/PAUSED/CLOSING before `closeAt` |
| POST | `/me/preorders/:id/amendment-response` | buyer (owner) | `CONTINUE` or `REFUND` for a delay/extension |
| POST | `/me/preorders/:id/confirm-delivery` | buyer (owner) | |
| POST | `/me/grievances` | buyer | Returns a ticket number immediately (CP E-Com Rules, §8.3) |
| GET | `/me/preorders/:id/documents` | buyer (owner) | Receipt, invoice, refund voucher |
| POST / DELETE | `/public/batches/:batchId/interest` · `/public/products/:productId/interest` | buyer or anonymous + contact (rate-limited, A1 consent) | Plan 03 G5 "notify me". Creates a `BatchInterest`. Never affects progress |
| POST | `/me/preorders/:id/review` | buyer (owner), pre-order COMPLETED | Phase 2 (Plan 03 G21). Separate `publishConsent`. Goes to the moderation queue |
| GET | `/public/brands/:orgSlug/track-record` | none | `seller_track_record` view: funded, delivered, on-time count, verified badges (Plan 03 G4/G11) |

### 11.6 Admin (`modules/admin`, platform roles from Agent 1)

| Method | Path | Platform permission |
|---|---|---|
| GET | `/admin/queues/:queue` (`seller-kyb`, `products`, `batch-terms`, `media`, `risk`, `grievances`, `refund-failures`, `payout-approvals`, `chargebacks`) | per queue |
| POST | `/admin/moderation/cases/:caseId/assign` · `/decision` (existing `moderationDecisionSchema` + `checklist`) | `admin.moderation:decide` |
| POST | `/admin/organisations/:orgId/suspend` · `/reinstate` · `/tier` ⬆ | `admin.seller:manage` |
| POST | `/admin/batches/:batchId/force-fail` · `/force-cancel` · `/risk-hold` ⬆ 🔑 | `admin.batch:intervene` |
| POST | `/admin/preorders/:id/void` 🔑 | `admin.risk:decide` |
| POST | `/admin/refunds/:id/retry` · `/manual-complete` ⬆ 🔑 | `admin.refund:execute` (FINANCE) |
| POST | `/admin/payouts/:id/approve` ⬆ 🔑 | `admin.payout:approve` (FINANCE; approver ≠ requester) |
| GET | `/admin/reconciliation/daily?date=` · `/admin/ledger/batches/:id` | `admin.finance:read` |
| GET / POST | `/admin/categories` · `/admin/prohibited-terms` | `admin.catalog:manage` |
| GET | `/admin/audit-logs` | `admin.audit:read` |

### 11.7 Webhooks and workers

| Endpoint | Events consumed | Handling |
|---|---|---|
| POST `/webhooks/payments/:provider` | payment authorized/captured/failed, refund processed/failed, transfer processed/settled/failed, settlement processed, dispute created/won/lost, linked-account status | Verify the HMAC on `rawBody`, insert `PaymentEvent` (unique on provider event id, 200 even on duplicate), enqueue `payments.process-event`. Handlers are idempotent and order-tolerant (fetch the latest state from the provider API when an event arrives out of order) |
| POST `/webhooks/logistics/:provider` | tracking updates | `ShipmentEvent` insert → shipment state machine |
| POST `/webhooks/kyc/:provider` | async verification results | `KycCheck` update |

| BullMQ queue (new) | Job | Trigger |
|---|---|---|
| `batch-lifecycle` | `open-batch`, `evaluate-close` (at `closeAt`/`cutoffAt` + 30 min grace), `cutoff-reminder` (T-48h, T-6h), `dispatch-deadline-check` | Delayed jobs at publish, plus a 5-minute safety sweep (`status IN (LIVE,PAUSED,CLOSING) AND close_at <= now()`) |
| `reservation-expiry` | Release `reservedUnits` for expired PENDING_PAYMENT | Every minute |
| `refunds` | `refund-preorder` (rate-limited fan-out per batch), `retry-failed-refund` | Batch FAILED/CANCELLED, buyer cancel, grievance |
| `releases` | `release-transfer-hold`, `holdback-release` | Payout APPROVED |
| `payment-reconciliation` (exists) | Pull PA settlements, transfers and fees → `GATEWAY_FEE` journals → I-2 check | Daily 06:00 IST |
| `kyc` | Async checks, licence expiry reminders (FSSAI `validUntil` − 30 days) | |
| `notification-dispatch` (exists) | Consumes outbox events → email/SMS/WhatsApp (Agent 3 owns content) | |


---

## 12. UI mapping, admin screens and contracts

### 12.1 `apps/web` route mapping

| Existing route | Today (mock) | Verdict | New route & purpose |
|---|---|---|---|
| `(workspace)/workspace` | Org picker | Keep | Org picker, plus "Create seller company" |
| `workspace/[orgSlug]` | Overview | Keep, rewire | Verification checklist (§3.5), live batch progress, tasks due (manifest, delay responses, grievances) |
| `workspace/[orgSlug]/projects` | "Product SKUs" list of projects | **Rename** | `workspace/[orgSlug]/products` |
| `workspace/[orgSlug]/projects/[projectId]` | Project detail | **Rename** | `products/[productId]`: tabs for details, variants, media, compliance, batches |
| `campaigns/new` | Batch draft wizard (objective/recruitment fields) | **Replace** | `products/[productId]/batches/new` (wizard steps: target & MOQ → tiers → zones → dates & policies → review) |
| `campaigns/[campaignId]/editor` | Question builder "Experiment canvas" | **Remove** | Superseded by the tiers step. Delete the experiment components |
| `campaigns/[campaignId]/audience` | "Dispatch Zones" with audience rules | **Replace** | `batches/[batchId]/zones` (state/pincode-prefix zones, delivery fee, live serviceability tester) |
| `campaigns/[campaignId]/budget` | Assets + escrow & credit breakdown + submit | **Split** | Media → product media tab. Breakdown → `batches/[batchId]/review` (terms preview, net-proceeds calculator, submit) |
| `campaigns/[campaignId]/status` | Lifecycle + pause/resume/close | Keep, rename | `batches/[batchId]`: state timeline, controls, amendments, updates, cancel |
| `campaigns/[campaignId]/analytics` | Funding progress | Keep, rename | `batches/[batchId]/progress`: funding, by tier/zone/channel |
| (none) | | New | `batches/[batchId]/orders` (masked until LOCKED), `batches/[batchId]/dispatch` (manifest, bulk AWB upload, shipment states), `batches/[batchId]/statement` |
| `workspace/[orgSlug]/reports` | "Batch Ledgers" (research reports) | **Replace** | `workspace/[orgSlug]/finance`: statements, payouts, platform invoices, TCS/TDS certificates |
| `workspace/[orgSlug]/billing` | "Escrow & Credits" (credit packs, GST invoices) | **Merge** | Into `/finance`. Credits removed. A listing-fee payment (if D-3) is paid here |
| `workspace/[orgSlug]/team` | Team | Keep | `settings/team`, plus new `settings/company` (KYB), `settings/payouts`, `settings/compliance` (licences), `settings/support` (grievance contact) |
| `(respondent)/studies` | "Pre-orders" list | **Rename group to `(buyer)`** | `/discover` (live batches, category filters). Public, SSR |
| `(respondent)/studies/[studyId]` | Batch detail | **Replace** | `/brands/[orgSlug]/[productSlug]` (canonical, SEO, active batch + disclosures). `/b/[publicCode]` short link → 308 to canonical, preserving `?ref` |
| `(respondent)/participate/[studyId]` | Survey runner as checkout | **Replace** | `/checkout/[batchId]` (tier qty → address & serviceability → review terms vX.Y → pay) |
| `(respondent)/rewards` | "Escrow & Dispatch" + incentives | **Replace** | `/orders`, `/orders/[preorderId]` (timeline, refund ARN, tracking, documents, cancel, delay response, grievance) |
| `(respondent)/profile` | Dispatch profile | Split | `/account/addresses` (Agent 2). Identity and profile belong to Agent 1 |
| `(auth)/onboarding` | Buyer/seller onboarding with org fields | Keep (Agent 1 shell) | The seller branch posts to `POST /organisations`, then redirects to `settings/company` |
| `(marketing)/*` | Copy | Copy only (Agent 3) | Category list must match §4.1. Remove "Hardware & Kits" and "Wholesale & B2B" from MVP claims, or label them "coming soon" |

`lib/mock-service.ts` and `lib/demo-types.ts` are deleted once `packages/api-client` covers these endpoints. `tests/smoke.spec.ts` routes (`/studies/study-millet-60g`, `/workspace/kora-foods-lab`) must be updated in the same PRs.

### 12.2 `apps/admin` screens

| Screen | Replaces (in `admin-console.tsx`) | Content |
|---|---|---|
| Seller KYB queue | "Batch underwriting" (partly) | KycCheck results, documents, name-match scores, licence validity, decision + checklist, SLA timer |
| Listing (product) queue | (new) | Compliance fields vs label images side by side, claims flags, prohibited-term hits |
| Batch terms queue | "Batch underwriting" | Target math, MOQ evidence, timeline plausibility, zones vs GST mode, net-proceeds preview, seller tier caps |
| Risk queue | "Order fraud & risk" | Signals by batch, concentration chart, hold/void actions |
| Grievances | (new) | Ticket SLA (48 h ack, 1 month resolve), seller responses, refund action |
| Finance: refunds | "Escrow & dispatch reconciliation" | Failed refunds, manual completion |
| Finance: releases | same | Payout approvals (maker-checker, step-up), holdbacks |
| Finance: reconciliation | same | Daily I-2 diff, PA settlement report import status |
| Chargebacks | (new) | Respond-by timers, evidence pack builder |
| Categories & policy | "Policy & feature flags" | Category enablement, compliance schema versions, prohibited list |
| Audit | "Immutable audit trail" | Existing |

### 12.3 `packages/contracts` modules

New: `sellers` (profile, checks, payout account, verification checklist), `catalog` (category, product, variant, media, upload intent, compliance schemas per category), `batches` (terms, tier, zone, amendment, progress DTO, public batch DTO), `checkout` (create pre-order, confirm total), `preorders`, `addresses`, `payments` (rewrite: provider checkout payload, payment status), `refunds`, `payouts`, `dispatch` (manifest, shipment, bulk CSV row), `grievances`, `admin` (extend decision with checklist), `events` (new outbox types, §14.2). Retire `campaigns`, `experiments`, `audience`, `respondents`, `responses`, `reports`, `pricing` (estimate/quote), `orders`. Add `nonNegativeMoneyMinorSchema`, `bpsSchema` (0–10000), `pincodeSchema` (`/^[1-9][0-9]{5}$/`), `gstinSchema` (15-char pattern + checksum), `panSchema` (`/^[A-Z]{5}[0-9]{4}[A-Z]$/`), `ifscSchema` (`/^[A-Z]{4}0[A-Z0-9]{6}$/`), `fssaiSchema` (14 digits).

### 12.4 Other packages

- `packages/domain`: new state machines (§10). In `Money`: `percentBps(bps, rounding)`, `allocate(weights[])` (largest-remainder, so the sum is preserved), `extractInclusiveTax(rateBps)`. Add a `BatchFunding` pure function, `evaluate(terms, counters, signals) → FUNDED | FAILED | NEEDS_REVIEW`, and a `NetProceeds` calculator shared by the API and the UI preview.
- `packages/application`: use cases `CreateSellerOrganisation`, `SubmitKyb`, `VerifyPayoutAccount`, `SubmitProduct`, `SubmitBatch`, `PublishBatch`, `CreatePreorder`, `HandlePaymentCaptured`, `CancelPreorder`, `EvaluateBatchClose`, `RefundPreorder`, `LockManifest`, `RecordShipment`, `RequestRelease`, `ApproveRelease`. New ports: `PaymentProviderPort` (createCheckout, createTransfer(onHold), releaseHold, refund(reverseTransfers), fetchPayment, fetchSettlements), `KycProviderPort`, `LogisticsProviderPort`, plus the existing `StoragePort`.
- `packages/email`: rename keys `campaign_approved` → `batch_approved`, `study_invitation` → `batch_live`, `report_ready` → `batch_statement_ready`. Add `preorder_confirmed`, `batch_funded`, `batch_failed_refund`, `refund_processed`, `batch_delay_notice`, `shipment_dispatched`, `grievance_ack`.
- `packages/feature-flags`: replace research flags with `preorders_enabled`, `category_<slug>_enabled`, `logistics_shiprocket_enabled`, `production_advance_enabled`, `upi_block_mandate_enabled`.
- `packages/analytics`: Agent 3 owns the taxonomy. The events this module emits are in §14.2.


---

## 13. Ordered implementation plan

Pre-requisites from Agent 1: the real JWT + membership guard, the permission catalogue additions, step-up, the RLS/Data-API lockdown, Cloud Run + Redis + secrets, and CI. Each milestone ends with a demo and merged tests. No milestone touches live money until M4's gate.

### 13.1 Milestones

| # | Milestone | Tasks | Acceptance criteria | Tests |
|---|---|---|---|---|
| **M0** | Schema & contracts reset | (1) Squash migration (D-13) with §9.2 models and retire §9.3 tables. (2) Immutability triggers, ledger zero-sum trigger, CHECKs I-5/I-9. (3) `packages/domain`: Money bps/allocate/inclusive-tax, state machines §10, `BatchFunding`, `NetProceeds`. (4) Contracts modules §12.3. (5) Delete research use cases/controllers; keep health | `prisma validate` passes. `deps:check` passes. Domain has 100 % branch coverage on state machines. Ledger trigger rejects an unbalanced journal | Unit (Vitest) for every transition, valid and invalid. Property tests (fast-check): `allocate` preserves sum; inclusive-tax extraction round-trips; NetProceeds never negative. SQL tests for triggers |
| **M1** | Seller onboarding & KYB | `POST /organisations`, seller-profile CRUD, KYC adapter (Setu sandbox) + `KycCheck` log, document uploads (private bucket), payout account + penny-drop, PA linked-account creation (test mode), agreements, submit → admin KYB queue + decision | A seller can go NOT_STARTED → VERIFIED in staging with sandbox checks. Name-mismatch routes to manual review. Unregistered-enrolled sellers are stored with home state. Every check is append-only and redacted | API integration tests against Postgres (Supabase local/Testcontainers). Tenant-isolation tests (`test-utils`): another org's member gets 404. Contract tests for KYC adapter with recorded fixtures. Playwright: onboarding happy path + changes-requested loop |
| **M2** | Catalogue & listing moderation | Categories seed + compliance JSON-schemas (§4.3), product/variant CRUD, upload intents (R2 public/media, Supabase private), scan + derivatives job, product submit → admin listing queue | Food product cannot be submitted without FSSAI licence, label media and all LM fields. Rejected media never appear publicly. Approved product edit to a compliance field returns it to IN_REVIEW | Schema-validation unit tests per category. Upload size/mime/hash enforcement tests. Playwright: create → submit → request changes → approve |
| **M3** | Batches, terms & public pages | Batch draft wizard, tiers/zones, preview + net-proceeds, submit → batch queue, publish (checksum), SCHEDULED/LIVE jobs, public brand/product/batch pages (ISR ≤ 600 s, Plan 01 §10.1), `/b/:code`, serviceability API, pincode seed, `BatchInterest` + `batch.opened` notify, progress-visibility rule (`progressPublicAt`) | Published terms are immutable (DB rejects UPDATE). The buyer page renders every §4.4 disclosure from the snapshot. Unregistered seller cannot add an out-of-state zone. Pincode outside zones → not deliverable | Snapshot/checksum tests (canonical JSON stable across key order). Validation matrix tests (§5.2). Visual regression of buyer page. Load test public page (p95 < 300 ms cached) |
| **M4** | Checkout, payments, escrow ledger, refunds (**PA test mode**) | PaymentProviderPort adapter (§6), `POST /checkout/preorders` with reservation, webhook inbox + processor, transfer-on-hold creation, ledger journals, buyer cancel, close evaluator + grace, auto-refund fan-out, refund failure → retry → manual queue, reconciliation job (I-2), reservation expiry | **Gate to live money:** in staging, 500 simulated pre-orders across 3 tiers reach FUNDED and a second batch FAILS and refunds 100 % with zero I-2 diff. Duplicate/out-of-order webhooks cause no double counting. A capture after expiry is auto-refunded. The 100th concurrent checkout at `maxUnits` gets a clean "sold out" | Webhook replay tests (each event × duplicate × reordered). Concurrency test: 200 parallel checkouts vs cap 150 → exactly 150 confirmed. Ledger property test: random event sequences keep I-1/I-2. Chaos test: kill worker mid-refund-fan-out and resume idempotently. Playwright with PA test cards/UPI |
| **M5** | Funded → dispatch → release → invoices | Lock + PII unmask, production updates, amendments + buyer responses, manifest + zone packing breakdown + CSV export, bulk AWB upload, shipment states, delivery confirmation, release request → maker-checker approval → hold release, holdback release job, seller invoices (on behalf), platform commission invoices, TCS/TDS computation + monthly statements | A FUNDED batch can be dispatched and SETTLED end-to-end in staging. Release blocked until DISPATCHING + approvals (I-6). Invoices numbered gap-free per seller series. TCS/TDS figures match the CA-approved worked example (§6.6) | Unit tests on invoice tax split (CGST/SGST vs IGST by place of supply). Golden-file tests for manifest CSV/PDF. Maker-checker tests (same user cannot approve). E2E: full happy path; delay amendment with mixed buyer responses |
| **M6** | Trust & safety, grievances, chargebacks | Risk signal engine (§8.2), checkout blocks, risk queue, concentration gate on FUNDED, grievance tickets + SLA timers, seller responses, chargeback webhooks + evidence pack | Seller member cannot buy own batch. HELD pre-orders don't count toward capital. Grievance ack SLA breach alerts fire. Chargeback evidence pack generated within 1 min | Rule unit tests with fixtures. Simulation: self-funding ring of 6 accounts → batch held for review. SLA timer tests with fake clock |
| **M7** | Pilot launch (live money) | Live PA keys, live KYC, 3–5 hand-picked sellers, shelf-stable food plus up to 2 apparel slots (joint pilot scope, §4.1 and Plan 03), ops runbooks (refund failures, reconciliation, non-delivery) | 3 batches closed (≥ 1 funded and delivered) with zero unexplained ledger diff and all refunds processed within PA timelines | Daily reconciliation review. Incident drills |

### 13.2 MVP vs later

| MVP (M0–M7) | Phase 2 | Phase 3+ |
|---|---|---|
| Pilot: shelf-stable packaged food & beverage + ≤ 2 apparel slots; beta adds home non-electrical | — | Personal care (≥ Q2 2027, licence verification). Hardware kits (BIS) and B2B not before 2028 |
| Pack-size tiers | Time-based early-bird slabs, seller-funded coupons | Subscriptions for Batch #2 |
| Manual dispatch (AWB upload) | Shiprocket via seller's account; courier serviceability at checkout | Platform-managed logistics |
| Joint release: NEW ≤ 30/60/10, ESTABLISHED ≤ 50/40/10, Tranche A against a verified PO (D-2, D-4) | Advance size tuned by track record. Trustee escrow for direct supplier payment | Supplier linked accounts, if a PA allows it **[VERIFY]** |
| Upfront capture via PA, hold via settlement-on-hold transfers | UPI block (Reserve Pay / OTM, §6.2; Plan 03 D3(b)) behind `upi_reserve_pay_enabled` for tickets ≤ ₹10,000 and windows ≤ 83 days | Trustee escrow (if volumes or the lawyer require it) |
| Manual sanctions/adverse check | KYC vendor screening | Seller credit scoring |
| Email + SMS transactional | WhatsApp (Agent 3) | — |
| Interest list (`BatchInterest`, G5), Founding Maker fee credits, verification badges + track record (G4/G11), buyer display consent | Seller-referral fee credits (G9), reviews of delivered pre-orders (G21), admin featuring (G24) | Discovery ranking + "Sponsored" slots (G15/G27), collab batches, gift pre-orders |


### 13.3 Pilot critical path (round 2; joint with Plan 03 §7)

Plan 03 §7.1 wants a concierge pilot with live money in week 5 (1–7 Feb 2027): admin-created batches, phone-OTP checkout, hold + auto-refund, attribution and consent, with E2 alone on this scope from 4 Jan. **Neither payment mode is reachable by week 5 with one engineer.** The numbers below show why and give the earliest realistic dates.

**Engineer-days per milestone** (one engineer who knows the stack; API + web/admin UI; excludes Plan 01's platform work and Plan 03's E1 items):

| Milestone | Full plan | Pilot cut, held money | What the pilot cut keeps (everything else is manual or deferred) | Pilot cut, D3(c) |
|---|---:|---:|---|---:|
| M0 Schema & domain | 8 | 5 | Org/seller profile, product/variant, batch/terms/tier/zone, pre-order, payment/refund/transfer, ledger, payout, outbox. State machines for batch, pre-order, payment and refund. Money ops. Immutability and ledger triggers | 4 |
| M1 Sellers & KYB | 10 | 2 | No self-serve KYB. Admin creates the org and records manual checks (PAN, GSTIN, FSSAI on government portals). The PA linked account is created in the PA dashboard and its id pasted; the PA's penny test verifies the bank | 1.5 |
| M2 Catalogue | 10 | 3 | Admin product form with food + apparel compliance schemas (§4.3). R2 upload + Cloudflare loader. Founder reviews listings (no queue) | 3 |
| M3 Batches & public pages | 12 | 6 | Admin batch form, terms snapshot + checksum, publish, public page with every §4.4 disclosure, `/b/:code`, state-level zones, server progress counters + visibility rule, `BatchInterest` API | 6 |
| M4 Checkout, payments, refunds | 15 | 11 | Reservation checkout (Plan 01 phone OTP), Route order with on-hold Tranches A/B/C, webhook inbox, ledger journals, buyer cancel, close evaluator + grace, refund fan-out, manual refund queue, daily reconciliation report | 6 (reservation → 72-h window → record seller-collected payment → refund obligations) |
| M5 Funded → dispatch → release | 14 | 6 | Lock, PO evidence + maker-checker Tranche A, admin-triggered delay amendment with a buyer response link, manifest CSV, AWB CSV upload, Tranche B with TCS/TDS reversal (no fee at 0 %), holdback job, TCS/TDS SQL export for the CA. Sellers issue their own invoices | 3 (lock, manifest, AWB) |
| M6 Trust & safety | 9 | 3 | Block seller-member purchases, flag duplicate phones and instruments for admin, concentration report at close, grievance form → ticket + SLA timers. Chargebacks handled in the PA dashboard | 2 |
| M7 Launch | 3 | 2 | Live keys, ₹1 test batch fill → refund → reconcile (Plan 03's payment gate), runbooks, drills | 1 |
| **Base** | **81** | **38** | | **26.5** |
| **+20 % contingency** | **≈ 97** | **≈ 45** | | **≈ 32** |

Also on the critical path: Plan 01's pilot platform cut. By my reading of its §13 this is ≈ 35–40 engineer-days: T1–T5 hosting, T7–T10 schema/guards/SMS hook, the phone-OTP part of T12, T16 admin auth (admin-created batches need staff login + TOTP), and the consent part of T17. **Agent 1 owns that number.** Plan 03 §7.2 staffs only E1 (growth) and E2 (this scope), so nobody is assigned to it (D-16).

**External lead times** (estimates unless sourced; all start in week 0, 28 Dec–3 Jan):

| Item | Lead time | Needed by | Note |
|---|---|---|---|
| Razorpay account + **Route with holds** | Use-case approval 5–7 business days [S-R1]; account KYC days–2 weeks **[UNVERIFIED]** | **Fri 22 Jan** (decision point) | > ₹40 lakh turnover gate [S-R1]. A new entity will likely be refused. Apply anyway |
| PayU split / Cashfree Easy Split (parallel applications) | 1–3 weeks **[UNVERIFIED]** | 22 Jan | PayU partial release and hold limit undocumented (§6.4) |
| Trustee escrow | 3–6 weeks (trustee agreement + bank escrow account) **[UNVERIFIED]** | Public beta (March), not the pilot | Only path that pays suppliers directly |
| Seller linked accounts / KYC vendor | Penny test per seller ≈ same day **[UNVERIFIED]**. Vendor contract 1–2 weeks **[UNVERIFIED]** | Each Founding Maker before publish. Vendor not needed for the pilot | Manual checks for ≤ 10 sellers |
| Lawyer: buyer terms, seller agreement, release-policy + Buyer Protection wording, refund sentence, PA settlement clause, FSSAI question | Engage week 0; 2–3 weeks to sign-off (estimate) | **Fri 5 Feb** | Plan 03 D14 says "by week 8". That is too late for live money; the pilot subset is needed by week 6 |
| CA: GST registration as ECO, TAN, TCS/TDS treatment, invoice formats | GST 7–30 days **[UNVERIFIED]**; TAN 1–2 weeks **[UNVERIFIED]** | Before the first Tranche B payout (≈ mid-March), not before taking payments | |
| CP E-Com (Amendment) Rules 2026 (in force 1 Jan 2027): grievance + nodal officers, NCH convergence, dark-pattern self-audit certificate; disclosure blocks (in M3 cut) | Officers: immediate. NCH: unknown **[UNVERIFIED]**. Self-audit: ~3 days + lawyer review | Before any public batch page, including interest lists | [S-C3] |
| FSSAI Central licence for HunchLabs (only if counsel says it is required, §4.4) | 30–60 days **[UNVERIFIED]** | Before food listings | **Top schedule risk.** If required and no interim view, open with the apparel slots |
| DLT (Plan 01 F-0) | 1–2 weeks | Payment gate (phone-OTP checkout) | Plan 01 §3.2 |

**Earliest realistic dates (working days from Mon 4 Jan 2027; 26 Jan is a holiday):**

| Scenario | Code-complete | Payment gate (₹1 batch) | First live batch | Conditions |
|---|---|---|---|---|
| **A. Held money, 2 engineers on this scope** | Mon 8 Feb | 9–11 Feb | **Mon 15 Feb 2027** (Plan 03 week 7) | Written PA hold confirmation by 22 Jan. Plan 01 platform cut staffed in parallel. Lawyer sign-off by 5 Feb. Officers + self-audit by 12 Feb |
| B. Held money, E2 alone (Plan 03's staffing) | ≈ Mon 8 Mar | ≈ 9–11 Mar | ≈ Mon 15 Mar 2027 | Same, and it collides with Holi (22–23 Mar) dispatches |
| C. D3(c) reservations, 2 engineers | ≈ Mon 25 Jan | n/a (no PA) | Reservations open **Mon 1 Feb** (week 5). First money moves (seller-collected) after a ~3-week window ≈ 22–26 Feb | Lawyer sign-off on reservation terms by 29 Jan |
| D. D3(c) reservations, E2 alone | ≈ Wed 17 Feb | n/a | Reservations ≈ Mon 22 Feb | — |

**Joint recommendation (D-15, D-16):**
- Staff a second engineer on this scope from 4 Jan, or lend E1 for ~20 days, and staff Plan 01's platform cut.
- Target **Mon 15 Feb 2027** for the first held-money batches: go/no-go Fri 12 Feb, two weeks after Plan 03's week 5.
- Keep Founding Makers warm in weeks 4–6 with interest lists (G5, no money).
- If no written hold approval by **22 Jan**, switch the remaining M4 work to D3(c) and open reservations on 15 Feb with the same team.
- Move to held money for public beta as soon as any PA (or the trustee) confirms.

**D3(c) evaluation: free reservation now, payment when the goal is met, no money held.**

| Aspect | Assessment |
|---|---|
| Who collects | Only viable form: **the seller collects** through its own PG payment link or UPI, as merchant of record. HunchLabs collecting through a plain PG would pool sellers' money in HunchLabs' account, which the PA rules forbid (13(f) [S-P1]). Route without holds needs the same Route approval that is the blocker |
| Deposit posture | Before the goal: no money, so no advance and no deposit question. After the goal: an advance for goods with production committed. Company sellers: 365-day exclusion [S-P8]. BUDS: excluded unless a refund falls due and is unpaid for 15 days [S-P9]. Risk shifts to the seller and is short (payment → dispatch ≤ ~50 days). **[LAWYER]** to confirm the reservation is non-binding with no consideration |
| Conversion loss | Plan 03 estimates only 50–70 % of reservations pay **(estimate, unsourced)**. So a batch needs ≈ 1.4–2.0× its goal in reservations. Some batches will "meet the goal" on reservations and then fail on payment, which disappoints the buyers who paid. Reminders: 3 in the 72-h window. The trust story is weaker ("you pay the maker directly"): expect a further, unquantified drop |
| Buyer protection | HunchLabs cannot hold back tranches: the seller has 100 % from payment to delivery. **No platform Buyer Protection promise in D3(c)** (the reserve can't carry 100 % exposure). Mitigations: hand-picked Founding Makers only, ₹1.5 lakh cap, ≤ 10 batches, seller refund obligations tracked with 24 h / 15-day deadlines (`RefundObligation`) |
| Tax | No TCS: HunchLabs doesn't collect the consideration (s.52 [S-T9]). E-commerce TDS may still apply, because the old s.194-O deemed direct payments to be made by the ECO; check this under s.393 **[CA, secondary]**. Individual sellers with ≤ ₹5 lakh gross and PAN are exempt [S-T11]. For others, recover the TDS by invoice |
| Fee | Invoiced to the seller after dispatch. Moot for Founding Makers at 0 % |
| Model changes | `Batch.paymentMode = RESERVE_THEN_PAY`, `reservedCapitalMinor`, `paymentWindowEndsAt`. State `COLLECTING`. Pre-order states `RESERVED → PAYMENT_REQUESTED → CONFIRMED / LAPSED`. `ExternalPayment` (memo only, no ledger liability). `RefundObligation`. Reservation terms in the snapshot. Progress shows "reserved (not paid)" separately and never on the funding bar (§14.3-4) (§9.2, §10.3, §10.4) |
| Verdict | Acceptable as a **time-boxed pilot fallback** for ≤ 10 Founding Makers. Not acceptable for public beta: it breaks the core promise ("money held until the goal is met") and Plan 03's trust story §3.3 |

---

## 14. Contract for other modules (hooks for Agent 3 and Agent 1)

### 14.1 Stable entities and identifiers growth features may reference

| Entity | Public identifier | Safe to expose publicly | Notes for growth features |
|---|---|---|---|
| Organisation (brand) | `slug` (locked after the first LIVE batch) | displayName, slug, city/state, verification badges (KYB, bank, GSTIN, FSSAI: only when VERIFIED), track record (`seller_track_record`) | Brand/maker pages `/brands/:orgSlug` (Plan 03 G11) |
| Product | `orgSlug/productSlug` | title, media, category, disclosures | SEO pages |
| Batch | `publicCode` (8 chars, never reused; Plan 03 calls it `batchSlug`) + `id` | status, progress %, committed units/capital, `cutoffAt`, estimated dispatch, buyer count, release-policy sentence. Progress and counts are public once ≥ 10 % or ≥ 10 buyers, and stay public after that (Plan 03 D11). Before then: "Just opened" | Share links `/b/:publicCode?ch=…&ref=…`. OG image cache ≤ 10 min, invalidated on `batch.progress_milestone`. `BatchInterest` ("notify me") keyed on `batchId` or `productId` |
| Preorder | `number` (buyer-visible) | never public, except "first initial + city" in the ticker when `publicDisplayConsent` (Plan 03 G4) | Referral attribution is written into `Preorder.attribution` at checkout |
| SellerFeeCredit | id | no | Founding Maker and seller-referral waivers (Plan 03 G9). Referral credit for the referrer is granted when the referee's first batch reaches **DISPATCHED**, not FUNDED, so self-funded fake sellers earn nothing |
| User | internal id only | none | |

### 14.2 Outbox events emitted (`packages/contracts/src/events`)

Payloads carry ids and amounts, never PII. Consumers must be idempotent on `eventId`.

| Event | When | Key payload fields |
|---|---|---|
| `seller.organisation_created` | Org created | organisationId, legalEntityType, primaryCategoryId |
| `seller.kyb_submitted` / `seller.verified` / `seller.verification_changes_requested` / `seller.suspended` | KYB transitions | organisationId |
| `seller.payout_account_verified` | Penny-drop passed | organisationId |
| `product.submitted` / `product.approved` / `product.rejected` | Moderation | productId, organisationId |
| `batch.submitted` / `batch.approved` / `batch.changes_requested` / `batch.rejected` | Moderation | batchId |
| `batch.published` | SCHEDULED/LIVE | batchId, productId, opensAt, cutoffAt, targetCapitalMinor, publicCode |
| `batch.opened` | LIVE | batchId |
| `batch.progress_milestone` | committed crosses 25/50/75/90/100 % | batchId, pct, committedCapitalMinor |
| `batch.threshold_reached` | first time ≥ target | batchId |
| `batch.cutoff_approaching` | T-48h, T-6h | batchId, cutoffAt, pct |
| `batch.close_scheduled` | early close requested | batchId, closeAt |
| `batch.funded` / `batch.failed` / `batch.cancelled` | close evaluation / cancel | batchId, committedCapitalMinor, preorderCount |
| `batch.production_started` / `batch.update_posted` / `batch.delay_proposed` | lifecycle | batchId, (newEstDispatchBy) |
| `batch.dispatch_started` / `batch.dispatched` / `batch.delivered` / `batch.settled` | lifecycle | batchId |
| `preorder.created` | PENDING_PAYMENT | preorderId, batchId, totalMinor, attribution |
| `preorder.confirmed` | payment captured | preorderId, batchId, buyerUserId, itemsSubtotalMinor, units, attribution, isFirstPreorderForBuyer |
| `preorder.cancelled` | buyer cancel | preorderId, batchId |
| `preorder.refund_initiated` / `preorder.refunded` / `preorder.refund_failed` | refund lifecycle | preorderId, amountMinor, reason |
| `preorder.shipped` / `preorder.delivered` / `preorder.completed` | fulfilment | preorderId, carrier |
| `preorder.amendment_response_due` | delay/extension | preorderId, dueAt |
| `grievance.opened` / `grievance.resolved` | support | ticketNumber, category |
| `payout.released` | release done | batchId, netMinor |

### 14.3 Rules growth features must respect (requirements on Agent 3)

1. **No incentive may be paid for placing a pre-order before the batch is funded.** Cashback, wallet credit or referral cash for a pre-order manufactures demand and lets anyone fund batches at a discount. Referral rewards may only be granted on `preorder.completed` (delivered, past the return window), and never from escrowed funds.
2. **Discounts and coupons** (if Agent 3 needs them) are seller-funded price reductions, applied server-side and snapshotted in `PreorderItem.unitPriceMinor`. Committed capital counts the amount actually paid. A platform-funded discount would make HunchLabs a payer into escrow, so it is excluded until Finance and the lawyer review it.
3. **Progress displays** must use server counters only. No fake "X people viewing", no countdowns other than the real `closeAt`, no "only N left" unless `maxUnits − committed − reserved` is truly N. Early-bird tiers must state their real limit (units or date). Any "was ₹X" claim must show the lowest price in the prior 30 days (2026 rule 4(13)). False urgency, drip pricing and basket sneaking are listed dark patterns [S-C11] (§4.5).
4. **Waitlists and interest lists** ("notify me"; `BatchInterest` here, platform waitlist with Agent 1) collect consent through Agent 1's `ConsentRecord`. They create no financial commitment and must never be shown as pre-orders or counted toward progress. Showing an interest count publicly is allowed only if it is labelled "interested" and never next to the funding bar.
5. **Attribution** is captured at checkout as `{channel, shareCode, referralCode, utmSource, utmMedium, utmCampaign}`, ≤ 1 KB, with no PII. Agent 3 defines the allowed keys. This module stores them and copies them onto events.
6. Messaging triggered by these events must honour `SuppressionRecord` and quiet hours. Transactional messages (refund, delay, dispatch) are mandatory and not suppressible by marketing opt-out.
7. **Sponsored or featured placement** (Plan 03 G24/G27) must be labelled "Sponsored" [S-C3, rule 4(12)], and discovery ranking parameters must be published (rule 5(3)(f)). This module exposes `Batch.featuredUntil` and `isSponsored` for that.
8. **Release-policy copy.** "The maker gets paid when…" must render from the batch's `releasePolicy` with the §6.4 templates, never from static marketing text. The refund sentence is fixed by D-11. The word "escrow" appears only under a trustee-escrow path (D-6).


---

## 15. Assumptions about other modules

### 15.1 From Agent 1 (identity, permissions, platform)

| # | Assumption / request | Why this module needs it |
|---|---|---|
| A1-1 | The API receives a verified Supabase JWT. The guard maps it to `users.id` and exposes `email_verified`, `phone_verified`, `mfa_verified` (AAL2) and `platformRoles` | Checkout requires `phone_verified`. Seller owner actions require `phone_verified`. Admin money actions require MFA |
| A1-2 | `TenantContextGuard` resolves the active membership from `X-Organisation-Id` and attaches `TenantContext.permissions`. A `@RequirePermission()` decorator exists | All seller endpoints in §11 |
| A1-3 | **Org permissions to add to the catalogue:** `seller_profile:read`, `seller_profile:manage`, `payout_account:manage`, `product:read`, `product:write`, `product:submit`, `media:upload`, `batch:read`, `batch:write`, `batch:submit`, `batch:publish`, `batch:manage`, `batch:cancel`, `preorder:read`, `preorder:read_pii`, `dispatch:manage`, `dispatch:export`, `finance:read`, `grievance:respond`. Keep `member:read/manage`, `workspace:manage`, `billing:read/manage`. Retire `project:*`, `campaign:*`, `report:*` | |
| A1-4 | **Suggested default grants:** OWNER = all. ADMIN = all except `payout_account:manage` and `batch:cancel`. Batch Manager (today's `RESEARCHER`) = product/batch/media/dispatch/grievance + `preorder:read`. Ops Analyst (`ANALYST`) = read + `dispatch:export` + `finance:read`. Viewer = read only. **Plan 01 adopted these as OWNER/ADMIN/MANAGER/OPERATIONS/VIEWER (its K-8, §5.4).** Its open point, answered: OPERATIONS does **not** get `preorder:read_pii`. The in-app manifest shows masked addresses. Labels and the address file come only through `dispatch:export` (step-up, audited) | |
| A1-5 | **Platform permissions:** `admin.moderation:decide` (MODERATOR), `admin.seller:manage`, `admin.batch:intervene`, `admin.risk:decide` (MODERATOR/SUPER_ADMIN), `admin.refund:execute`, `admin.payout:approve`, `admin.finance:read` (FINANCE), `admin.grievance:manage` (SUPPORT), `admin.catalog:manage`, `admin.audit:read` (SUPER_ADMIN). A FINANCE "approver" must be a different user from the "requester" | |
| A1-6 | **Step-up (fresh MFA ≤ 5 min)** for: add/change payout account, cancel batch, export manifest PII, approve payout, execute manual refund, suspend seller, force-fail batch | |
| A1-7 | **One account per verified phone number**, and phone changes are rate-limited and audited | Duplicate-buyer controls (§8.2) depend on it |
| A1-8 | Account deletion (DPDP erasure) for a buyer with an active pre-order is deferred until the pre-order is terminal. Financial records are retained under tax-law retention (§8.5); Agent 1 calls `PreorderRetentionPort.canErase(userId)` | |
| A1-9 | Platform: the NestJS API has a stable public HTTPS URL for webhooks (Plan 01 K-10/K-11: Cloud Run `api` in asia-south1 behind a Firebase Hosting rewrite. The raw body must stay intact for HMAC, which is its spike S-2. Firebase App Hosting in asia-southeast1 serves only the Next.js apps, §4.6), the BullMQ worker runs continuously with Redis, secrets live in a secret manager (PA keys, webhook secrets, KYC keys, `ENCRYPTION_KEY`), and there are separate test/live PA credentials per environment | |
| A1-10 | Supabase: RLS enabled with no policies on all app tables, or the `public` schema removed from the exposed Data API schemas (§9.1) | Prevents PII and ledger exposure through PostgREST with the publishable key |
| A1-11 | A `UserRiskProfile` signal feed is readable by the risk engine. Plan 01 provides `UserRiskProfileReader` without OTP-failure counts and with `hl_did` device ids instead of fingerprints. §8.2 rules use `deviceIdHashes`, `distinctSessionIpHashes30d` and `accountAgeDays` | §8.2 |
| A1-12 | `MembershipService.addOwner(tx, …)` is called inside `POST /organisations`. When the `seller_invite_only` flag is on, org creation requires `actor.sellerAccessGranted` (Plan 01 X-1, X-9). Erasure blockers register through `ErasureBlockerPort` (X-3) | §3.1, §8.5 |

### 15.2 From Agent 3 (growth)

| # | Assumption |
|---|---|
| A3-1 | Agent 3 defines the attribution key allow-list (§14.3-5) and owns `packages/analytics` event names. This module emits the outbox events in §14.2 and calls `AnalyticsTracker` with ids only |
| A3-2 | Agent 3 (with Agent 1) owns the platform waitlist and invite codes (G1), referral codes and attribution (G2/G9), share-link and OG rendering (G3) and lifecycle messaging content (G7). This module owns `BatchInterest` (G5), `SellerFeeCredit` (G9 fee waivers), `Review` (G21), the track-record view (G11), admin tags/featuring (G24) and the public DTOs and events |
| A3-3 | Agent 3 accepts the incentive constraints in §14.3 (no pre-funding rewards; seller-funded discounts only) |
| A3-4 | The marketing category list follows §4.1. Copy implying "escrow" must use the wording approved in D-6 (a PA-held, settlement-on-hold arrangement is not a trustee escrow; §6.2) |
| A3-5 | **Joint values (round 2): one answer per question.** Release D4 = D-2 (30/60/10 against PO). Pricing D5 = D-3 (6 %). Pilot payment mode D3 = D-15. Seller cap D9 = D-7 (₹1.5 lakh). Time limits D10 = D-8 (45 days, ≤ 90 planned / ≤ 120 hard). Refund sentence D10/§3.3 = D-11. Categories D8 = D-9. Unit economics: §6.6a is the table both plans cite. Plan 03 should update its §3.2 "cash before cost" proof point, its §3.3 refund sentence and its §7 week-5 date (§13.3) |
| A3-6 | UPI Reserve Pay (Plan 03 D3(b)): fits only small baskets (₹10,000 limit, 90-day validity [S-P6]) and only some apps support it. **Joint: public beta, not the pilot** (D-15), behind `upi_reserve_pay_enabled`, for batches whose window + 7 days ≤ 90. With a block, no funds move before FUNDED, which removes failed-batch leakage (§6.6a) |


---

## 16. Contradictions found in code and docs

| # | Where | Contradiction | Resolution in this plan |
|---|---|---|---|
| C-1 | `docs/product/roadmap.md` §2.1 vs `README.md` / `layout.tsx` | The roadmap lists "Product pre-orders, deposits or investment/equity solicitation" as a non-goal. The README describes a pre-order platform | Pre-orders are the current concept. The old roadmap is superseded for this scope (not edited) |
| C-2 | `OrganisationRole` (schema + contracts) vs shared brief | The code has `OWNER/ADMIN/RESEARCHER/ANALYST/VIEWER`. The UI shows "Batch Manager" and "Ops Analyst". The brief says "owner/admin/member" | Permission-based design (§15.1 A1-3/A1-4). Plan 01 K-8 renames the roles OWNER/ADMIN/MANAGER/OPERATIONS/VIEWER and adopts these permission names |
| C-3 | Marketing categories | The home page `USE_CASES` lists Food, Personal Care, Fashion, Home & Living, **Hardware & Kits**, **Wholesale & B2B**. `use-cases/page.tsx` uses ids `apps`/`services` with images `cat_apps_saas.jpg`/`cat_consumer_services.jpg` but titles "Hardware & Smart Kits"/"Wholesale & B2B Supply". The brief mentions "apps/SaaS, consumer services" | §4.1 settles scope. Apps/SaaS and services are out (not physical, no dispatch). Hardware and B2B come later. The copy and image names need aligning (Agent 3) |
| C-4 | `lib/mock-service.ts:168` | "Lock ₹2,45,000 … across **200** whole-order cartons" at ₹490 (200 × ₹490 = ₹98,000). Elsewhere: 500 × ₹490 = ₹2,45,000 | Demo data error. The canonical example is 500 × ₹490 |
| C-5 | `(marketing)/page.tsx:352`, `faq/page.tsx:51`, `auth-product-carousel.tsx:77`, `admin-console.tsx:62` | Says pre-orders carry "18% GST". GST on goods depends on the seller's HSN (packaged snacks are typically 5%, §6.5). 18% applies to HunchLabs' **commission** | The UI shows GST per HSN from `PreorderItem.gstRateBps`. Marketing copy needs fixing (Agent 3) |
| C-6 | `pricing/page.tsx` OFFERS, `faq` | Monetisation is a per-batch setup fee (₹499/₹999) plus a "Network ₹149+/slot". There is no success commission. `computeCampaignEstimateInr` still prices research incentives and panel recruitment | The fee model is a founder decision (D-3) |
| C-7 | `mock-service.ts:338`, `(respondent)/studies/page.tsx:60`, `incentivePerCompleteMinor` | "Buyer protection escrow holds ₹40/slot" and "Early-batch buyer credit" are leftovers of respondent incentives. Paying buyers to commit is a fake-demand vector | Removed (§1.2, §14.3) |
| C-8 | Marketing copy ("escrow", "Escrow-locked", "Assured") | Funds sit with a payment aggregator under settlement-hold terms, which is not a trustee escrow. "Assured" may read as a guarantee | Approved wording is D-6 **[LAWYER]** |
| C-9 | `apps/api/src/main.ts:32` | OpenAPI description reads "customer validation and research platform API" | Update when the modules land |
| C-10 | `Organisation.gstin @unique` | A seller with GSTINs in several states needs the GSTIN of the **dispatch** state. Unique-per-org is fine, but the column moves to `SellerProfile` | §9.2 |
| C-11 | `packages/contracts` `moneyMinorSchema` | Allows negative values for prices and totals | Add `nonNegativeMoneyMinorSchema` |
| C-12 | `TenantContextGuard` | Only checks that headers are present. Its comment promises membership lookup | Agent 1 (A1-2). No seller endpoint ships before the real guard |
| C-13 | Email template keys | `study_invitation`/`campaign_approved` carry pre-order copy | Rename (§12.4) |
| C-14 | Plan 03 §3.2 "Cash before cost: pre-order money pays for the first production order" and its D4 (60 % at fill for first batches) | Round 1 gave NEW sellers nothing before dispatch | **Resolved jointly (round 2):** NEW ≤ 30 % at FUNDED against a verified PO (D-2, §6.4). Copy: "Up to 30 % of your goal, as soon as it's met, to pay your supplier" |
| C-15 | Plan 03 D9 new-seller cap ₹1.5 lakh vs the site's canonical ₹2,45,000 example | The hero example exceeds a first-time seller's cap | **Resolved jointly:** ₹1.5 lakh. The hero example becomes an ESTABLISHED example (D-7) |
| C-16 | Plan 03 D10 "dispatch ≤ 45 days" and "~90 days" vs round 1's 60 / 150 days | Two sets of numbers | **Resolved jointly:** 45 days. ≤ 90 planned, ≤ 120 hard (D-8, §5.1) |
| C-17 | Site copy promises "18 % GST" and "escrow-locked" today; CP E-Com (Amendment) Rules 2026 apply from 1 Jan 2027 | Current public pages lack seller blocks, grievance officer and price breakup | §4.4 disclosures ship with M3. No live listings before then |


---

## 17. Decisions needed from the founder

Each item needs a business, legal or money call that engineering can't make. A recommendation is given for each.

| # | Decision | Options | Recommendation |
|---|---|---|---|
| **D-1** | **Payment provider eligibility.** Does the HunchLabs legal entity have > ₹40 lakh domestic turnover (FY25-26 or FY24-25), as Razorpay Route requires? Will you sign the payer-payee transparency declaration? | Route (primary) / PayU split / trustee escrow / constrained pilot (§6.2a) | Apply to Route **and** PayU this week. If the entity is new, plan on PayU or trustee escrow for launch and keep Route as the target. M4 coding starts against the `PaymentProviderPort` and Route sandbox at once. **Live money** waits until one provider confirms in writing: holds ≥ 120 days, separate tranche transfers, and reversal-backed refunds. Otherwise the pilot runs in D3(c) mode (§13.3, D-15) |
| **D-2** | Release of held money to the seller (**joint with Plan 03 D4**) | 100 % at fill · Plan 03's original 60/40 · 0/90/10 · **30/60/10 against PO** | **One joint answer:** NEW sellers ≤ 30 % at FUNDED, only against a verified supplier PO/proforma (maker-checker, supplier call, spend proof in 5 days; paid straight to the supplier where the path allows), 60 % at dispatch, 10 % after the delivery window. ESTABLISHED ≤ 50/40/10. TRUSTED admin-set ≤ 70 %. Pre-orders ≤ ₹10,000 on advance batches. Buyer copy renders from `releasePolicy` (§6.4) |
| **D-3** | Fee model, and who absorbs gateway cost on failed batches | (a) Per-batch listing fee only (current pricing page: ₹499/₹999); (b) **success fee only (Plan 03 D5: 6 % all-in + GST, free until filled, Founding Maker waivers)**; (c) listing fee ₹499 + success fee; (d) refundable-on-success deposit | (b), as in Plan 03: 6 % of **dispatched** value incl. processing, + 18 % GST on the fee. No buyer fee. Waivers via `SellerFeeCredit`. The platform absorbs failure cost (2.25 % of refunded volume at standard rates). Joint unit economics in §6.6a: +1.25 % / +1.8 % contribution at 50 % / 70 % fill. Switch to (d) if **more than 50 % of batches fail** (measured over ≥ 10 closed batches). That is the point where contribution falls below ≈ 1.25 %; variable break-even is ≈ 69 % failing (§6.6a-F). The round-1 ">30 %" trigger would have fired inside the base case. Never go below ≈ 3 % all-in |
| **D-4** | Safeguards before Tranche A is released | None · **evidence-gated** · pay the supplier directly | Evidence-gated from the pilot onward: supplier PO/proforma uploaded, an ops call to the supplier, Finance approval (maker-checker), the supplier's receipt within 5 business days or `riskHold` freezes Tranche B. Direct payment to the supplier is possible only under trustee escrow (Route settles only to the seller's linked account) **[VERIFY]** |
| **D-5** | Buyer Protection beyond held funds | None · **capped platform refund commitment** · full guarantee | Capped: HunchLabs refunds the released share (≤ 30 % for NEW) up to ₹5,000 per pre-order if the seller fails after FUNDED. Reserve: ₹1,00,000 founder seed, then 0.5 % of filled GMV on Tranche A batches (estimated default loss 0.45 %, §6.4). Re-base at week 13. Not offered in D3(c) mode **[LAWYER: wording must not be insurance]** |
| **D-6** | Public wording: "escrow", "Escrow-locked", "Assured", "guaranteed refund"; the name of the target (Plan 03 D1: retire "Assured Batch Capital" for "Batch goal") | Keep · replace | Replace with "Held by our RBI-regulated payment partner; released to the maker per the batch's release terms; automatic refund if the batch isn't funded" (Plan 03 §10.2 uses nearly the same sentence). Use "Batch goal" publicly. The schema stays neutral (`targetCapitalMinor`). Use "escrow" only if path 3 (trustee escrow) is chosen **[LAWYER]** |
| **D-7** | Seller tier caps (**joint with Plan 03 D9**) | ₹1.5 lakh (Plan 03) vs ₹3 lakh (round 1) | **₹1.5 lakh for every NEW seller**: it fits Plan 03's pilot example (₹90,000) and limits Tranche A exposure to ₹45,000 per batch. ESTABLISHED 3 live / ₹5 lakh. TRUSTED admin-set ≤ ₹15 lakh. The site's ₹2,45,000 hero example becomes an ESTABLISHED-seller example (copy rewrite, Plan 03 §13) |
| **D-8** | Batch time limits and delay defaults (**joint with Plan 03 D10**) | — | Live window ≤ 30 days + one extension of ≤ 14 days. **`estDispatchBy` ≤ cutoff + 45 days.** Grace 7 days. **Planned holding ≤ 90 days, hard ceiling ≤ 120 days** (incl. one delay of ≤ 21 days). First delay ≤ 21 days: default CONTINUE with a 7-day opt-out. Longer or second delay: default REFUND unless the buyer opts in **[LAWYER]** |
| **D-9** | Categories (joint with Plan 03 D2/D8) | §4.1 | Pilot: shelf-stable packaged food & beverage plus ≤ 2 apparel slots. Beta: + home non-electrical. Personal care no earlier than Phase 3 (Q2 2027), with licence verification. Hardware/kits and B2B excluded for 2027. Apps/SaaS and services out |
| **D-10** | Admit GST-unregistered individual makers (intra-state only) at launch | Yes · No | Yes, with the ₹1.5 lakh cap. It is the core "first batch" segment and legally supported (§3.3) |
| **D-11** | Refund speed and the promise (**joint with Plan 03 §3.3/D10**) | Normal (free, 5–7 working days) · Instant (₹7.99–14.99 each) | Normal. Buyer sentence: "If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days." Drop "within 7 days". Re-evaluate instant refunds at 20 closed batches |
| **D-12** | Default return policies by category | §4.4 | Food: damage/wrong item only, 48 h. Apparel: defects/wrong size-as-labelled, 7 days. Home: damage, 48 h |
| **D-13** | Squash the 2026-12-14 init migration (only if no production data exists in Supabase) | Squash · incremental | Squash, after confirming there is no production data |
| **D-14** | KYC vendor contract | Setu · Cashfree Secure ID · other | Get both quotes. Choose on penny-drop price and DigiLocker support |
| **D-15** | Pilot payment mode (**joint with Plan 03 D3**) | (a) Pay now, held by the PA · (b) UPI Reserve Pay · (c) free reservation → seller-collected payment when the goal is met | **(a)**, target first batch Mon 15 Feb 2027. **(b) not in the pilot**: it needs PA enablement and a second checkout path (~5–6 engineer-days), so it moves to public beta behind `upi_reserve_pay_enabled` if the PA supports Route transfers on the debit. **(c) only if no written hold approval by Fri 22 Jan**, time-boxed to ≤ 10 Founding Makers, with no Buyer Protection promise (§13.3) |
| **D-16** | Engineering staffing for the pilot | E2 alone (Plan 03 §7.2) · **E2 + a second engineer on this scope** · + platform engineer for Plan 01 | A second engineer from 4 Jan, or E1 for ~20 days, plus someone on Plan 01's ≈ 35–40-day platform cut. Without both, held money goes live ≈ 15 Mar instead of 15 Feb (§13.3) |

**Founder actions (not decisions)**
- Register HunchLabs for GST as an ECO and get TAN for TDS.
- Engage a CA and a lawyer for §18.
- Confirm HunchLabs' own FSSAI obligation (FSSAI's operationalised directions require a Central licence for e-commerce FBOs, §4.4) before the first food batch.
- Before going live, and in any case from 1 Jan 2027: appoint a nodal officer and a grievance officer (Rules 4(1), 4(4)), join the National Consumer Helpline convergence programme (Rule 4(7)), run the first dark-pattern self-audit and display the certificate (Rule 4(15)) [S-C3].
- Sign PA agreements whose settlement clause states hold-until-dispatch and holdback terms explicitly (§6.1).


---

## 18. Must be confirmed by a lawyer / CA before launch

| # | Question | Who |
|---|---|---|
| L-1 | The seller agreement and PA agreement settlement clauses: Tranche A ≤ 30 % against a PO, then dispatch and a 10 % holdback until the return window ends, chargeback/refund recovery, set-off against future payouts, indemnity. Are they "fair, equitable and transparent" under the PA Directions 2025 Table 1? | Lawyer |
| L-2 | Buyer pre-order terms: nature of the contract (advance for goods with the seller), refund triggers, cancellation right until close, the delay-amendment default (D-8), no cancellation charges, the platform's role as marketplace | Lawyer |
| L-3 | Pre-order advances under the BUDS Act 2019 and Companies (Acceptance of Deposits) Rules for each seller entity type. Are the 15-day refund rule, the ≤ 90-day planned and ≤ 120-day hard holding bounds, and the advance-against-PO tranche sufficient? | Lawyer |
| L-4 | Consumer Protection (E-Commerce) Rules 2020 mapping (§4.4, §8.3) and the Dark Patterns Guidelines 2023 review of progress bars, countdowns and "only N left" (§4.5) | Lawyer |
| L-5 | Marketing wording: "escrow", "Assured", "guaranteed", "buyer protection" (D-5, D-6) | Lawyer |
| L-6 | FSSAI: does HunchLabs, as a marketplace that never handles food, need its own licence? Which seller licence categories are acceptable for packaged snacks? Showing label declarations for goods **not yet manufactured** (MFG date, batch) | Lawyer / FSSAI consultant |
| L-7 | Legal Metrology Rule 6(10) declarations for pre-orders of goods not yet manufactured | Lawyer |
| L-8 | CP E-Com (Amendment) Rules 2026 (in force 1 Jan 2027): how rule 4(13) "prior price" applies to early-bird tiers of a product with no price history; what the yearly dark-pattern self-audit certificate must contain; National Consumer Helpline convergence steps | Lawyer |
| L-9 | Product liability: is HunchLabs a "product seller" under CPA 2019 s.2(37)/s.86, and how does that interact with IT Act s.79 intermediary protection and the marketplace model (§4.4)? | Lawyer |
| L-10 | Category gating: Toys QCO artisan exemption for handmade toys; Cosmetics Rules licence evidence (Phase 3); BIS CRS for kit components (2028) | Lawyer / compliance consultant |
| L-11 | DPDP: buyer/seller notices, retention schedule and breach runbook ready before 13 May 2027; sharing buyer contact with sellers for fulfilment only (Plan 03 D13) | Lawyer |
| CA-1 | Notification 34/2023 threshold (₹20 lakh vs ₹40 lakh), the enrolment process, and the bill of supply for unregistered sellers | CA |
| CA-2 | Receipt vouchers on advances; whether invoices/vouchers may be issued by the platform on the seller's behalf; composition sellers' tax on advances | CA |
| CA-3 | TCS (s.52) month of liability for pre-orders (supply at handover) and the base (taxable value net of returns) | CA |
| CA-4 | E-commerce TDS under s.393 of the Income-tax Act 2025: whether an on-hold transfer to a linked account at capture is a "credit"; GST exclusion from the base; the exact table entry and the no-PAN rate | CA |
| CA-5 | GST on commission: SAC, place of supply; HunchLabs' ECO registration under s.24(x) | CA |
| CA-6 | HSN classification and GST rate of the sample millet snack (post-Sep-2025 rates), used for the worked example | CA |
| CA-7 | Record retention periods for invoices, ledgers and KYB documents | CA / Lawyer |


---

## 19. Sources

All sources accessed **2026-12-23**. "Verified" means the claim was read on the page (by me or by a research sub-agent quoting the page). "Secondary" means a reputable non-primary source. **[UNVERIFIED]** means no primary confirmation; re-check before relying on it.

**Payments regulation (RBI and deposit law)**

| ID | Source | Used for | Status |
|---|---|---|---|
| S-P1 | RBI, Master Direction – Payment Aggregators Directions, 2025 (15 Sep 2025, updated 11 Nov 2026): https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?Id=12896 | Net worth, para 10(b) no marketplace business, 10(f) refund to original method, 13(f) onboarded sellers only, Table 1 settlement per agreement, escrow at scheduled bank | Verified (title, date, cited paras read by me) |
| S-P2 | RBI 2021 PA clarification: https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12050 | Historical (repealed) | Verified, superseded |
| S-P3 | RBI Guidelines on PAs and PGs, 17 Mar 2020: https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=11822&Mode=0 | Historical Ts+1/Tr+1 rules (repealed by S-P1) | Verified, superseded |
| S-P4 | RBI TAT for failed transactions, 20 Sep 2019: https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11693 · Razorpay normal refunds: https://razorpay.com/docs/payments/refunds/normal.md · Cashfree refunds: https://www.cashfree.com/docs/help/end-customer/refunds.md | Failed-transaction TAT only (no merchant-refund TAT); 5–7 working days | Verified |
| S-P5 | Cashfree pre-authorisation: https://www.cashfree.com/docs/payments/features/pre-authorisation.md · Cashfree UPI OTM: https://www.cashfree.com/docs/payments/subscription/upi-otm.md | Card pre-auth window; UPI OTM block "up to one year" | Verified (vendor docs) |
| S-P6 | Cashfree UPI Reserve Pay: https://www.cashfree.com/docs/payments/upi-reserve-pay/reserve-pay.md | ₹10,000 limit, 90-day validity, app coverage | Verified (vendor docs) |
| S-P7 | Razorpay capture settings: https://razorpay.com/docs/payments/payments/capture-settings/ | Manual-capture limit (3 days) | Verified |
| S-P8 | Companies (Acceptance of Deposits) Rules 2014, r. 2(1)(c)(xii)(a) (secondary text): https://ca2013.com/rule-2-companies-acceptance-of-deposits-rules-2014/ | 365-day appropriation exclusion | Secondary; MCA primary blocked **[LAWYER]** |
| S-P9 | Banning of Unregulated Deposit Schemes Bill 2019 text (PRS): https://prsindia.org/files/bills_acts/bills_parliament/2019/The%20Banning%20of%20Unregulated%20Deposit%20Schemes%20Bill,%202019%20Text_0.pdf | s.2(4)(l) advance exclusion and 15-day deemed-deposit proviso | Bill text; confirm enacted wording **[LAWYER]** |
| S-P10 | Razorpay chargeback types: https://razorpay.com/docs/payments/disputes/chargeback-types-and-prevention.md · fees and penalties: https://razorpay.com/docs/payments/disputes/chargeback-fees-and-penalties.md | 120-day card window; T+3/T+2/T+1 response windows | Verified (vendor docs) |

**Payment providers**

| ID | Source | Used for | Status |
|---|---|---|---|
| S-R1 | Razorpay Route FAQ: https://razorpay.com/docs/payments/route/faqs.md · Linked accounts: https://razorpay.com/docs/payments/route/linked-account.md | > ₹40 lakh turnover gate, use-case approval, linked-account activation and penny test | Verified by me |
| S-R2 | Razorpay create transfers from payments: https://razorpay.com/docs/api/payments/route/create-transfers-payments.md | `on_hold` with no `on_hold_until` = indefinite hold; capture required | Verified by me |
| S-R3 | Razorpay modify settlement hold: https://razorpay.com/docs/api/payments/route/modify-settlement-hold.md | Release via `on_hold:false` | Verified |
| S-R4 | Razorpay refund and reverse: https://razorpay.com/docs/api/payments/route/refund-payments-and-reverse-transfer.md · reverse a transfer: https://razorpay.com/docs/api/payments/route/reverse-a-transfer.md | `reverse_all`, partial reversals | Verified |
| S-R5 | Razorpay pricing: https://razorpay.com/pricing/ · Route: https://razorpay.com/route/ | 2 % PG, Route 0.25 % (promo 0.1 %), instant refund ₹7.99–14.99, +18 % GST | Verified (public pricing; negotiate) |
| S-R6 | RazorpayX Escrow+: https://razorpay.com/docs/x/account-types/escrow.md | Trustee escrow fallback | Verified (vendor docs) |
| S-R7 | Cashfree OneEscrow: https://www.cashfree.com/docs/payouts/oneescrow/overview.md | Trustee escrow fallback | Verified (vendor docs) |
| S-R8 | PayU release settlement: https://docs.payu.in/reference/release_settlement_api.md · split FAQ: https://docs.payu.in/docs/faqs-for-split-settlements.md · child merchant: https://docs.payu.in/reference/create-child-merchant-api.md | Split + release API; maximum hold **not documented** | Verified by me (FAQ silent on hold limit) |
| S-R9 | CastlerX: https://www.castlerx.com/ | Escrow-as-a-service fallback | Vendor site only |
| S-R10 | Cashfree Easy Split FAQ: https://www.cashfree.com/docs/help/easy-split/faqs/faqs.md | 45-day maximum hold, then settles to merchant | Verified |
| S-R11 | Cashfree PG charges: https://www.cashfree.com/payment-gateway-charges/ | 1.95 % + split fee | Verified (public pricing) |
| S-R12 | Razorpay UPI recurring/OTM: https://razorpay.com/docs/payments/recurring-payments/upi.md | UPI mandate options | Verified |
| S-R13 | Razorpay dispute webhooks: https://razorpay.com/docs/webhooks/disputes.md | `payment.dispute.*`, `respond_by`, balance debit on loss | Verified |
| S-R14 | Razorpay refunds: https://razorpay.com/docs/payments/refunds/ | "Normal refunds are not possible for a payment which is more than 6 months old" | Verified |

**Tax (GST, TCS, TDS)**

| ID | Source | Used for | Status |
|---|---|---|---|
| S-T1 | Notification 34/2023-CT: https://gstcouncil.gov.in/sites/default/files/2024-05/gst-ct-34-2023.pdf | Unregistered (enrolled) intra-state suppliers via ECO from 1 Oct 2023 | Verified |
| S-T2 | Notification 37/2023-CT: https://gstcouncil.gov.in/sites/default/files/2024-05/gst-ct-37-2023.pdf | ECO conditions: enrolment, no inter-state, no TCS | Verified |
| S-T3 | Notification 36/2023-CT: https://gstcouncil.gov.in/sites/default/files/2024-05/gst-ct-36-2023.pdf | Composition sellers via ECO (intra-state, TCS applies) | Verified |
| S-T4 | Notification 28/2023-CT: https://gstcouncil.gov.in/sites/default/files/2024-05/gst-ct-28-2023.pdf (+ Taxmann commentary) | Enrolment procedure | Verified / secondary |
| S-T5 | Notification 66/2017-CT: https://gstcouncil.gov.in/sites/default/files/notification/notfctn-66-central-tax-english.pdf | No GST on advances for goods (non-composition) | Verified |
| S-T6 | CGST s.31 (knowyourgst.com) | Receipt and refund vouchers | Secondary **[CA]** |
| S-T7 | CGST s.9 (knowyourgst.com) | s.9(5) applies to notified services only | Secondary |
| S-T8 | Notification 15/2024-CT (10 Jul 2024): https://gstcouncil.gov.in/sites/default/files/2024-09/central-tax-15-2024-11072024.pdf (+ Mondaq) | TCS 0.25 % + 0.25 % (0.5 % IGST) | Verified |
| S-T9 | CGST s.52 (knowyourgst.com) | TCS duty, GSTR-8 by the 10th | Secondary |
| S-T10 | Business Today: Income-tax Act 2025 in force from 1 Apr 2026 | New Act replaces 1961 Act | Secondary **[CA]** |
| S-T11 | TDSMan: https://blog.tdsman.com/2026/11/tds-on-e-commerce-transactions-section-3931-194o/ · TaxAj: https://www.taxaj.com/learn/tds-on-ecommerce-payments-194o/ | s.393(1) e-commerce TDS 0.1 %, ₹5 lakh exemption, 5 % without PAN | Secondary; incometaxindia blocked **[CA]** |
| S-T12 | E-invoicing (₹5 cr AATO) and e-way bill (₹50,000) thresholds | Seller checklist | **[UNVERIFIED]** **[CA]** |
| S-T13 | PRS summary, CGST (Amendment) Bill 2026 (reported introduced 21 Dec 2026) | Narrowed s.9(5) scope | **[UNVERIFIED]** |
| S-T14 | CGST s.24 (knowyourgst.com) | ECO compulsory registration | Secondary |

**Consumer protection, labelling and category rules**

| ID | Source | Used for | Status |
|---|---|---|---|
| S-C1 | Consumer Protection (E-Commerce) Rules 2020, G.S.R. 462(E), 23 Jul 2020: https://consumeraffairs.gov.in/public/upload/files/E%20commerce%20rules_1732703966.pdf | Rules 4, 5, 6: grievance officer, seller details, price breakup, no cancellation charges, explicit consent, late-delivery refunds | Verified (gazette text, research sub-agent) |
| S-C2 | E-Commerce (Amendment) Rules 2021, G.S.R. 328(E): https://consumeraffairs.gov.in/public/upload/files/Consumer%20Protection%20(E-Commerce)%20(Amendment)%20Rules,%202021_1732704241.pdf | Nodal officer for Indian companies | Verified (sub-agent) |
| S-C3 | E-Commerce (Amendment) Rules 2026, G.S.R. 789(E), 9 Sep 2026, in force 1 Jan 2027: https://consumeraffairs.gov.in/public/upload/admin/cmsfiles/whatsnews/E_Commerce_Amendment_Rules_2026_2026-09-11_18-12-39.pdf · PIB copy: https://www.livelaw.in/pdf_upload/2026/09/15/press-release-press-information-bureau-700276.pdf · commentary: https://www.barandbench.com/law-firms/view-point/consumer-protection-e-commerce-amendment-rules-2026-from-consumer-disclosure-to-platform-governance , https://www.khaitanco.com/sites/default/files/2026-09/Ergo_E-Commerce%20Amendment%20Rules_18%20September%202026.pdf | 4(5) complaint copy, 4(7) NCH, 4(12) sponsored, 4(13) prior price, 4(14) invoice font, 4(15) yearly dark-pattern self-audit, 5(3)(f) ranking, 6(5)(j) GSTIN/MSME | Gazette read by sub-agent. I confirmed the date, commencement and 4(15) via secondary coverage. The 4(13) "lowest price in prior 30 days" detail is **not independently confirmed by me** **[LAWYER]** |
| S-C4 | FSSAI: e-commerce guidelines (2018): https://fssai.gov.in/upload/advisories/2018/07/5b52d90690048Reg-54.pdf · operationalised direction (20 Oct 2023): https://www.fssai.gov.in/upload/uploadfiles/files/L-and-R%20oper%20content_merged.pdf · Licensing compendium: https://www.fssai.gov.in/upload/uploadfiles/files/Compendium_Licensing_Regulations.pdf · Labelling & Display compendium: https://www.fssai.gov.in/upload/uploadfiles/files/Compendium_Labelling_Display_23_09_2021.pdf · advisory 3 Dec 2024: https://fssai.gov.in/upload/advisories/2024/12/674efa161d756Adobe%20Scan%203%20Dec%202024.pdf | Seller licence display, pre-sale label info (L&D 4(2)), 30 %/45-day shelf life, platform Central licence | Verified text (sub-agent). Legal force of operationalised directions unclear **[LAWYER]** |
| S-C5 | Legal Metrology (Packaged Commodities) Rules 2011, consolidated to 13 Feb 2026 (Khaitan, secondary): https://www.khaitanco.com/sites/default/files/2026-03/Legal%20Metrology%20%28Packaged%20Commodities%29%20Rules%202011.pdf · amendments: https://consumeraffairs.gov.in/pages/legal-metrology-act | r. 6(1) declarations, 6(10) e-commerce display, 6(11) unit sale price, 26(f) loose garments online | Secondary consolidation; wording high confidence |
| S-C6 | LM amendment G.S.R. 312(E), 27 Apr 2026 (via S-C5 page) | Country-of-origin filter for imported products from 1 Jul 2027 | Verified (sub-agent) |
| S-C7 | CDSCO cosmetics: https://cdsco.gov.in/opencms/opencms/en/Cosmetics/cosmetics/ | State licensing (COS-8), label items | Partially verified; Cosmetics Rules text not opened |
| S-C8 | Electronics & IT Goods (Compulsory Registration) Order 2021, S.O. 1248(E): https://www.bis.gov.in/wp-content/uploads/2021/11/Electronics-and-Information-Technology-Goods-Requirement-of-Compulsory-Registration-Order-2021-1.pdf | CRS for adaptors, Li cells, power banks, LED drivers | Verified (sub-agent) |
| S-C9 | Toys (Quality Control) Order 2020, S.O. 853(E): https://www.bis.gov.in/wp-content/uploads/2020/03/Toy_QC_order.pdf (+ S.O. 4514(E) artisan exemption) | BIS mark for toys for under-14s | Verified (sub-agent) |
| S-C10 | Consumer Protection Act 2019: https://egazette.gov.in/WriteReadData/2019/210422.pdf | s.2(37) product seller, s.86 liability triggers | Verified text; interpretation **[LAWYER]** |
| S-C11 | CCPA Guidelines for Prevention and Regulation of Dark Patterns 2023: https://ccpa.doca.gov.in/files/The%20Guidelines%20for%20Prevention%20and%20Regulation%20of%20Dark%20Patterns,%202023_1732707717.pdf · CCPA self-audit advisory (5 Jun 2025, PIB summary) | 13 patterns: false urgency, drip pricing, basket sneaking, interface interference… | Verified (sub-agent) |
| S-C12 | DPDP Rules 2025, G.S.R. 846(E), 13 Nov 2025: https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf | Rules 3, 5–16, 22, 23 from 13 May 2027; Rule 4 from 13 Nov 2026 | Verified (sub-agent) |

**KYC/KYB, logistics, storage and hosting**

| ID | Source | Used for | Status |
|---|---|---|---|
| S-K1 | Cashfree Secure ID FAQ and Aadhaar pages (cashfree.com/docs) | Aadhaar OTP discontinued; DigiLocker route | Vendor docs |
| S-K2 | Setu KYC: https://setu.co/data/kyc/ | PAN, GSTIN, bank verification APIs | Vendor site; per-call prices **[UNVERIFIED]** (quote needed, D-14) |
| S-K3 | Surepass, Digio, HyperVerge, Decentro product pages | Alternatives | Vendor sites |
| S-K4 | Razorpay linked account: https://razorpay.com/docs/payments/route/linked-account.md | Penny test at activation | Verified |
| S-K5 | Message Central India eKYC pricing: https://www.messagecentral.com/en-in/product/ekyc-now/pricing/india | Benchmark: PAN ₹1.49, GSTIN ₹0.90, CIN ₹2.99, bank ₹2.99, DigiLocker ₹2.49 | Vendor public pricing |
| S-K6 | UIDAI OVSE: https://uidai.gov.in/en/ovse · https://swik.meity.gov.in | Aadhaar offline-verification entity registration | Verified (pages) |
| S-L1 | Shiprocket pricing: https://www.shiprocket.in/pricing/ | Plans free–₹799; from ~₹20/500 g | Vendor public pricing |
| S-L2 | Shiprocket site: https://www.shiprocket.in/ | Product scope | Vendor |
| S-L3 | Shiprocket API guides: https://apidocs.shiprocket.in/guides/ (order lifecycle, webhooks, NDR, rate limits) | Static-token webhooks, no retries, 5 s reply, out-of-order events, NDR auto-RTO | Verified (vendor docs) |
| S-L4 | Delhivery Express API: https://delhivery-express-api-doc.readme.io | Direct courier option | Vendor docs |
| S-L5 | ClickPost pricing: https://www.clickpost.ai/pricing | Aggregator alternative | Vendor |
| S-L6 | data.gov.in All-India pincode directory | Pincode → state/district seed | **[UNVERIFIED]** licence/freshness |
| S-S1 | Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/ | $0 egress | Verified |
| S-S2 | Cloudflare Images pricing: https://developers.cloudflare.com/images/pricing/ | Transformations | Verified |
| S-S3 | R2 data location: https://developers.cloudflare.com/r2/reference/data-location/ | No India jurisdiction | Verified |
| S-S4 | Supabase regions: https://supabase.com/docs/guides/platform/regions | ap-south-1 Mumbai | Verified |
| S-S5 | Supabase Storage S3 compatibility: https://supabase.com/docs/guides/storage/s3/compatibility | Presigned uploads | Verified |
| S-S6 | Supabase image transformations: https://supabase.com/docs/guides/storage/serving/image-transformations | Plan requirement | Verified |
| S-S7 | Supabase egress: https://supabase.com/docs/guides/platform/manage-your-usage/egress | Egress quotas/cost | Verified |
| S-S8 | Supabase Smart CDN: https://supabase.com/docs/guides/storage/cdn/smart-cdn | Cache behaviour | Verified |
| S-S9 | Firebase Storage Blaze change: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024 | Blaze required from 30 Oct 2024 | Verified |
| S-S10 | Cloud Storage pricing: https://cloud.google.com/storage/pricing | Egress ≈ $0.12/GiB | Verified |
| S-S11 | App Hosting image loading: https://firebase.google.com/docs/app-hosting/optimize-image-loading | `next/image` optimisation off by default | Verified |
| S-S12 | App Hosting costs: https://firebase.google.com/docs/app-hosting/costs | Hosting cost model (see Plan 01 §10.8) | Verified |

---

## 20. Revision log

| Round | Date | Changes |
|---|---|---|
| 1 | 2026-12-23 | First full plan (§0–§19) |
| 2 | 2026-12-23 | One joint answer per question with Plan 03 (no web research this round; unverified items marked):<br>• **Release policy** (§6.4, D-2, D-4, D-5): NEW ≤ 30 % at FUNDED against a verified supplier PO with maker-checker and spend proof, then 60 % at dispatch and 10 % after delivery. ESTABLISHED ≤ 50/40/10. Feasibility per payment path. Buyer exposure ≤ 30 % (₹45,000 per batch at the cap). Buyer Protection reserve: ₹1 lakh seed + 0.5 % accrual. Copy templates for Plan 03<br>• **Joint numbers:** NEW cap ₹1.5 lakh (D-7). Dispatch ≤ cutoff + 45 days, grace 7 days, holding ≤ 90 days planned and ≤ 120 days hard (§5.1, D-8; replaces 60 / 150). Exact refund sentence (§6.7, D-11; replaces "within 7 days"). UPI Reserve Pay in public beta, not the pilot (D-15, A3-6). Categories per Plan 03 D8: hardware/B2B excluded in 2027, personal care ≥ Q2 2027 (§4.1, D-9)<br>• **Joint unit economics** per ₹1 lakh filled GMV (§6.6a), reconciled with Plan 03 §6.3: +₹1,254 at 50 % fill and +₹1,825 at 70 % fill (standard rates); +₹3,494 / +₹3,700 if UPI ≤ ₹2,000 is zero-charge **[UNVERIFIED]**. Worked example (§6.6) re-cut as an ESTABLISHED seller with ex-GST gateway cost<br>• **Pilot critical path** (§13.3): engineer-days (full ≈ 97, pilot ≈ 45, D3(c) ≈ 32), external lead times, dated scenarios. First held-money batch Mon 15 Feb 2027 with 2 engineers. D3(c) evaluated as a time-boxed fallback. New D-15 and D-16<br>• **Model:** `releasePolicy` fields, `paymentMode`, `COLLECTING` state, `RESERVED`/`LAPSED` pre-order states, `ExternalPayment`, `RefundObligation`, `BUYER_PROTECTION_RESERVE`, advance-request endpoints<br>• C-14 to C-16 resolved |
| 3 | 2026-12-23 | **Failed-batch cost re-derived** (§6.6a-F). Round 1's "≈ 1.6 % of collected" was wrong (₹3,903 ÷ goal, not ÷ collected). Correct: 2.42 % of collected ex-GST (gateway 2.25 % + messaging 0.17 %; refunds free **[VERIFY]**), 2.85 % cash including GST (Agent 3's 2.655 % is the gateway-only cash figure). The §6.6 failure row is corrected to ₹3,559.50 / ₹4,200.21. The contribution table is unchanged (+₹1,254 / +₹1,825; it already used 2.25 % + messaging). Cash-basis view added (+₹625 / +₹1,299). D-3's deposit trigger changed from >30 % to >50 % of batches failing (break-even ≈ 69 %). No data-model changes |

