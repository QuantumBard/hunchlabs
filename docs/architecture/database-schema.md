# HunchLabs — Database Schema Specification

**File:** `database-schema.md`  
**Version:** 1.0  
**Date:** 14 December 2026  
**Architecture:** NestJS modular monolith · Supabase PostgreSQL · Prisma · Redis/BullMQ  
**Status:** Logical schema baseline. Implement migrations only after reviewing constraints, retention and legal requirements.

---

## 1. Design principles

1. PostgreSQL is the durable source of truth.
2. Prisma is the persistence adapter; Prisma-generated types must not leak into domain/application packages.
3. Every tenant-owned entity carries `organisation_id` directly or has a mandatory, tested path to its organisation.
4. `organisation_id` is derived from authenticated membership, never trusted from browser input.
5. All records use UUID primary keys; UUIDv7 is preferred where supported by the selected runtime/database tooling.
6. Store timestamps as `timestamptz` in UTC.
7. Store money as integer minor units (paise for INR) with ISO currency code. Never use floating point.
8. Published campaign versions, submitted responses and financial ledgers are immutable.
9. Flexible JSONB data must include a schema version and be validated by Zod before persistence.
10. External provider events are deduplicated and idempotent.
11. Supabase Auth owns authentication identity; HunchLabs stores internal user and membership data, not passwords.
12. Panel PII must be restricted and access audited.

---

## 2. Naming and common conventions

Logical names below use `snake_case`; Prisma model names may use PascalCase and map to table names using `@@map`.

Common columns for mutable business tables:

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `created_at` | `timestamptz` | Default `now()` |
| `updated_at` | `timestamptz` | Updated by application/ORM |
| `created_by_id` | `uuid` nullable | Actor, where applicable |
| `archived_at` | `timestamptz` nullable | Soft archive for selected entities |

Do not add `organisation_id` to global identity tables such as `users`. Add it to tenant-owned rows.

### 2.1 Money representation

- `amount_minor BIGINT` stores minor currency units.
- `currency CHAR(3)` stores ISO 4217 code, default `INR` for India launch.
- ₹499 is stored as `49900` paise.
- Every amount includes a clear semantic name: `subtotal_minor`, `tax_minor`, `total_minor`, `unit_price_minor`, `supplier_cost_minor`.
- Store tax rate/snapshot as decimal or basis points with tax regime metadata; do not recompute historical invoices from current rates.

---

## 3. Entity domains

| Domain | Main tables |
|---|---|
| Identity | `users`, `user_identities` |
| Workspace | `organisations`, `memberships`, `invitations`, `api_keys` |
| Research workspace | `categories`, `projects`, `project_notes`, `assets` |
| Campaign | `campaigns`, `campaign_versions`, `campaign_assets` |
| Experiment | `experiment_templates`, `experiment_definitions` |
| Audience | `audience_definitions`, `audience_quotas`, `screeners` |
| Panel/respondent | `panel_profiles`, `consent_records`, `segment_memberships`, `suppression_records` |
| Fieldwork | `panel_suppliers`, `supplier_rate_cards`, `invitations`, `participations`, `participation_events` |
| Responses | `responses`, `response_answers`, `quality_reviews`, `response_events` |
| Pricing/order | `price_books`, `price_book_items`, `campaign_quotes`, `campaign_quote_items`, `campaign_orders` |
| Payments/finance | `payments`, `payment_events`, `invoices`, `campaign_budget_ledger`, `campaign_cost_entries`, `credit_ledger`, `respondent_incentive_ledger` |
| Insights | `reports`, `report_versions`, `metric_snapshots`, `insight_themes` |
| Trust/platform | `moderation_cases`, `audit_logs`, `outbox_events`, `webhook_events`, `notifications`, `feature_flags`, `support_tickets` |

---

## 4. Identity and workspace

### 4.1 `users`

Internal user profile mapped to Supabase Auth.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `auth_provider` | VARCHAR(32) | e.g. `supabase` |
| `auth_subject_id` | VARCHAR(128) | Unique provider subject |
| `email_normalized` | CITEXT nullable | Unique where present |
| `email_verified_at` | TIMESTAMPTZ nullable | |
| `phone_e164` | VARCHAR(20) nullable | Unique where present |
| `phone_verified_at` | TIMESTAMPTZ nullable | |
| `name` | VARCHAR(160) nullable | |
| `avatar_asset_id` | UUID nullable | FK assets when applicable |
| `locale` | VARCHAR(16) | Default `en-IN` |
| `status` | ENUM | `ACTIVE`, `SUSPENDED`, `DELETED` |
| `created_at`, `updated_at` | TIMESTAMPTZ | |

**Indexes:** unique `auth_provider + auth_subject_id`; unique normalised email where not null; unique phone where not null; `status`.

Do not store password hashes if Supabase Auth is the identity provider.

### 4.2 `user_identities`

Optional provider mapping if account linking is required.

`id`, `user_id FK`, `provider`, `provider_subject_id`, `created_at`. Unique `(provider, provider_subject_id)`.

### 4.3 `organisations`

`id`, `name`, `slug`, `legal_name`, `organisation_type`, `website`, `logo_asset_id`, `gstin nullable`, `verification_status`, `created_by_id`, `created_at`, `updated_at`.

**Constraints/indexes:** unique slug; GSTIN unique when supplied; index `created_by_id`.

### 4.4 `memberships`

`id`, `organisation_id FK`, `user_id FK`, `role`, `status`, `joined_at`, `created_at`, `updated_at`.

Roles: `OWNER`, `ADMIN`, `RESEARCHER`, `ANALYST`, `VIEWER`.

Unique `(organisation_id, user_id)`; indexes `(user_id, status)` and `(organisation_id, role, status)`.

### 4.5 `invitations`

`id`, `organisation_id`, `email_normalized`, `role`, `token_hash`, `invited_by_id`, `expires_at`, `accepted_at`, `revoked_at`, `created_at`.

Never store invitation token in plaintext. Index expiry and organisation/status. Enforce one active invitation per normalised email/organisation policy.

### 4.6 `api_keys`

Deferred until external API clients are launched.

`id`, `organisation_id`, `name`, `prefix`, `secret_hash`, `scopes JSONB`, `last_used_at`, `expires_at`, `revoked_at`, `created_by_id`.

Never store plaintext secret. Unique prefix; audit creation and revocation.

---

## 5. Projects, campaigns and experiments

### 5.1 `categories`

`id`, `parent_id nullable`, `slug`, `name`, `description`, `status`, `config JSONB`. Unique slug; hierarchical index on parent.

### 5.2 `projects`

`id`, `organisation_id`, `owner_id`, `category_id nullable`, `name`, `slug`, `description`, `stage`, `target_customer`, `problem_statement`, `hypothesis`, `status`, `metadata JSONB`, `created_at`, `updated_at`, `archived_at`.

Indexes:
- `(organisation_id, status, updated_at DESC)`
- `(organisation_id, category_id)`
- unique `(organisation_id, slug)`.

### 5.3 `campaigns`

One research study/campaign under a project.

`id`, `organisation_id`, `project_id`, `name`, `objective`, `research_method`, `recruitment_source`, `status`, `current_version_id nullable`, `starts_at`, `ends_at`, `target_completes`, `accepted_completes`, `budget_minor nullable`, `currency`, `created_by_id`, `submitted_at`, `approved_at`, `launched_at`, `completed_at`, `created_at`, `updated_at`.

`recruitment_source`: `BYOA`, `HUNCHLABS_PANEL`, `PARTNER_PANEL`, `MIXED`.

`status`: `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `SCHEDULED`, `LIVE`, `PAUSED`, `COMPLETED`, `REJECTED`, `CANCELLED`.

Indexes: `(organisation_id, status, created_at DESC)`, `(project_id, created_at DESC)`, `(status, starts_at)`.

### 5.4 `campaign_versions`

Immutable definition snapshot.

`id`, `campaign_id`, `version INT`, `schema_version INT`, `definition JSONB`, `checksum`, `published_at nullable`, `created_by_id`, `created_at`.

Unique `(campaign_id, version)`. Published rows cannot be updated; create a new version for changes.

### 5.5 `experiment_templates`

`id`, `code`, `name`, `description`, `category_id nullable`, `objective`, `schema_version`, `definition JSONB`, `visibility`, `is_active`, `created_at`, `updated_at`.

Template updates must not change campaigns already created from an older template.

### 5.6 `experiment_definitions`

Reusable organisation/private experiment blocks where needed.

`id`, `organisation_id nullable`, `name`, `type`, `schema_version`, `definition JSONB`, `visibility`, `created_by_id`, `created_at`, `updated_at`.

Validate JSONB with versioned Zod schemas.

### 5.7 `campaign_assets` and `assets`

`assets`: `id`, `organisation_id`, `uploaded_by_id`, `storage_provider`, `storage_key`, `mime_type`, `size_bytes`, `checksum`, `scan_status`, `visibility`, `created_at`.

`campaign_assets`: `id`, `campaign_id`, `asset_id`, `role`, `alt_text`, `display_order`.

Never expose storage keys. Use short-lived signed URLs after authorization and scan approval.

---

## 6. Audience, panel and consent

### 6.1 `audience_definitions`

`id`, `organisation_id`, `name`, `schema_version`, `definition JSONB`, `created_by_id`, `created_at`, `updated_at`.

The DSL must use a server-side allow-list of fields and operators. Never accept arbitrary SQL, Prisma filters or executable expressions.

### 6.2 `audience_quotas`

`id`, `campaign_id`, `dimension`, `bucket_key`, `target_count`, `reserved_count`, `accepted_count`, `created_at`, `updated_at`.

Unique `(campaign_id, dimension, bucket_key)`. Quota updates require atomic reservation/settlement logic.

### 6.3 `screeners`

`id`, `campaign_id`, `question_key`, `definition JSONB`, `rules JSONB`, `order_index`, `created_at`.

Screeners should be included in the immutable campaign version. Avoid storing sensitive traits without approved purpose and notice.

### 6.4 `panel_profiles`

Restricted respondent profile.

`id`, `user_id UNIQUE`, `age_band`, `city_id nullable`, `state_code`, `languages JSONB`, `interests JSONB`, `profile_status`, `last_verified_at`, `created_at`, `updated_at`.

Do not request exact DOB or precise location by default. Separate direct identifiers/contact fields from analytics profile.

### 6.5 `consent_records`

Append-only: `id`, `user_id`, `purpose`, `notice_version`, `status`, `source`, `captured_at`, `withdrawn_at nullable`, `metadata JSONB`.

A new consent event creates a new record/event; do not overwrite the historical record.

### 6.6 `segment_memberships`

`id`, `panel_profile_id`, `segment_key`, `source`, `confidence`, `expires_at`, `created_at`.

Do not infer sensitive traits. Record source and expiry for derived segments.

### 6.7 `suppression_records`

`id`, `user_id`, `reason_code`, `scope`, `created_at`, `expires_at nullable`, `created_by_id nullable`.

Blocks invitations for opt-out, complaints, fraud or quality restrictions.

---

## 7. Suppliers, fieldwork and responses

### 7.1 `panel_suppliers`

`id`, `name`, `status`, `contract_reference`, `default_currency`, `supports_screening`, `supports_replacements`, `data_processing_terms_version`, `created_at`, `updated_at`.

Do not expose supplier commercial details to founders except as allowed in the customer quote.

### 7.2 `supplier_rate_cards`

`id`, `supplier_id`, `country_code`, `audience_code`, `segment_definition JSONB`, `method`, `duration_band`, `incidence_band nullable`, `supplier_cost_minor`, `currency`, `screenout_cost_minor nullable`, `replacement_policy JSONB`, `effective_from`, `effective_to nullable`, `created_at`.

Index supplier, country, audience and effective dates. Rate-card history must be retained.

### 7.3 `invitations`

`id`, `organisation_id`, `campaign_id`, `respondent_user_id nullable`, `supplier_id nullable`, `channel`, `status`, `source`, `sent_at`, `expires_at`, `created_at`.

Unique invitation policy key to prevent duplicate campaign/respondent invites. Do not store raw phone/email in broad research tables.

### 7.4 `participations`

`id`, `campaign_id`, `respondent_user_id nullable`, `supplier_id nullable`, `supplier_reference_hash nullable`, `status`, `started_at`, `submitted_at`, `duration_seconds`, `assigned_variant`, `quality_status`, `created_at`, `updated_at`.

One active participation per campaign/respondent according to policy. Supplier reference should be tokenised/hashed where possible.

Participation states: `INVITED`, `OPENED`, `SCREENING`, `ELIGIBLE`, `IN_PROGRESS`, `SUBMITTED`, `ACCEPTED`, `REJECTED`, `FLAGGED`, `EXPIRED`.

### 7.5 `participation_events`

`id`, `participation_id`, `event_type`, `occurred_at`, `payload JSONB`. Append-only.

### 7.6 `responses`

`id`, `participation_id UNIQUE`, `campaign_version_id`, `status`, `submitted_at`, `quality_status`, `metadata JSONB`, `created_at`.

Submitted answers are immutable. A correction is a separately audited annotation or new participation, never a silent edit.

### 7.7 `response_answers`

`id`, `response_id`, `question_key`, `value JSONB`, `display_order`.

Unique `(response_id, question_key)` unless a question type explicitly supports repeated answers with a response item table.

### 7.8 `quality_reviews`

`id`, `response_id`, `automated_flags JSONB`, `reviewer_id nullable`, `outcome`, `reason_code`, `notes_restricted`, `reviewed_at`, `created_at`.

Preserve review history. Predefine acceptance criteria before fieldwork.

### 7.9 `response_events`

`id`, `participation_id`, `event_type`, `occurred_at`, `payload JSONB`. Append-only; partition only if measured volume requires it.

---

## 8. Campaign-based pricing, quote and order schema

This is a first-class domain, not just fields on `campaigns`. Every campaign price shown to a founder must be reproducible and auditable.

### 8.1 `price_books`

Versioned catalogue by region/currency.

`id`, `code`, `country_code`, `currency`, `version`, `status`, `effective_from`, `effective_to nullable`, `created_by_id`, `created_at`.

Unique `(code, country_code, currency, version)`. Never update a price book that has already been used for an accepted quote.

### 8.2 `price_book_items`

`id`, `price_book_id`, `item_code`, `name`, `description`, `billing_unit`, `unit_price_minor`, `currency`, `tax_code nullable`, `rules JSONB`, `is_active`, `created_at`.

Examples of `item_code`:
- `BYOA_CAMPAIGN_LITE`
- `BYOA_CAMPAIGN_PLUS`
- `EXPERT_CAMPAIGN_REVIEW`
- `PANEL_BROAD_CONSUMER`
- `PANEL_TARGETED_CONSUMER`
- `PANEL_B2B`
- `MANAGED_RESEARCH_DESIGN`

### 8.3 `campaign_quotes`

Immutable customer-facing estimate/quote.

`id`, `quote_number`, `organisation_id`, `campaign_id`, `price_book_id`, `price_book_version`, `status`, `currency`, `subtotal_minor`, `discount_minor`, `tax_minor`, `total_minor`, `pricing_snapshot JSONB`, `valid_until`, `requested_by_id`, `accepted_by_id nullable`, `accepted_at nullable`, `created_at`.

Statuses: `DRAFT`, `ISSUED`, `ACCEPTED`, `EXPIRED`, `SUPERSEDED`, `CANCELLED`.

Unique quote number. Index `(organisation_id, created_at DESC)`, `(campaign_id, created_at DESC)`, `(status, valid_until)`.

### 8.4 `campaign_quote_items`

`id`, `quote_id`, `line_type`, `item_code`, `description`, `quantity`, `unit_price_minor`, `line_subtotal_minor`, `tax_rate_snapshot`, `tax_minor`, `total_minor`, `metadata_snapshot JSONB`, `created_at`.

Line types: `PLATFORM_FEE`, `EXPERT_SERVICE`, `PANEL_RECRUITMENT`, `RESPONDENT_INCENTIVE`, `QUALITY_OPERATIONS`, `ADD_ON`, `DISCOUNT`, `TAX`, `OTHER`.

Store the item/price snapshot. Do not calculate old quote lines from current catalogue prices.

### 8.5 `campaign_orders`

An accepted quote becomes an order.

`id`, `order_number`, `organisation_id`, `campaign_id`, `quote_id UNIQUE`, `status`, `currency`, `subtotal_minor`, `tax_minor`, `total_minor`, `paid_minor`, `refunded_minor`, `created_at`, `updated_at`.

Statuses: `PENDING_PAYMENT`, `PAID`, `PARTIALLY_REFUNDED`, `REFUNDED`, `CANCELLED`, `PAYMENT_FAILED`.

### 8.6 `payments`

`id`, `order_id`, `provider`, `provider_payment_id nullable`, `provider_checkout_id nullable`, `amount_minor`, `currency`, `status`, `idempotency_key`, `paid_at nullable`, `failure_code nullable`, `created_at`, `updated_at`.

Unique idempotency key; unique `(provider, provider_payment_id)` where populated.

### 8.7 `payment_events`

`id`, `provider`, `provider_event_id`, `event_type`, `payload_hash`, `signature_valid`, `status`, `received_at`, `processed_at nullable`.

Unique `(provider, provider_event_id)`. Store minimal payload or encrypted payload under retention controls; never blindly trust client redirects.

### 8.8 `campaign_budget_ledger`

Append-only budget reservation/settlement ledger.

`id`, `organisation_id`, `campaign_id`, `order_id`, `entry_type`, `amount_minor`, `currency`, `reference_type`, `reference_id`, `idempotency_key`, `created_at`.

Entry types: `FUNDS_RESERVED`, `SUPPLIER_COST`, `INCENTIVE_COST`, `PLATFORM_REVENUE`, `REFUND_DUE`, `REFUND_PAID`, `RELEASED_UNUSED`, `ADJUSTMENT_REVERSAL`.

Unique idempotency key. Corrections use reversal entries, not updates/deletes.

### 8.9 `campaign_cost_entries`

Internal actual-cost tracking (not customer balance).

`id`, `organisation_id`, `campaign_id`, `supplier_id nullable`, `cost_type`, `amount_minor`, `currency`, `quantity nullable`, `unit_cost_minor nullable`, `source_reference nullable`, `occurred_at`, `metadata JSONB`, `created_at`.

Cost types include `PANEL_SUPPLIER`, `RESPONDENT_INCENTIVE`, `SCREENOUT`, `REPLACEMENT`, `PAYMENT_FEE`, `PAYOUT_FEE`, `MANUAL_OPERATIONS`, `REFUND`, `OTHER`.

This table enables contribution reporting per campaign and supplier.

### 8.10 `credit_ledger`

Use only for promotional or contractual campaign entitlements initially—not a cash wallet.

`id`, `organisation_id`, `entry_type`, `amount_minor`, `currency`, `reference_type`, `reference_id`, `idempotency_key`, `expires_at nullable`, `created_at`.

Entries: `PROMOTIONAL_CREDIT_GRANTED`, `PROMOTIONAL_CREDIT_CONSUMED`, `PROMOTIONAL_CREDIT_EXPIRED`, `REVERSAL`. Define terms for expiry and transfer before sale.

### 8.11 `invoices`

`id`, `organisation_id`, `order_id`, `invoice_number`, `seller_legal_entity`, `buyer_snapshot JSONB`, `subtotal_minor`, `tax_minor`, `total_minor`, `currency`, `status`, `issued_at`, `due_at nullable`, `created_at`.

Unique invoice number per seller/legal entity. Tax fields are stored as a snapshot and must be reviewed by an Indian tax professional.

### 8.12 `respondent_incentive_ledger`

Append-only respondent payable/paid/reversed entries.

`id`, `respondent_user_id`, `participation_id`, `campaign_id`, `entry_type`, `amount_minor`, `currency`, `provider_reference nullable`, `idempotency_key`, `status`, `created_at`, `settled_at nullable`.

Unique idempotency key. Do not use the platform's promotional-credit ledger to represent respondent cash liabilities.

---

## 9. Reports and insights

### 9.1 `reports`

`id`, `organisation_id`, `campaign_id`, `current_version_id nullable`, `status`, `generated_at`, `created_at`, `updated_at`.

Statuses: `QUEUED`, `GENERATING`, `READY`, `FAILED`, `SUPERSEDED`.

### 9.2 `report_versions`

`id`, `report_id`, `version`, `data_snapshot JSONB`, `narrative JSONB`, `generated_by`, `model_version nullable`, `source_campaign_version_id`, `created_at`.

Immutable snapshot. Include method, source, fieldwork dates, valid sample, exclusions, limitations and report generator version.

### 9.3 `metric_snapshots`

`id`, `campaign_id`, `metric_key`, `dimension_key nullable`, `dimension_value nullable`, `value_numeric nullable`, `value_json nullable`, `sample_size`, `calculated_at`.

### 9.4 `insight_themes`

`id`, `report_version_id`, `theme_key`, `label`, `summary`, `evidence_reference JSONB`, `confidence nullable`, `created_at`.

Every material AI-assisted theme must be linked to response/question evidence. No unsupported inference.

---

## 10. Trust, audit and platform tables

### 10.1 `moderation_cases`

`id`, `subject_type`, `subject_id`, `organisation_id nullable`, `policy_code`, `status`, `assigned_to_id nullable`, `decision nullable`, `founder_visible_notes nullable`, `internal_notes_restricted nullable`, `created_at`, `updated_at`, `closed_at nullable`.

Keep internal operational notes separate from founder-visible notes.

### 10.2 `audit_logs`

`id`, `actor_id nullable`, `organisation_id nullable`, `action`, `resource_type`, `resource_id`, `request_id`, `metadata JSONB`, `created_at`.

Append-only. Audit membership/role changes, exports, report access where required, moderation, payments, refunds, quote overrides and data requests. Never store secrets or raw respondent answers in metadata.

### 10.3 `outbox_events`

`id`, `aggregate_type`, `aggregate_id`, `event_type`, `payload JSONB`, `occurred_at`, `published_at nullable`, `attempt_count`, `last_error nullable`.

Insert in the same DB transaction as the domain change. Publisher and consumers must be idempotent.

### 10.4 `webhook_events`

`id`, `provider`, `event_id`, `signature_valid`, `payload_hash`, `received_at`, `processed_at nullable`, `status`.

Unique `(provider, event_id)`.

### 10.5 `notifications`

`id`, `user_id`, `organisation_id nullable`, `channel`, `template_key`, `status`, `provider_message_id nullable`, `sent_at nullable`, `created_at`.

Apply consent and notification preferences.

### 10.6 `feature_flags`

`id`, `key`, `enabled`, `rules JSONB`, `updated_by_id`, `updated_at`. Server-side only; audit sensitive flag changes.

### 10.7 `support_tickets`

`id`, `organisation_id nullable`, `user_id nullable`, `campaign_id nullable`, `category`, `priority`, `status`, `subject`, `description`, `assigned_to_id nullable`, `created_at`, `updated_at`, `resolved_at nullable`.

Restrict respondent and founder data according to support role.

---

## 11. Relationships

```mermaid
erDiagram
  USERS ||--o{ MEMBERSHIPS : joins
  ORGANISATIONS ||--o{ MEMBERSHIPS : has
  ORGANISATIONS ||--o{ PROJECTS : owns
  PROJECTS ||--o{ CAMPAIGNS : contains
  CAMPAIGNS ||--o{ CAMPAIGN_VERSIONS : versions
  CAMPAIGNS ||--o{ AUDIENCE_QUOTAS : constrains
  CAMPAIGNS ||--o{ INVITATIONS : sends
  CAMPAIGNS ||--o{ PARTICIPATIONS : receives
  PARTICIPATIONS ||--o| RESPONSES : produces
  RESPONSES ||--o{ RESPONSE_ANSWERS : contains
  CAMPAIGNS ||--o{ CAMPAIGN_QUOTES : priced_by
  CAMPAIGN_QUOTES ||--o{ CAMPAIGN_QUOTE_ITEMS : contains
  CAMPAIGN_QUOTES ||--o| CAMPAIGN_ORDERS : accepted_as
  CAMPAIGN_ORDERS ||--o{ PAYMENTS : paid_by
  CAMPAIGNS ||--o{ CAMPAIGN_BUDGET_LEDGER : records
  CAMPAIGNS ||--o{ CAMPAIGN_COST_ENTRIES : costs
  CAMPAIGNS ||--o{ REPORTS : produces
  REPORTS ||--o{ REPORT_VERSIONS : versions
```

---

## 12. Critical database invariants

1. No tenant-owned read/write without authenticated organisation membership.
2. `campaign.organisation_id` must match its parent project's organisation.
3. Quote organisation/campaign must match the campaign order organisation/campaign.
4. An accepted quote is immutable. New scope or price means a new quote.
5. A campaign cannot launch unless moderation is approved and its required order is paid/approved for invoicing.
6. A campaign cannot exceed funded/reserved budget without an explicit audited amendment.
7. Every payment webhook is unique by provider/event ID.
8. Every credit, payment, incentive and budget-ledger operation is idempotent.
9. A submitted response and its answers are immutable.
10. A respondent must have valid consent for the relevant participation purpose.
11. A quota reservation must be atomic and cannot cause over-allocation under concurrent requests.
12. Supplier cost and respondent incentive liabilities are separate ledger/cost items.
13. Promotional credits are not cash and must not be used to represent refundable customer money.
14. Financial corrections use reversal or adjustment entries.
15. Quote and invoice snapshots preserve historical amounts and tax assumptions.

---

## 13. Indexing and partitioning

Start with targeted B-tree indexes:

- `projects(organisation_id, status, updated_at DESC)`
- `campaigns(organisation_id, status, created_at DESC)`
- `campaigns(project_id, created_at DESC)`
- `campaign_versions(campaign_id, version UNIQUE)`
- `participations(campaign_id, status, submitted_at)`
- `responses(campaign_version_id, quality_status, submitted_at)`
- `campaign_quotes(organisation_id, created_at DESC)`
- `campaign_quotes(campaign_id, status, created_at DESC)`
- `payments(provider, provider_payment_id UNIQUE)`
- `payment_events(provider, provider_event_id UNIQUE)`
- `campaign_cost_entries(campaign_id, occurred_at)`
- `outbox_events(published_at, occurred_at)`
- `audit_logs(organisation_id, resource_type, resource_id, created_at DESC)`

Do not partition tables prematurely. Consider time partitioning high-volume append-only event tables only after real size/query evidence.

---

## 14. Privacy and retention

- Keep direct identifiers separate from response analytics wherever possible.
- Use pseudonymous respondent references in reports.
- Restrict access to raw PII and audit every privileged access.
- Store consent notice version, purpose and capture timestamp.
- Support consent withdrawal and data-subject request workflows.
- Define retention by record category and legal purpose with counsel.
- Preserve records required for finance/audit while minimising unrelated profile/response data.
- Do not place raw PII, credentials or full answer payloads into logs or general analytics.
- Define deletion, anonymisation and legal-hold behaviour before public launch.

---

## 15. Prisma implementation notes

- Model enum values explicitly; avoid status as arbitrary text.
- Use `@db.Uuid`, `@db.Timestamptz(6)`, `BigInt` for minor units and `Json` only for versioned/validated flexible data.
- Use composite unique constraints for tenant ownership and idempotency.
- Add PostgreSQL partial indexes/check constraints in SQL migrations where Prisma schema cannot express the exact invariant.
- Keep Prisma types inside `packages/database`.
- Repository methods accept authenticated tenant context.
- Use transactions for quote acceptance/order creation, payment posting, quota reservation, campaign launch and budget settlement.
- Use separate pooled runtime and migration-safe connection configuration for Supabase.
- Use RLS only as defence in depth after a tested database role/session context has been designed.

---

## 16. Implementation order

1. Identity, organisations, memberships and audit.
2. Projects, campaigns, versions and assets.
3. Audience definitions, panel profiles and consent.
4. Invitations, participations, responses and quality.
5. Price books, quotes, quote items, orders and payments.
6. Campaign budget/cost and respondent incentive ledgers.
7. Reports and immutable snapshots.
8. Moderation, notifications, support and platform operations.

Do not enable real payments before quote snapshots, idempotency, refunds, campaign budget accounting and reconciliation are implemented.
