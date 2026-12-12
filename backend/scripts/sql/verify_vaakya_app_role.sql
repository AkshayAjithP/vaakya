-- =============================================================================
-- Vaakya Runtime Role & RLS Verification Script (Read-Only)
-- =============================================================================
-- Usage:
--   psql "$APP_OR_OWNER_DATABASE_URL" -f backend/scripts/sql/verify_vaakya_app_role.sql
-- =============================================================================

\echo '=== 1. CURRENT CONNECTION & ROLE ATTRIBUTES ==='
SELECT
    current_database() AS database_name,
    current_user AS active_role,
    r.rolsuper,
    r.rolinherit,
    r.rolcreaterole,
    r.rolcreatedb,
    r.rolcanlogin,
    r.rolbypassrls
FROM pg_roles r
WHERE r.rolname IN (current_user, 'vaakya_app', 'neondb_owner')
ORDER BY r.rolname;

\echo '=== 2. ROLE MEMBERSHIPS FOR vaakya_app ==='
SELECT
    r.rolname AS granted_role,
    m.rolname AS member_role
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.roleid
JOIN pg_roles m ON m.oid = am.member
WHERE m.rolname = 'vaakya_app' OR r.rolname = 'vaakya_app'
ORDER BY r.rolname, m.rolname;

\echo '=== 3. SCHEMA PRIVILEGES FOR vaakya_app ==='
SELECT
    'public' AS schema_name,
    has_schema_privilege('vaakya_app', 'public', 'USAGE') AS has_usage,
    has_schema_privilege('vaakya_app', 'public', 'CREATE') AS has_create;

\echo '=== 4. TABLE OWNERSHIP & RLS FLAGS ==='
SELECT
    c.relname AS table_name,
    pg_get_userbyid(c.relowner) AS table_owner,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
ORDER BY c.relname;

\echo '=== 5. TABLE PRIVILEGES FOR vaakya_app ==='
SELECT
    table_name,
    string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee = 'vaakya_app'
GROUP BY table_name
ORDER BY table_name;

\echo '=== 6. RLS POLICIES ==='
SELECT
    tablename,
    policyname,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
