# HunchLabs — Product & Engineering Roadmap

**File:** `roadmap.md`  
**Version:** 1.0  
**Date:** 14 December 2026  
**Product:** India-first, web-first customer validation and research platform  
**Status:** Proposed execution baseline; estimates are planning guidance, not delivery commitments.

---

## 1. Product direction

HunchLabs helps founders and product teams reduce launch risk by testing product concepts, positioning, packaging, pricing, features and customer demand with relevant people before committing significant capital.

The core workflow is:

> **Project → research question → campaign → audience → fieldwork → quality review → evidence report → next decision**

HunchLabs is a decision-support product. It must never imply that a survey, a vote count or a positive sentiment score proves product-market fit.

### 1.1 Product principles

1. **Evidence over hype:** separate exposure, stated preference, stated intent and observed behaviour.
2. **Price transparency:** show the complete campaign estimate before launch: platform fee, research design/setup, respondent recruitment, incentives, taxes and total.
3. **BYOA-first affordability:** a founder with customers, a WhatsApp group, email list or community should be able to run an initial campaign without buying a panel.
4. **Panel quality is a product feature:** eligibility, deduplication, fraud checks, quality review and replacement rules must be visible.
5. **Privacy by design:** founders see aggregated or anonymised results by default; respondent identity is restricted.
6. **One codebase, modular monolith:** follow the v1.1 technology decisions; do not prematurely split services.
7. **No unlimited respondent promises:** research supply is a variable cost and must be quoted/controlled per campaign.
8. **Campaign-based monetisation first:** no mandatory monthly subscription for a founder who only needs one study.

### 1.2 North-star metric

**Monthly Actionable Studies (MAS):** number of campaigns in a month that reach their planned quality threshold, generate a decision-ready report and are viewed by the founder.

Supporting metrics:

- Qualified founder activation: account → project → first campaign draft.
- Draft-to-launch conversion.
- Time from project creation to campaign launch.
- Percentage of studies with a completed report.
- Valid-completion rate and fraud/rejection rate.
- Cost per accepted completion by audience segment and recruitment source.
- Gross contribution per campaign.
- Repeat campaign rate at 30/60/90 days.
- Respondent consent withdrawal, complaint and payout SLA.
- Report viewed and decision recorded.
- Refund, partial-refund and unspent-budget rates.

---

## 2. Execution assumptions and sequencing

The sequence assumes a small product team: one product-minded full-stack engineer, one backend/full-stack engineer, founder-led customer discovery, and part-time design/QA. Manual operations are acceptable during the pilot if all manual time and costs are recorded.

Start with short, structured concept tests using a founder-owned audience and one controlled panel-recruitment path. Validate demand and supply economics before investing in a large panel network.

### 2.1 Initial non-goals

- Native iOS/Android applications.
- Marketplace for manufacturing, logistics or fulfilment.
- Product pre-orders, deposits or investment/equity solicitation.
- Guaranteed statistical representativeness.
- Complex conjoint, longitudinal diary studies or advanced panel exchange.
- Microservices, Kubernetes, Kafka/Redpanda or a separate Python AI service.
- Unreviewed respondent PII sharing with external AI providers.
- Mandatory monthly subscriptions for one-off founder campaigns.

---

## 3. Release roadmap

### Phase 0 — Customer discovery, pricing validation and supply validation

**Planning effort:** 1–2 weeks  
**Priority:** P0 — precedes a public paid panel launch.

**Product and market work**

- Interview 15–20 early-stage founders, D2C operators and independent product builders.
- Interview 5–8 research agencies, panel suppliers or fieldwork operators.
- Ask for the last real validation study each founder attempted: decision, sample, alternative used, time, money paid, what went wrong and what changed afterwards.
- Test willingness to pay for:
  - Campaign setup using the founder's own audience.
  - Expert questionnaire/campaign review.
  - Small recruited consumer sample.
  - Managed research and report.
- Obtain at least two written supplier quotes for broad consumer recruitment and two for harder-to-reach segments.
- Confirm how each supplier defines a valid completion, incidence, screen-out, replacement, fraud and payout.
- Run a manual concierge pilot before automating a panel marketplace.

**Engineering and operations**

- Define a versioned price book and campaign cost calculator.
- Define quote lifecycle: estimate → confirmed quote → checkout/payment → reserved budget → fieldwork → settlement/refund.
- Set initial contribution-margin guardrails.
- Prepare consent copy, privacy notices, respondent incentive policy and research methodology notes for legal review.

**Exit criteria**

- A first buyer segment is selected.
- A BYOA path can be delivered without panel suppliers.
- Supplier economics are known for at least one broad consumer audience.
- At least five qualified founders agree to run a real pilot; target at least three paid pilots at one of the tested prices.
- The team can explain every line item on a campaign estimate.

### Phase 1 — Engineering foundation

**Planning effort:** 2–3 weeks  
**Priority:** P0

**Repository and platform**

- Create pnpm workspace and Turborepo task graph.
- Set up `apps/web`, `apps/admin`, `apps/api`, `apps/worker`.
- Set up shared packages: `contracts`, `domain`, `application`, `database`, `api-client`, `auth`, `config`, `email`, `analytics`, `feature-flags`, `test-utils`.
- Configure strict TypeScript, ESLint, Prettier, Vitest and Playwright.
- Build local Docker Compose for PostgreSQL, Redis and local mail testing.
- Configure development, staging and production environments.

**Backend**

- NestJS using the standard Node adapter by default.
- Health/readiness endpoints.
- OpenAPI generation and shared Zod validation pipe.
- Structured logging, request IDs and OpenTelemetry baseline.
- Supabase Auth token verification and internal user mapping.
- Organisation membership and RBAC guard.
- Tenant-aware repository pattern.
- Prisma migrations with separate runtime and migration connection configuration.

**Security**

- Secret management and environment validation.
- CORS, CSRF strategy, secure cookies and CSP.
- Rate limiting for OTP, registration, public endpoints and exports.
- Cross-tenant access tests.
- Audit log for privileged actions.

**Exit criteria**

- A developer can run all apps and dependencies locally using documented commands.
- CI runs lint, typecheck, unit tests, Prisma validation and affected builds.
- A user can register, sign in, create an organisation and invite a member.
- Cross-organisation access is denied in automated tests.

### Phase 2 — Founder workspace and campaign builder

**Planning effort:** 3–4 weeks  
**Priority:** P0

**Build**

- Organisation switcher and team settings.
- Project CRUD, category, stage, target customer, problem and hypothesis.
- Campaign CRUD and guarded state machine.
- Research templates:
  - Problem discovery.
  - Concept test.
  - Packaging/creative test.
  - Feature prioritisation.
  - Price acceptance.
  - Landing-page/message test.
- Versioned experiment definitions.
- Constrained initial question types:
  - Single choice.
  - Multiple choice.
  - Rating scale.
  - Short text.
  - Long text.
  - Simple ranking.
  - Image/concept choice.
- Conditional display/skip logic within an allow-listed schema.
- Asset upload intents, private object storage and scanning.
- Mobile-first respondent preview.
- Draft validation and campaign submission for moderation.
- One-time campaign purchase flow for BYOA campaigns.

**Exit criteria**

- A founder can create a project and campaign from a template.
- Campaign definitions have explicit schema versions.
- Published campaign versions are immutable.
- Respondent preview matches the published definition.
- Invalid or unsafe audience/question configuration is rejected server-side.
- Founder can see a one-time campaign price before checkout.

### Phase 3 — Audience, consent and respondent fieldwork

**Planning effort:** 3–4 weeks  
**Priority:** P0 for controlled pilot

**Build**

- Audience definition and server-side allow-listed rule DSL.
- Screener questions and quota dimensions.
- Recruitment source selection:
  - Founder-owned audience (BYOA).
  - HunchLabs/partner panel (only for approved and priced supply).
- Respondent profile with minimum required attributes.
- Consent notice and append-only consent records.
- Invitation and participation state machines.
- Responsive study listing and participation runner.
- One active participation per respondent/campaign policy.
- Duplicate, speed, consistency and suspicious-pattern signals.
- Moderation queue and manual review.
- Respondent incentive status and support path.

**Exit criteria**

- A controlled study can be launched using a founder-owned audience.
- A respondent sees study purpose, estimated duration, eligibility, incentive (if any) and privacy notice before starting.
- Consent and participation events are auditable.
- A submitted response cannot be silently edited.
- Quality rejection reasons and a support path are defined.
- Public panel acquisition does not launch until supplier terms and incentive operations are proven.

### Phase 4 — Campaign pricing, checkout, ledger and report delivery

**Planning effort:** 2–3 weeks  
**Priority:** P0/P1

**Build**

- Versioned price books with effective dates and currency.
- Campaign estimate and immutable quote snapshots.
- Quote line items: setup/platform, expert review, panel recruitment, incentive, add-ons, discounts and tax.
- Quote expiry and repricing rules.
- Hosted checkout integration.
- Verified payment webhooks and idempotency.
- Append-only payment, campaign-cost and respondent-incentive ledgers.
- Reservation and settlement of campaign budgets.
- Refund/unused-budget calculation and support workflow.
- Report generated from immutable response and experiment snapshots.
- Basic report sections:
  - Study objective and methodology.
  - Sample source and fieldwork dates.
  - Sample size and valid-completion count.
  - Respondent profile and quota fulfilment.
  - Question-level summaries.
  - Segment comparisons where sample size permits.
  - Open-text themes with traceability.
  - Limitations and next experiment suggestions.
- CSV export with PII restrictions.
- Invoice/receipt records and tax presentation subject to professional review.

**Exit criteria**

- Customer sees the total payable amount before checkout.
- Launched campaign uses the accepted price snapshot, not the current catalogue.
- Duplicate webhooks cannot double-credit a payment or double-reserve a budget.
- Campaign costs, payments, incentives and refunds reconcile to ledger records.
- A report can be reproduced from a stored source snapshot.

### Phase 5 — Paid pilot and operational learning

**Planning effort:** 3–4 weeks  
**Priority:** P1

**Pilot cohort**

- 5–10 founders or small businesses.
- Mix of BYOA and a limited, sourced consumer panel.
- At least two campaign templates and two audience types.
- Mix of one-time buyers and repeat-use candidates.
- Manual operations are acceptable; hidden manual costs are not.

**Pilot experiments**

- BYOA price test: ₹299 vs ₹499 vs ₹799 for equivalent deliverables.
- Expert review add-on test: ₹999 vs ₹1,499.
- Panel completion price test after supplier cost is known.
- One-time campaign purchase vs multi-campaign pack.
- Report usefulness and repeat intent.
- Respondent completion quality and incentive timing.

**Exit criteria**

- At least 5 paid campaigns complete end-to-end.
- No unexplained ledger imbalance.
- Valid-completion rate and replacement cost are known per segment/source.
- Per-campaign contribution is positive or the learning subsidy is explicit, capped and time-limited.
- At least 3 customers identify a concrete decision informed by the report.
- At least 2 customers express credible intent to run another study or buy a campaign pack.

### Phase 6 — Repeatability and commercial release

**Planning effort:** 4–6 weeks  
**Priority:** P1/P2

- Add multi-campaign packs after observing repeat demand.
- Add subscriptions only for users with recurring workflow needs.
- Add saved templates, campaign duplication and team collaboration.
- Improve audience estimate confidence and sample feasibility.
- Add usage limits and pre-launch cost alerts.
- Add AI-assisted question drafting and report summarisation with review controls.
- Add agency workspace only after inbound demand is observed.
- Build partner panel adapter and vendor performance dashboard.
- Add supplier cost and quality analytics.
- Add campaign history and comparison.
- Add support queue and service-level monitoring.

**Exit criteria**

- Repeat campaign rate is measurable.
- Contribution margin by recruitment source/segment is understood.
- Subscription retention is measured before subscription becomes a core revenue assumption.
- Supplier quality and delivery times meet documented thresholds.
- Operational workload per campaign is falling.

### Phase 7 — Scale only where evidence requires it

**Priority:** P2

Potential investments, each requiring an ADR and measurable trigger:

- Python/FastAPI service for statistical or ML workloads that benefit from Python libraries.
- Dedicated search engine when PostgreSQL search is demonstrably insufficient.
- Analytics warehouse when reporting materially affects transactional performance.
- Additional panel suppliers/markets when demand and utilisation justify integration.
- Mobile clients using the same versioned API.
- API keys, custom domains, white-label and enterprise SSO.
- Additional research methods such as interviews, diary studies or advanced pricing models.

---

## 4. Milestone gates

| Gate | Required evidence | Decision |
|---|---|---|
| G0: Problem confirmed | Founder interviews; real past spend; clear first buyer | Continue or narrow segment |
| G1: Economics understood | Supplier quotes; valid-complete definition; contribution model | Approve BYOA/panel scope |
| G2: Technical foundation | Auth, tenancy, CI, DB migrations and audit tests | Start founder workflow |
| G3: Study can run | Draft → approval → respondent → immutable response | Invite pilot users |
| G4: Money reconciles | Quote → payment → reserve → settlement/refund | Start paid campaigns |
| G5: Report is useful | Founder decision and follow-up action recorded | Commercial pilot |
| G6: Repeatability | Repeat usage, positive contribution and quality | Expand acquisition |

A phase is not complete merely because its screens exist. Exit criteria require working end-to-end behaviour and operational evidence.

---

## 5. Prioritised backlog

### P0 — Must work for first controlled launch

- Identity mapping from Supabase Auth.
- Organisation tenancy and RBAC.
- Project and campaign lifecycle.
- Versioned experiment definition.
- Question builder and respondent preview.
- BYOA recruitment.
- Consent and privacy notice version.
- Response capture and immutable submission.
- Basic quality checks and moderation.
- Basic report snapshot.
- Campaign estimate, quote snapshot and one-time checkout.
- Payment, campaign-cost and audit ledgers before taking money.
- Outbox and idempotent worker jobs.
- Support and incident runbooks.

### P1 — Needed for repeatable paid operation

- Paid panel recruitment.
- Supplier rate cards and reconciliation.
- Advanced quotas and screeners.
- Multi-campaign packs.
- Invoices, refunds and promotional credits.
- AI-assisted question drafting and theme summary.
- Team collaboration.
- Advanced exports and report comparison.
- Respondent payout workflow and dispute handling.
- Funnel and unit economics dashboard.

### P2 — Defer until demand exists

- Enterprise SSO and API keys.
- Agency multi-client workspaces.
- White-label reports and custom domains.
- Native mobile apps.
- Advanced conjoint/segmentation/longitudinal studies.
- Multiple analytics/search stores.
- Microservices or Kubernetes.
- Mandatory subscriptions for one-off founders.

---

## 6. Quality, security and operational requirements

- Tenant context is derived from authenticated membership; never trusted from a browser-supplied organisation ID.
- Published experiment versions and submitted answers are immutable.
- Financial ledgers are append-only; corrections are reversals.
- Payment webhooks are signature-verified and deduplicated by provider event ID.
- Every money-changing operation has an idempotency key.
- Every campaign launch uses an approved immutable quote.
- Every panel-sourced response is tied to a supplier/source and cost basis.
- Respondent PII is segregated and access logged.
- Data exports require fresh authorization and short-lived URLs.
- Logs redact tokens, phone/email, raw answers and sensitive attributes.
- AI outputs are not ground truth; material insights need evidence references and sample limitations.
- Backups are restored in a documented test before production launch.
- Define RPO/RTO, queue backlog alarms, failed-job replay, incident owner and support escalation.

---

## 7. Product analytics and launch dashboard

| Funnel | Event |
|---|---|
| Acquisition | `signup_started`, `signup_completed` |
| Activation | `organisation_created`, `project_created`, `campaign_draft_created` |
| Intent | `campaign_estimate_viewed`, `campaign_quote_created`, `campaign_quote_accepted` |
| Purchase | `checkout_started`, `payment_succeeded`, `payment_failed`, `refund_created` |
| Fieldwork | `campaign_launched`, `participation_started`, `response_submitted` |
| Quality | `response_accepted`, `response_rejected`, `quota_filled` |
| Value | `report_ready`, `report_viewed`, `decision_recorded` |
| Retention | `campaign_duplicated`, `campaign_relaunched`, `campaign_pack_purchased` |

Never send raw answers, contact information, precise birth dates or sensitive respondent attributes to general analytics providers.

---

## 8. Risks and mitigations

| Risk | Why it matters | Mitigation |
|---|---|---|
| Founders will not pay for a builder | Free tools are substitutes | BYOA free/low-cost entry; charge for quality, assistance and outcomes |
| Panel supply costs exceed selling price | Variable cost can destroy margin | Supplier quotes, live cost book, minimum margin and no unlimited plans |
| Poor panel quality | Bad research damages trust | Verification, screeners, quality review and clear replacement rules |
| Low repeat use | Monthly subscription churn | Campaign-first pricing; sell packs only after repeat behaviour appears |
| Survey results overclaim certainty | Founder may make costly decisions | Show sample, source, uncertainty and method limitations |
| Fraud or duplicate respondents | Incentive leakage and biased data | Risk signals, dedupe, quotas and manual review |
| Privacy/legal obligations | Respondent data creates liability | Data minimisation, notices, retention, processor terms and counsel review |
| Too much scope | Delays useful launch | Strict P0/P1/P2 gates; defer mobile and enterprise |
| Unit economics hidden by manual work | Pilot may appear falsely profitable | Track labour minutes, support, replacement and payment fees per study |

---

## 9. Definition of MVP success

The first MVP is successful when a founder can:

1. Create a workspace and product project.
2. Configure a research campaign from a relevant template.
3. Use their own audience at a transparent low one-time cost.
4. See and accept an itemised estimate before paid recruitment.
5. Submit for moderation and launch.
6. Receive consented, quality-reviewed responses.
7. View a transparent report with limitations and next steps.
8. Understand exactly what was charged and what happened to unused funds.

The business is ready to expand only when it demonstrates repeat demand, acceptable research quality and positive campaign-level contribution economics.

---

## 10. Related documents

- `pricing-model.md` — monetisation, willingness-to-pay hypotheses and campaign unit economics.
- `database-schema.md` — relational model and financial ledger design.
- `api-specification.md` — API contracts and workflows.
- `HunchLabs_Monorepo_Architecture_Tech_Stack_v1.1.docx` — architecture baseline.
- `01_HunchLabs_Complete_PRD.docx` — functional requirements and product scope.
