-- =============================================================================
-- Vaakya Production Least-Privilege Runtime Role Setup
-- =============================================================================
-- Purpose:
--   Create the dedicated non-owner, NOBYPASSRLS runtime role `vaakya_app`
--   for Cloud Run while retaining `neondb_owner` exclusively for Alembic
--   migrations and schema administration.
--
-- Usage (run as neondb_owner via psql, passing password securely via variable):
--   psql "$OWNER_DATABASE_URL" -v vaakya_app_password='YOUR_STRONG_PASSWORD' \
--     -f backend/scripts/sql/create_vaakya_app_role.sql
--
-- IMPORTANT:
--   Never commit real passwords or connection strings to version control.
-- =============================================================================

\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vaakya_app') THEN
        CREATE ROLE vaakya_app
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            NOBYPASSRLS;
    ELSE
        ALTER ROLE vaakya_app
            WITH LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            NOBYPASSRLS;
    END IF;
END
$$;

ALTER ROLE vaakya_app WITH PASSWORD :'vaakya_app_password';

-- Ensure schema usage without DDL / CREATE privileges
GRANT USAGE ON SCHEMA public TO vaakya_app;
REVOKE CREATE ON SCHEMA public FROM vaakya_app;

-- Reset any prior broad grants on application tables
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM vaakya_app;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM vaakya_app;

-- Core identity, session, allowlist, audit, models, access requests, rate limits
GRANT SELECT, INSERT, UPDATE ON TABLE users TO vaakya_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE user_sessions TO vaakya_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE approved_users TO vaakya_app;
GRANT SELECT, INSERT ON TABLE auth_audit_logs TO vaakya_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ai_models TO vaakya_app;
GRANT SELECT, INSERT, UPDATE ON TABLE access_requests TO vaakya_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE rate_limit_buckets TO vaakya_app;

-- Five RLS-protected private user tables (ENABLE + FORCE ROW LEVEL SECURITY)
GRANT SELECT, INSERT, DELETE ON TABLE correction_histories TO vaakya_app;
GRANT SELECT, INSERT, DELETE ON TABLE transformation_histories TO vaakya_app;
GRANT SELECT, INSERT, DELETE ON TABLE saved_results TO vaakya_app;
GRANT SELECT, INSERT ON TABLE ai_usage_records TO vaakya_app;
GRANT SELECT, INSERT, UPDATE ON TABLE user_preferences TO vaakya_app;

-- Migration table remains owner-only
REVOKE ALL PRIVILEGES ON TABLE alembic_version FROM vaakya_app;

COMMIT;
