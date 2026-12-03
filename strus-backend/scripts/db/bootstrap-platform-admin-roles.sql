-- Bootstrap the platform-administration database roles.
--
-- Run this as a PostgreSQL superuser (or a role that owns the database and has
-- CREATEROLE) against the target database. Secrets are passed as psql
-- variables so they never live in source control:
--
--   psql "$ADMIN_DATABASE_URL" \
--     -v migrator_user=strus_migrator \
--     -v migrator_password="$STRUS_MIGRATOR_PASSWORD" \
--     -v app_user=strus_app \
--     -v app_password="$STRUS_APP_PASSWORD" \
--     -v database_name="$STRUS_DATABASE_NAME" \
--     -f scripts/db/bootstrap-platform-admin-roles.sql
--
-- This script is idempotent for role creation and schema grants. It does not
-- grant table privileges; run apply-platform-admin-runtime-grants.sql after
-- migrations have completed.

\set ON_ERROR_STOP on

\if :{?migrator_user}
\else
  \echo 'migrator_user is required'
  SELECT 1 / 0;
\endif

\if :{?migrator_password}
\else
  \echo 'migrator_password is required'
  SELECT 1 / 0;
\endif

\if :{?app_user}
\else
  \echo 'app_user is required'
  SELECT 1 / 0;
\endif

\if :{?app_password}
\else
  \echo 'app_password is required'
  SELECT 1 / 0;
\endif

\if :{?database_name}
\else
  \echo 'database_name is required'
  SELECT 1 / 0;
\endif

-- Create the roles when they do not exist. Re-running rotates the password to
-- the supplied secret, so a secret rotation is a deliberate rerun of this file.
SELECT format(
  'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
  :'migrator_user',
  :'migrator_password'
)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = :'migrator_user'
)
\gexec

SELECT format(
  'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
  :'app_user',
  :'app_password'
)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = :'app_user'
)
\gexec

SELECT format(
  'ALTER ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
  :'migrator_user',
  :'migrator_password'
)
\gexec

SELECT format(
  'ALTER ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
  :'app_user',
  :'app_password'
)
\gexec

GRANT CONNECT ON DATABASE :"database_name" TO :"migrator_user";
GRANT CONNECT ON DATABASE :"database_name" TO :"app_user";

GRANT USAGE, CREATE ON SCHEMA public TO :"migrator_user";
GRANT USAGE ON SCHEMA public TO :"app_user";

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM :"app_user";

\echo 'Platform administration roles are ready. Run migrations as the migrator role, then apply-platform-admin-runtime-grants.sql.'
