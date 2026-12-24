// Shared primitives and conventions
export * from './common/pagination.js';
export * from './common/errors.js';
export * from './common/money.js';
export * from './common/envelope.js';
export * from './common/primitives.js';
export * from './common/attribution.js';

// Identity (Plan 01): roles, /v1/me, bootstrap, consents, memberships, growth records
export * from './identity/index.js';

// Commerce (Plan 02): sellers, catalogue, batches, checkout, pre-orders, money, dispatch, admin,
// storefront, commerce events
export * from './commerce.js';

// Staff identity administration (Plan 01 §7.3, T16): /v1/admin/users*, /staff*, recovery, audit
export * from './admin-identity/index.js';

// Growth (Plan 03): waitlist results, invite codes, referrals, staff cohort invites
export * from './growth/index.js';

// Outbox envelope + identity events + the merged event registry
export * from './events/index.js';

// @deprecated research-concept shapes still used by the apps/web mock UI
export * from './legacy/index.js';
