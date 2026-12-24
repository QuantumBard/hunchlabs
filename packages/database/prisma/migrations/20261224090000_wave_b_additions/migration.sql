-- CreateEnum
CREATE TYPE "ReconciliationDiscrepancyStatus" AS ENUM ('OPEN', 'RESOLVED', 'IGNORED');

-- CreateEnum
CREATE TYPE "StaffApprovalKind" AS ENUM ('PLATFORM_ROLE_GRANT', 'ACCOUNT_RECOVERY');

-- CreateEnum
CREATE TYPE "StaffApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- AlterTable
ALTER TABLE "waitlist_entries" ADD COLUMN     "instagram_handle" VARCHAR(64);

-- AlterTable
ALTER TABLE "payouts" ADD COLUMN     "po_verified_at" TIMESTAMPTZ(6),
ADD COLUMN     "po_verified_by_id" UUID;

-- CreateTable
CREATE TABLE "staff_approval_requests" (
    "id" UUID NOT NULL,
    "kind" "StaffApprovalKind" NOT NULL,
    "status" "StaffApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "target_user_id" UUID NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "reason" VARCHAR(500) NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_reason" VARCHAR(500),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_discrepancies" (
    "id" UUID NOT NULL,
    "run_date" DATE NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "reference" VARCHAR(128) NOT NULL,
    "batch_id" UUID,
    "payment_id" UUID,
    "organisation_id" UUID,
    "provider_minor" BIGINT NOT NULL,
    "ledger_minor" BIGINT NOT NULL,
    "diff_minor" BIGINT NOT NULL,
    "status" "ReconciliationDiscrepancyStatus" NOT NULL DEFAULT 'OPEN',
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliation_discrepancies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_approval_requests_status_kind_requested_at_idx" ON "staff_approval_requests"("status", "kind", "requested_at");

-- CreateIndex
CREATE INDEX "staff_approval_requests_target_user_id_idx" ON "staff_approval_requests"("target_user_id");

-- CreateIndex
CREATE INDEX "reconciliation_discrepancies_status_created_at_idx" ON "reconciliation_discrepancies"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_discrepancies_run_date_kind_reference_key" ON "reconciliation_discrepancies"("run_date", "kind", "reference");


-- ----------------------------------------------------------------------------
-- Hand-written: constraints Prisma 6 cannot model (keep out of generated diffs)
-- ----------------------------------------------------------------------------
ALTER TABLE public.staff_approval_requests
  ADD CONSTRAINT staff_approval_requests_checker_differs_chk
  CHECK (decided_by_id IS NULL OR decided_by_id <> requested_by_id);
ALTER TABLE public.staff_approval_requests
  ADD CONSTRAINT staff_approval_requests_payload_object_chk
  CHECK (jsonb_typeof(payload) = 'object');
ALTER TABLE public.staff_approval_requests
  ADD CONSTRAINT staff_approval_requests_decision_consistent_chk
  CHECK ((status = 'PENDING') = (decided_at IS NULL));

CREATE UNIQUE INDEX staff_approval_requests_one_pending_key
  ON public.staff_approval_requests (kind, target_user_id) WHERE status = 'PENDING';

-- Same deny-all posture as the baseline (Plan 01 §11.1): RLS on, no policies, no Data API grants.
ALTER TABLE public.staff_approval_requests ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.staff_approval_requests FROM %I', role_name);
    END IF;
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- Supabase-only session administration over `auth.sessions` (Plan 01 §4.1, §4.4): list a user's
-- sessions, revoke one, revoke all (optionally keeping the current one). Created only when the
-- `auth` schema exists, exactly like the baseline's identity_private helpers; local Docker
-- Postgres and CI skip them and the API falls back to its JWT-claims mode.
-- ----------------------------------------------------------------------------
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'sessions') THEN
    RAISE NOTICE 'auth schema not present: skipping identity_private session administration functions';
    RETURN;
  END IF;

  EXECUTE 'CREATE SCHEMA IF NOT EXISTS identity_private';
  EXECUTE 'REVOKE ALL ON SCHEMA identity_private FROM PUBLIC';

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION identity_private.user_sessions(p_user_id uuid)
    RETURNS TABLE (
      id uuid, created_at timestamptz, refreshed_at timestamp, not_after timestamptz,
      aal text, user_agent text, ip text
    )
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $body$
    BEGIN
      RETURN QUERY
      SELECT s.id, s.created_at, s.refreshed_at, s.not_after, s.aal::text, s.user_agent::text, host(s.ip)::text
        FROM auth.sessions s
       WHERE s.user_id = p_user_id
       ORDER BY coalesce(s.refreshed_at, s.created_at::timestamp) DESC;
    END
    $body$
  $f$;

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION identity_private.revoke_session(p_user_id uuid, p_session_id uuid)
    RETURNS boolean
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $body$
    BEGIN
      DELETE FROM auth.sessions s WHERE s.id = p_session_id AND s.user_id = p_user_id;
      RETURN FOUND;
    END
    $body$
  $f$;

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION identity_private.revoke_user_sessions(p_user_id uuid, p_except_session_id uuid DEFAULT NULL)
    RETURNS integer
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $body$
    DECLARE
      v_count integer;
    BEGIN
      DELETE FROM auth.sessions s
       WHERE s.user_id = p_user_id
         AND (p_except_session_id IS NULL OR s.id <> p_except_session_id);
      GET DIAGNOSTICS v_count = ROW_COUNT;
      RETURN v_count;
    END
    $body$
  $f$;

  EXECUTE 'REVOKE ALL ON FUNCTION identity_private.user_sessions(uuid) FROM PUBLIC';
  EXECUTE 'REVOKE ALL ON FUNCTION identity_private.revoke_session(uuid, uuid) FROM PUBLIC';
  EXECUTE 'REVOKE ALL ON FUNCTION identity_private.revoke_user_sessions(uuid, uuid) FROM PUBLIC';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity_private FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity_private FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'prisma') THEN
    EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA identity_private TO prisma';
  END IF;
END
$outer$;

-- ----------------------------------------------------------------------------
-- Payout PO verification (D-4): requester, PO verifier and approver are three different people.
-- ----------------------------------------------------------------------------
ALTER TABLE public.payouts
  ADD CONSTRAINT payouts_po_verifier_differs_chk
    CHECK (po_verified_by_id IS NULL OR requested_by_id IS NULL OR po_verified_by_id <> requested_by_id),
  ADD CONSTRAINT payouts_approver_differs_from_verifier_chk
    CHECK (approved_by_id IS NULL OR po_verified_by_id IS NULL OR approved_by_id <> po_verified_by_id),
  ADD CONSTRAINT payouts_po_verification_consistent_chk
    CHECK ((po_verified_by_id IS NULL) = (po_verified_at IS NULL));

-- ----------------------------------------------------------------------------
-- Reconciliation discrepancies (I-2): the difference is always provider minus ledger, and a
-- resolved/ignored finding records who closed it and when.
-- ----------------------------------------------------------------------------
ALTER TABLE public.reconciliation_discrepancies
  ADD CONSTRAINT reconciliation_discrepancies_diff_formula_chk
    CHECK (diff_minor = provider_minor - ledger_minor),
  ADD CONSTRAINT reconciliation_discrepancies_resolution_consistent_chk
    CHECK ((status = 'OPEN') = (resolved_at IS NULL) AND (resolved_at IS NULL) = (resolved_by_id IS NULL));

ALTER TABLE public.reconciliation_discrepancies ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.reconciliation_discrepancies FROM %I', role_name);
    END IF;
  END LOOP;
END
$$;
