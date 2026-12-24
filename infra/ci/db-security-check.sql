-- db-security-check (Plan 01 K-5, §10.7, Plan 02 A1-10)
--
-- Run after `prisma migrate deploy` against a database that has the Supabase roles
-- (CI uses the supabase/postgres image; also safe to run read-only against staging):
--   psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f infra/ci/db-security-check.sql
--
-- Fails (non-zero exit) when:
--   1. any table in schema public has row level security disabled
--      (only _prisma_migrations is exempt: it is owned by the migration role, never exposed);
--   2. anon, authenticated or PUBLIC hold any privilege on a public table, view or sequence;
--   3. anon or authenticated hold an explicit EXECUTE grant on a function in public;
--   4. anon, authenticated or PUBLIC can execute a function in auth_hooks or identity_private.
-- Default privileges that would grant future tables to anon/authenticated are reported as a
-- NOTICE (the next migration's tables would then fail check 2).

\set ON_ERROR_STOP on
\pset pager off

CREATE TEMP VIEW hl_security_violations AS
SELECT 'rls_disabled'::text AS check_name,
       format('%I.%I', n.nspname, c.relname) AS object,
       'enable row level security (no policies needed: deny-all)'::text AS fix
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND NOT c.relrowsecurity
  AND c.relname <> '_prisma_migrations'

UNION ALL
SELECT 'grant_to_client_role',
       format('%I.%I to %s: %s', n.nspname, c.relname,
              CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END,
              string_agg(a.privilege_type, ',' ORDER BY a.privilege_type)),
       'revoke all on ... from anon, authenticated, public'
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(c.relacl) a
LEFT JOIN pg_roles r ON r.oid = a.grantee
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
  AND (a.grantee = 0 OR r.rolname IN ('anon', 'authenticated'))
GROUP BY n.nspname, c.relname, a.grantee, r.rolname

UNION ALL
SELECT 'function_grant_to_client_role',
       format('%I.%I(%s) to %s', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), r.rolname),
       'revoke execute on function ... from anon, authenticated'
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL aclexplode(p.proacl) a
JOIN pg_roles r ON r.oid = a.grantee
WHERE n.nspname = 'public'
  AND r.rolname IN ('anon', 'authenticated')

UNION ALL
SELECT 'private_function_executable',
       format('%I.%I(%s) by %s', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), role_name),
       'revoke execute on function ... from public, anon, authenticated'
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN (VALUES ('anon'), ('authenticated')) AS client(role_name)
WHERE n.nspname IN ('auth_hooks', 'identity_private')
  AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = client.role_name)
  AND has_function_privilege(client.role_name, p.oid, 'EXECUTE');

\echo '== db-security-check: violations (empty means pass) =='
SELECT check_name, object, fix FROM hl_security_violations ORDER BY check_name, object;

\echo '== db-security-check: default privileges for client roles (informational) =='
SELECT pg_get_userbyid(d.defaclrole) AS for_role,
       COALESCE(n.nspname, '(all schemas)') AS schema,
       CASE d.defaclobjtype WHEN 'r' THEN 'tables' WHEN 'S' THEN 'sequences' END AS objects,
       r.rolname AS grantee,
       string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) AS privileges
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) a
JOIN pg_roles r ON r.oid = a.grantee
WHERE (n.nspname = 'public' OR n.nspname IS NULL)
  AND d.defaclobjtype IN ('r', 'S')
  AND r.rolname IN ('anon', 'authenticated')
GROUP BY 1, 2, 3, 4
ORDER BY 1, 2, 3, 4;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM hl_security_violations;
  IF n > 0 THEN
    RAISE EXCEPTION 'db-security-check failed: % violation(s), see the list above', n;
  END IF;
  RAISE NOTICE 'db-security-check passed';
END
$$;
