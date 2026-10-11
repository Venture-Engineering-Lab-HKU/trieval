-- Read-only catalog verification; no data rows, credentials, or SQL mutations.
-- Run using the existing SQL editor, not a public application API key.
-- False RLS, absent policies or a public bucket are review findings, not an
-- instruction to blindly enable RLS/private storage without working policies.
SELECT n.nspname AS schema_name,c.relname AS table_name,c.relrowsecurity AS rls_enabled,
  count(p.oid) AS policy_count
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_catalog.pg_policy p ON p.polrelid=c.oid
WHERE c.relkind IN ('r','p') AND n.nspname IN ('public','storage')
GROUP BY n.nspname,c.relname,c.relrowsecurity
ORDER BY n.nspname,c.relname;

SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_catalog.pg_policies
WHERE schemaname IN ('public','storage')
ORDER BY schemaname,tablename,policyname;

SELECT table_schema,table_name,grantee,privilege_type
FROM information_schema.role_table_grants
WHERE table_schema IN ('public','storage') AND grantee IN ('anon','authenticated','PUBLIC')
ORDER BY table_schema,table_name,grantee,privilege_type;

SELECT id,public FROM storage.buckets ORDER BY id;

SELECT n.nspname AS schema_name,p.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS arguments,
  ARRAY(SELECT setting FROM unnest(p.proconfig) setting WHERE setting LIKE 'search_path=%') AS search_path,
  has_function_privilege('anon',p.oid,'EXECUTE') AS anonymous_execute
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prosecdef
ORDER BY p.proname,arguments;
