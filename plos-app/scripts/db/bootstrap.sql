-- ============================================================
-- PLOS — Local Database Bootstrap
-- Owned by: LocalDBAgent (.github/agents/LocalDBAgent.agent.md)
--
-- Run ONCE against the local Postgres 16 instance as the
-- `postgres` superuser. Creates three databases + their roles:
--   plos_dev   (port 5432, active development)
--   plos_test  (port 5432, same instance, used by E2E + module tests)
--   plos_prod  (port 5433, see docker-compose.prod-db.yml)
--
-- Usage (Windows PowerShell):
--   psql -U postgres -h localhost -p 5432 -f scripts/db/bootstrap.sql
--
-- This script is IDEMPOTENT. Safe to re-run. It will not destroy data.
-- ============================================================

\set ON_ERROR_STOP on

-- ─── Role for DEV + TEST DBs ──────────────────────────────────────────────────
-- CREATEDB is required so Prisma Migrate can spin up its shadow database
-- when running `prisma migrate dev`. Without it, migrations fail with P3014.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'plos_dev_user') THEN
    CREATE ROLE plos_dev_user WITH LOGIN CREATEDB PASSWORD 'plos_dev_password';
    RAISE NOTICE 'Created role plos_dev_user';
  ELSE
    ALTER ROLE plos_dev_user WITH CREATEDB;
    RAISE NOTICE 'Role plos_dev_user already exists — ensured CREATEDB';
  END IF;
END
$$;

-- ─── DEV database ─────────────────────────────────────────────────────────────
SELECT 'CREATE DATABASE plos_dev OWNER plos_dev_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'plos_dev')
\gexec

GRANT ALL PRIVILEGES ON DATABASE plos_dev TO plos_dev_user;

-- ─── TEST database (same Postgres instance as DEV) ────────────────────────────
SELECT 'CREATE DATABASE plos_test OWNER plos_dev_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'plos_test')
\gexec

GRANT ALL PRIVILEGES ON DATABASE plos_test TO plos_dev_user;

-- ─── Confirmation ─────────────────────────────────────────────────────────────
SELECT datname AS database, pg_catalog.pg_get_userbyid(datdba) AS owner
FROM pg_database
WHERE datname IN ('plos_dev', 'plos_test')
ORDER BY datname;

\echo ''
\echo '============================================================'
\echo 'DEV + TEST databases ready.'
\echo 'PROD database lives in Docker on port 5433 — start it with:'
\echo '  docker compose -f docker-compose.prod-db.yml up -d'
\echo '============================================================'
