-- Audit, 22 Dec 2026: pg_net was created in the public schema by 20261222140000 (security
-- advisor: "Extension in Public"). pg_net can't be moved with ALTER EXTENSION, so it is
-- re-created in the extensions schema. Its functions stay in the `net` schema, so the
-- nightly-backup cron job (net.http_post) keeps working unchanged.
drop extension if exists pg_net;
create extension if not exists pg_net with schema extensions;
