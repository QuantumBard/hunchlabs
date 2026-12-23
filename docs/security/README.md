# Security & Access Matrix

Baseline security rules from Architecture v1.1 & API Specification v1.0:

- Tenant context (`organisationId`) is always derived from authenticated membership, never trusted from client payloads.
- Platform roles (`MODERATOR`, `SUPPORT`, `FINANCE`, `SUPER_ADMIN`) require separate admin guards and MFA for privileged operations.
- Respondent PII is segregated from analytics and redacted from logs.
- All financial ledgers and consent records are append-only.
