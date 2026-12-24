-- LOCAL / CI ONLY. Never run against staging or production: there, SUPER_ADMIN grants go through
-- POST /v1/admin/staff/grants and a second SUPER_ADMIN approves (Plan 01 §5.4 two-person rule).
--
-- Break-glass bootstrap of a local SUPER_ADMIN (run once per person; idempotent).
-- Prerequisite: the person signed in to apps/admin once and finished "Activate staff access",
-- so a users row exists. Set the e-mail with: psql -v email='alice@hunchlabs.test' -f this-file
WITH target AS (
  SELECT id FROM users WHERE email_normalized = lower(:'email') AND status = 'ACTIVE'
), granted AS (
  INSERT INTO platform_role_assignments (id, user_id, role, granted_by_id, reason)
  SELECT gen_random_uuid(), t.id, 'SUPER_ADMIN'::"PlatformRole", '00000000-0000-0000-0000-000000000000', 'Local walkthrough break-glass bootstrap'
  FROM target t
  WHERE NOT EXISTS (
    SELECT 1 FROM platform_role_assignments p WHERE p.user_id = t.id AND p.role = 'SUPER_ADMIN' AND p.revoked_at IS NULL
  )
  RETURNING id, user_id
)
INSERT INTO audit_logs (id, actor_id, actor_type, action, resource_type, resource_id, request_id, reason, metadata)
SELECT gen_random_uuid(), NULL, 'SYSTEM', 'admin.staff.role_granted', 'User', g.user_id::text, 'break-glass-sql',
       'Local walkthrough break-glass bootstrap', jsonb_build_object('role', 'SUPER_ADMIN', 'assignmentId', g.id, 'breakGlass', true)
FROM granted g
RETURNING resource_id AS granted_user_id;
--
-- Two-person rule after bootstrap: run this for two people (A and B). Further SUPER_ADMIN grants
-- are made in the console (/staff): A requests, B approves; approver, requester and target must differ.
