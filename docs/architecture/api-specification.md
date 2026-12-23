# HunchLabs — API Specification

**File:** `api-specification.md`  
**Version:** 1.0  
**Date:** 14 December 2026  
**API style:** REST · JSON · OpenAPI-first · `/v1`  
**Backend:** NestJS (standard Node adapter by default) · Zod validation · Prisma/PostgreSQL  
**Status:** Contract baseline for MVP implementation; exact schemas should be generated and versioned in OpenAPI.

---

## 1. API principles

- REST API with `/v1` prefix.
- OpenAPI is the published contract and the source for generated TypeScript clients.
- Shared Zod schemas live in `packages/contracts`.
- NestJS must invoke Zod validation using a tested pipe or equivalent integration.
- Domain/application packages remain independent of HTTP and Prisma.
- All tenant-owned endpoints require membership and resource-level authorization.
- Never trust browser-provided `organisationId`, `userId`, role, entitlements, price, credit balance or supplier cost.
- Cursor pagination for large collections; bounded page sizes.
- Mutating requests return a request ID and safe error envelope.
- Use `Idempotency-Key` for payment, quote acceptance, campaign launch, refund and other retry-sensitive operations.
- Payment webhooks are signed and idempotent.
- Campaign price is server-calculated and snapshotted. Client-submitted prices are ignored.
- All dates are ISO 8601 timestamps; store UTC.
- Money is returned in integer minor units with ISO currency code.

Base URL examples:

- Local: `http://localhost:4000`
- Production: `https://api.<your-domain>/v1`

---

## 2. Authentication and request context

### 2.1 Authentication

Supabase Auth handles identity. The web client maintains its secure session. The API validates the presented access token and maps the verified subject to an internal `users` row.

For authenticated routes:

```http
Authorization: Bearer <supabase_access_token>
Content-Type: application/json
```

For server-managed web sessions, the BFF/session boundary may forward a validated token to the API. Do not expose Supabase service-role credentials to the browser.

### 2.2 Organisation context

The active organisation may be selected by route or header for convenience, but it is **not an authorization claim**.

```http
X-Organisation-Id: <uuid>
```

The API must:
1. Verify the authenticated user.
2. Verify active membership in that organisation.
3. Resolve the member role/permissions server-side.
4. Scope every query and mutation.
5. Check resource ownership and parent-child organisation consistency.

A guessed organisation UUID must never grant access.

### 2.3 Roles

Organisation roles:
- `OWNER`
- `ADMIN`
- `RESEARCHER`
- `ANALYST`
- `VIEWER`

Platform roles are separate:
- `MODERATOR`
- `SUPPORT`
- `FINANCE`
- `SUPER_ADMIN`

Use permission strings internally, e.g. `campaign:read`, `campaign:write`, `campaign:submit`, `campaign:launch`, `billing:read`, `billing:manage`, `report:export`, `member:manage`.

Deny by default.

---

## 3. Common conventions

### 3.1 Pagination

Request:

```http
GET /v1/projects?limit=20&cursor=<opaque_cursor>
```

Response:

```json
{
  "data": [],
  "page": {
    "nextCursor": null,
    "hasMore": false,
    "limit": 20
  },
  "requestId": "req_..."
}
```

Default `limit=20`, maximum `limit=100`. Cursor is opaque and scoped to the authenticated tenant/filter.

### 3.2 Success envelope

Single-resource response:

```json
{
  "data": {
    "id": "uuid",
    "name": "Concept validation"
  },
  "requestId": "req_..."
}
```

### 3.3 Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid fields.",
    "fieldErrors": [
      {
        "path": "targetCompletes",
        "code": "too_small",
        "message": "Target completes must be greater than zero."
      }
    ],
    "details": null
  },
  "requestId": "req_..."
}
```

Common HTTP statuses:
- `400` malformed request / invalid transition.
- `401` unauthenticated.
- `403` authenticated but not allowed.
- `404` absent or intentionally hidden tenant resource.
- `409` conflict / stale version / idempotency conflict.
- `422` semantically invalid campaign/audience.
- `429` rate limit.
- `502` upstream provider error.
- `503` temporary dependency/service unavailability.

Do not leak stack traces, SQL, provider secrets or another tenant's resource existence.

### 3.4 Idempotency

For money or irreversible commands:

```http
Idempotency-Key: <client-generated-unique-key>
```

The server stores the key, actor, operation, request hash and result. Reusing a key with a different payload returns `409 IDEMPOTENCY_KEY_REUSED`.

---

## 4. API resource map

| Module | Resource |
|---|---|
| Identity | Auth callback/session context |
| Workspace | Organisations, memberships, invitations |
| Projects | Projects and assets |
| Campaigns | Campaigns, lifecycle, versions |
| Experiments | Templates and validation |
| Audience | Definitions, estimates and quotas |
| Pricing | Estimates, quotes, quote items |
| Orders | Campaign orders and checkout |
| Payments | Payment status, webhooks and refunds |
| Respondent | Studies, consent, participation, responses |
| Reports | Reports, versions and exports |
| Billing | Invoices, payment history, promotional ledger |
| Admin | Moderation, support, supplier operations |

---

## 5. Workspace and project endpoints

### 5.1 Organisations

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/organisations` | Authenticated | List current user's memberships |
| `POST` | `/organisations` | Authenticated | Create organisation and OWNER membership |
| `GET` | `/organisations/:organisationId` | Member | Get workspace |
| `PATCH` | `/organisations/:organisationId` | `workspace:manage` | Update workspace |
| `GET` | `/organisations/:organisationId/members` | `member:read` | List members |
| `POST` | `/organisations/:organisationId/invitations` | `member:manage` | Invite member |
| `POST` | `/invitations/:token/accept` | Authenticated | Accept invitation |
| `DELETE` | `/organisations/:organisationId/members/:membershipId` | `member:manage` | Revoke/remove membership |

Create organisation:

```json
{
  "name": "Acme Foods",
  "slug": "acme-foods",
  "organisationType": "STARTUP"
}
```

The server creates the current user as `OWNER`. Never accept owner user ID from the payload.

### 5.2 Projects

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/projects` | `project:read` | List tenant projects |
| `POST` | `/projects` | `project:write` | Create project |
| `GET` | `/projects/:projectId` | `project:read` | Project detail |
| `PATCH` | `/projects/:projectId` | `project:write` | Update project |
| `POST` | `/projects/:projectId/duplicate` | `project:write` | Duplicate project |
| `POST` | `/projects/:projectId/archive` | `project:archive` | Archive project |
| `GET` | `/projects/:projectId/campaigns` | `campaign:read` | List project campaigns |

Create project:

```json
{
  "name": "Healthy snack concept",
  "categoryId": "uuid",
  "stage": "IDEA",
  "targetCustomer": "Urban office workers",
  "problemStatement": "Need convenient high-protein snacks",
  "hypothesis": "Customers will pay a premium for convenient protein snacks"
}
```

---

## 6. Campaign and experiment endpoints

### 6.1 Campaigns

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/projects/:projectId/campaigns` | `campaign:read` | List |
| `POST` | `/projects/:projectId/campaigns` | `campaign:write` | Create draft |
| `GET` | `/campaigns/:campaignId` | `campaign:read` | Detail |
| `PATCH` | `/campaigns/:campaignId` | `campaign:write` | Update draft fields |
| `POST` | `/campaigns/:campaignId/submit` | `campaign:submit` | Submit for review |
| `POST` | `/campaigns/:campaignId/approve` | Platform moderation | Approve |
| `POST` | `/campaigns/:campaignId/request-changes` | Platform moderation | Request edits |
| `POST` | `/campaigns/:campaignId/schedule` | `campaign:launch` | Schedule |
| `POST` | `/campaigns/:campaignId/launch` | `campaign:launch` | Launch after approval and payment checks |
| `POST` | `/campaigns/:campaignId/pause` | `campaign:manage` | Pause |
| `POST` | `/campaigns/:campaignId/complete` | `campaign:manage` or system | Complete |
| `POST` | `/campaigns/:campaignId/cancel` | `campaign:manage` | Cancel under policy |

Create campaign:

```json
{
  "name": "Packaging concept test",
  "objective": "PACKAGING_TEST",
  "researchMethod": "SURVEY",
  "recruitmentSource": "BYOA",
  "targetCompletes": 100,
  "startsAt": "2026-12-20T04:30:00.000Z",
  "endsAt": "2026-12-27T18:29:59.000Z"
}
```

Campaign status transitions are server controlled. A client cannot directly PATCH `status`.

### 6.2 Campaign versions

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/campaigns/:campaignId/versions` | `campaign:read` | List versions |
| `POST` | `/campaigns/:campaignId/versions` | `campaign:write` | Create draft version |
| `GET` | `/campaigns/:campaignId/versions/:versionId` | `campaign:read` | Get definition |
| `POST` | `/campaigns/:campaignId/versions/:versionId/validate` | `campaign:write` | Validate schema and semantic rules |
| `POST` | `/campaigns/:campaignId/versions/:versionId/publish` | `campaign:publish` | Freeze version |

Example version body:

```json
{
  "schemaVersion": 1,
  "sections": [
    {
      "key": "concept",
      "title": "Concept",
      "questions": [
        {
          "key": "purchase_intent",
          "type": "SINGLE_CHOICE",
          "required": true,
          "title": "How likely are you to consider buying this product?",
          "options": [
            {"key": "very_likely", "label": "Very likely"},
            {"key": "maybe", "label": "Maybe"},
            {"key": "unlikely", "label": "Unlikely"}
          ]
        }
      ]
    }
  ]
}
```

A published definition is immutable. To change it, create a new version.

### 6.3 Templates

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/experiment-templates` | Authenticated | List available templates |
| `GET` | `/experiment-templates/:templateCode` | Authenticated | Template details |
| `POST` | `/campaigns/:campaignId/from-template` | `campaign:write` | Create a version from template |

---

## 7. Audience and fieldwork endpoints

### 7.1 Audience

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/campaigns/:campaignId/audience` | `campaign:read` | Get targeting definition |
| `PUT` | `/campaigns/:campaignId/audience` | `campaign:write` | Save audience definition |
| `POST` | `/audiences/estimate` | `campaign:write` | Estimate feasibility, availability and likely cost |
| `POST` | `/campaigns/:campaignId/quotas` | `campaign:write` | Create/update quota targets |
| `GET` | `/campaigns/:campaignId/fieldwork-summary` | `campaign:read` | Current fieldwork counts |

Audience DSL example:

```json
{
  "schemaVersion": 1,
  "match": "all",
  "rules": [
    {"field": "ageBand", "operator": "in", "value": ["25_34", "35_44"]},
    {"field": "stateCode", "operator": "in", "value": ["KA", "WB", "MH"]}
  ],
  "quotas": [
    {
      "field": "stateCode",
      "buckets": [
        {"value": "KA", "target": 40},
        {"value": "WB", "target": 30},
        {"value": "MH", "target": 30}
      ]
    }
  ]
}
```

The server validates every field/operator against an allow-list and compiles parameterised predicates. Never accept arbitrary SQL or Prisma filters.

---

## 8. Pricing, quote and campaign purchase API

This module is central to HunchLabs. Price is calculated by the server from versioned price books and supplier rate cards. A browser may request a quote but cannot set the actual price.

### 8.1 Pricing endpoints

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/pricing/catalogue` | Authenticated | Public/tenant-eligible offer catalogue |
| `POST` | `/campaigns/:campaignId/estimates` | `campaign:read` | Calculate indicative estimate |
| `POST` | `/campaigns/:campaignId/quotes` | `billing:manage` | Create immutable quote |
| `GET` | `/quotes/:quoteId` | Quote owner/member | Read quote and line items |
| `POST` | `/quotes/:quoteId/accept` | `billing:manage` | Accept quote and create order |
| `POST` | `/orders/:orderId/checkout` | `billing:manage` | Create hosted checkout |
| `GET` | `/orders/:orderId` | `billing:read` | Order/payment summary |
| `GET` | `/campaigns/:campaignId/orders` | `billing:read` | Campaign purchase history |
| `POST` | `/orders/:orderId/cancel` | `billing:manage` | Cancel if policy permits |
| `POST` | `/orders/:orderId/refund-requests` | `billing:manage` | Request refund/unused-budget review |

### 8.2 Estimate request

```json
{
  "recruitmentSource": "HUNCHLABS_PANEL",
  "targetCompletes": 50,
  "audienceDefinition": {
    "schemaVersion": 1,
    "match": "all",
    "rules": [
      {"field": "ageBand", "operator": "in", "value": ["25_34", "35_44"]},
      {"field": "stateCode", "operator": "in", "value": ["KA", "MH"]}
    ]
  },
  "estimatedDurationMinutes": 5,
  "requestedAddOns": ["STANDARD_REPORT"]
}
```

Estimate response:

```json
{
  "data": {
    "estimateId": "uuid",
    "currency": "INR",
    "isIndicative": true,
    "feasibility": "LIKELY",
    "lineItems": [
      {
        "code": "CAMPAIGN_SERVICE",
        "description": "Campaign setup and fieldwork orchestration",
        "quantity": 1,
        "unitPriceMinor": 49900,
        "lineTotalMinor": 49900
      },
      {
        "code": "PANEL_BROAD_CONSUMER",
        "description": "Accepted valid consumer completions",
        "quantity": 50,
        "unitPriceMinor": 14900,
        "lineTotalMinor": 745000
      }
    ],
    "subtotalMinor": 794900,
    "tax": {
      "status": "CALCULATED_AT_QUOTE",
      "amountMinor": null
    },
    "totalMinor": null,
    "notes": [
      "Indicative only; final price depends on supplier feasibility and approved audience."
    ],
    "expiresAt": "2026-12-15T10:00:00.000Z"
  },
  "requestId": "req_..."
}
```

All values above are illustrative. The server's actual quote calculation must use its current price book and supplier rate card.

### 8.3 Create quote

```http
POST /v1/campaigns/{campaignId}/quotes
Idempotency-Key: <unique-key>
```

Request:

```json
{
  "estimateId": "uuid",
  "billingProfileId": "uuid",
  "acceptedTermsVersion": "campaign-terms-v1"
}
```

The API must:
1. Re-validate campaign, audience, target sample and supplier feasibility.
2. Resolve active price-book and supplier rate-card versions.
3. Compute price, discount, tax and total on the server.
4. Persist `campaign_quotes` and `campaign_quote_items` snapshots.
5. Set quote expiry.
6. Return a quote ID and itemised total.

Quote status is `ISSUED` until accepted or expired.

### 8.4 Accept quote and create order

```http
POST /v1/quotes/{quoteId}/accept
Idempotency-Key: <unique-key>
```

Request:

```json
{
  "confirmTotalMinor": 794900,
  "currency": "INR"
}
```

The server checks the quote is unexpired and unchanged. `confirmTotalMinor` is only a customer acknowledgement; it cannot set the price. Create one order per accepted quote (unique `quote_id`).

### 8.5 Start checkout

```http
POST /v1/orders/{orderId}/checkout
Idempotency-Key: <unique-key>
```

Response:

```json
{
  "data": {
    "orderId": "uuid",
    "paymentId": "uuid",
    "checkoutProvider": "configured-provider",
    "checkoutUrl": "https://provider.example/checkout/...",
    "amountMinor": 794900,
    "currency": "INR",
    "expiresAt": "2026-12-14T18:00:00.000Z"
  },
  "requestId": "req_..."
}
```

Use hosted checkout. Do not collect or store raw card credentials.

### 8.6 Payment verification

- A browser redirect is not proof of payment.
- Only a signature-verified provider webhook or server-to-server verification may mark payment successful.
- Deduplicate on `(provider, provider_event_id)`.
- A payment status query returns server-confirmed state.
- Post a budget reservation only once.
- Reconciliation jobs compare provider transactions and internal records.

### 8.7 Refunds and unused funds

Refunds must be driven by the order/campaign policy:
- campaign cancelled before fieldwork,
- supplier unable to meet approved audience,
- shortfall/under-delivery,
- duplicate payment,
- approved dispute.

Record refund request, decision, provider reference and ledger reversal. Never delete original payment or ledger entries.

---

## 9. Respondent APIs

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/studies` | Respondent | List eligible studies |
| `GET` | `/studies/:studyId` | Respondent | Study details, duration, consent and incentive |
| `POST` | `/studies/:studyId/consent` | Respondent | Capture consent |
| `POST` | `/studies/:studyId/start` | Respondent | Start participation |
| `POST` | `/participations/:participationId/screen` | Respondent | Submit screener |
| `PUT` | `/participations/:participationId/answers` | Respondent | Save draft answers |
| `POST` | `/participations/:participationId/submit` | Respondent | Finalise immutable response |
| `GET` | `/participations/:participationId/status` | Respondent | Status/incentive |
| `GET` | `/me/consents` | Respondent | Consent history |
| `POST` | `/me/consents/:consentId/withdraw` | Respondent | Withdraw consent where applicable |

Submission request:

```json
{
  "campaignVersionId": "uuid",
  "answers": [
    {"questionKey": "purchase_intent", "value": "maybe"},
    {"questionKey": "preferred_packaging", "value": ["minimal", "recyclable"]}
  ],
  "clientSubmissionId": "uuid"
}
```

The server validates published version, required questions, participation status, consent, quotas and duplicate submissions. It returns a submission receipt.

---

## 10. Reports and exports

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/campaigns/:campaignId/report` | `report:read` | Current report summary |
| `GET` | `/campaigns/:campaignId/reports` | `report:read` | Report versions |
| `GET` | `/reports/:reportId/versions/:versionId` | `report:read` | Immutable report version |
| `POST` | `/reports/:reportId/exports` | `report:export` | Queue CSV/PDF export |
| `GET` | `/exports/:exportId` | Owner/requester with permission | Export status and short-lived URL |

Report should always include:
- research objective and method,
- sample source and collection window,
- invited/started/submitted/accepted counts,
- exclusions and quality policy,
- respondent profile and quota fulfilment,
- results and sample sizes,
- segment limitations,
- open-text methodology,
- uncertainty and representativeness limitations,
- generator/model version where AI is used.

No direct respondent contact details in founder exports by default.

---

## 11. Billing and finance APIs

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/billing/summary` | `billing:read` | Paid orders, refunds and outstanding balances |
| `GET` | `/billing/orders` | `billing:read` | Order history |
| `GET` | `/billing/invoices` | `billing:read` | Invoices |
| `GET` | `/billing/invoices/:invoiceId` | `billing:read` | Invoice detail/PDF |
| `GET` | `/billing/credit-ledger` | `billing:read` | Promotional credit ledger only |
| `GET` | `/campaigns/:campaignId/cost-summary` | `billing:read` | Customer-visible spend/unused budget as permitted |

Do not expose supplier cost or HunchLabs margin to a customer unless product policy explicitly allows it.

---

## 12. Admin and supplier operations

Platform-only endpoints must use separate admin guards, mandatory MFA for privileged actions and audit logging.

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/admin/moderation/cases` | MODERATOR | List moderation cases |
| `POST` | `/admin/moderation/cases/:caseId/decision` | MODERATOR | Approve/reject/request changes |
| `GET` | `/admin/suppliers` | FINANCE/SUPER_ADMIN | List suppliers |
| `POST` | `/admin/suppliers` | SUPER_ADMIN | Create supplier |
| `POST` | `/admin/suppliers/:supplierId/rate-cards` | FINANCE/SUPER_ADMIN | Add versioned rate card |
| `GET` | `/admin/campaigns/:campaignId/economics` | FINANCE/SUPER_ADMIN | Internal cost and contribution |
| `POST` | `/admin/orders/:orderId/refunds` | FINANCE | Approve/execute refund under policy |
| `GET` | `/admin/payments/reconciliation` | FINANCE | Reconciliation report |
| `GET` | `/admin/audit-logs` | SUPER_ADMIN/AUDITOR | Restricted audit retrieval |

Never expose internal margin, supplier contracts or panel PII through founder/admin endpoints without role-specific reason and audit.

---

## 13. Webhooks

### 13.1 Payment provider webhook

`POST /v1/webhooks/payments/:provider`

Requirements:
- Validate raw-body signature before parsing or processing.
- Store provider/event ID and payload hash.
- Reject invalid signatures.
- Deduplicate provider event ID.
- Process asynchronously through outbox/worker when safe.
- Return quickly after durable receipt.
- Reconcile status using provider API if events are inconsistent.
- Never trust browser checkout redirect as payment confirmation.

### 13.2 Other provider events

Panel supplier, email and SMS provider webhooks must have:
- signature/secret validation,
- replay protection where available,
- unique provider event identifiers,
- minimal stored payload,
- idempotent processors,
- audit and failure queue.

---

## 14. Domain state machines

### Campaign

```text
DRAFT
  -> SUBMITTED
  -> IN_REVIEW
  -> APPROVED | CHANGES_REQUESTED | REJECTED
  -> SCHEDULED
  -> LIVE
  -> PAUSED | COMPLETED | CANCELLED
```

A launch requires approved content, accepted quote/order, verified payment or approved invoice terms, and sufficient reserved budget.

### Quote

```text
DRAFT -> ISSUED -> ACCEPTED
                 -> EXPIRED
                 -> CANCELLED
                 -> SUPERSEDED
```

An accepted quote is immutable.

### Order/payment

```text
ORDER: PENDING_PAYMENT -> PAID -> PARTIALLY_REFUNDED -> REFUNDED
                       -> PAYMENT_FAILED
                       -> CANCELLED

PAYMENT: CREATED -> PENDING -> SUCCEEDED | FAILED
                             -> REFUNDED | DISPUTED
```

### Participation

```text
INVITED -> OPENED -> SCREENING -> ELIGIBLE -> IN_PROGRESS
                                           -> SUBMITTED
                                           -> ACCEPTED | REJECTED | FLAGGED
```

### Incentive

```text
PENDING -> APPROVED -> PROCESSING -> PAID
                                  -> FAILED
                                  -> REVERSED
```

All transitions are server-side commands with actor, reason and timestamp.

---

## 15. Rate limits and request constraints

Suggested starting limits (tune from abuse and load testing):

| Endpoint group | Limit |
|---|---|
| Auth/OTP | Strict per IP, account and phone; provider budget aware |
| Public survey links | Token and IP/device risk-aware; avoid locking out shared networks |
| Answer autosave | Per participation, e.g. 30 requests/minute |
| Final submission | Idempotent, e.g. 5 attempts/minute |
| Quote/estimate | e.g. 10/minute per user and campaign |
| Exports | e.g. 5 concurrent jobs per organisation |
| Admin | Strict, MFA and audit |
| Webhooks | Provider-specific, signature verified and deduplicated |

Body size caps, JSON schema validation, upload limits and timeouts are mandatory. Do not use a single blunt IP limit for respondents behind carrier NAT without a secondary control.

---

## 16. API security and privacy

- Validate Supabase JWT signature, issuer, audience and expiry.
- Keep service-role and payment/provider secrets on the server only.
- Enforce CSRF for cookie-authenticated state changes.
- CORS allow-list exact production origins.
- Use resource-level checks on every route, not only role-level guards.
- Prevent IDOR and cross-tenant reads through repository scoping and tests.
- Redact access tokens, respondent PII and raw answers from logs.
- Signed asset/export URLs are short-lived and created only after authorization.
- Consent is verified server-side before study participation.
- Screeners and audience rules are allow-listed and parameterised.
- AI provider payloads must follow approved privacy/retention policies.
- All privileged changes and money movements are audited.

---

## 17. OpenAPI and contract organisation

Recommended structure:

```text
packages/contracts/
  src/
    common/
      pagination.ts
      errors.ts
      money.ts
    identity/
    workspace/
    projects/
    campaigns/
    experiments/
    audience/
    pricing/
    orders/
    payments/
    respondents/
    responses/
    reports/
    admin/
    index.ts

apps/api/
  src/
    modules/
      auth/
      workspace/
      projects/
      campaigns/
      experiments/
      audience/
      pricing/
      orders/
      payments/
      respondents/
      responses/
      reports/
      admin/
    common/
      pipes/zod-validation.pipe.ts
      guards/
      filters/
      interceptors/
    main.ts
```

CI must:
1. Validate Zod schemas and examples.
2. Generate OpenAPI.
3. Generate the TypeScript API client.
4. Run contract tests against controllers.
5. Fail if a breaking change is introduced without versioning/compatibility review.

---

## 18. MVP implementation order

1. Auth context, organisation, membership and RBAC.
2. Projects and campaign draft/version APIs.
3. Experiment and audience validation.
4. BYOA respondent participation and response capture.
5. Reports and basic export.
6. Price estimate, quote snapshot and one-time checkout.
7. Panel supplier rate card and panel recruitment.
8. Campaign-cost, payment, refund and incentive ledgers.
9. Moderation/admin and reconciliation tools.
10. Subscription endpoints only if repeat-use research justifies them.

Do not accept real paid panel orders until quote locking, payment idempotency, supplier cost capture, respondent incentive accounting and refund/reconciliation paths are implemented.
