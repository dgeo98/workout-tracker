-- Read-only verification AFTER successful execution of 003_cloud_sync.sql.
-- Run in SQL Editor. Do not rerun setup.sql, 002_profiles.sql, or 003 to verify.
-- These checks inspect structure/grants; they do NOT prove RPC rollback,
-- authorization correctness, concurrency behavior, or phone/laptop sync.

-- Expect Dilip and Keertana. Version starts at 0 until a write RPC commits.
select slot, name, sync_version
from public.profiles
where user_id = '225897e5-d613-4ddf-90ef-fd3e3c59204d'::uuid
order by slot;

-- Expect exactly these three new columns.
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public' and
    ((table_name = 'profiles' and column_name = 'sync_version') or
     (table_name in ('routines', 'workouts') and column_name = 'deleted_at'))
order by table_name;

-- Expect writer = definer; reader = invoker; empty search_path on both.
select p.proname as function_name, p.prosecdef as security_definer, p.proconfig as settings
from pg_catalog.pg_proc p
where p.oid in (
    to_regprocedure('public.commit_profile_change(uuid,uuid,bigint,text,text,jsonb)'),
    to_regprocedure('public.read_profile_snapshot(uuid)')
)
order by p.proname;

-- Authenticated browser role: SELECT true; INSERT/UPDATE/DELETE all false.
select name as table_name,
    has_table_privilege('authenticated', 'public.' || name, 'SELECT') as can_select,
    has_table_privilege('authenticated', 'public.' || name, 'INSERT') as can_insert,
    has_table_privilege('authenticated', 'public.' || name, 'UPDATE') as can_update,
    has_table_privilege('authenticated', 'public.' || name, 'DELETE') as can_delete
from unnest(array['routines', 'routine_exercises', 'workouts', 'workout_exercises', 'workout_sets']) name;

-- Expect authenticated EXECUTE true and anonymous EXECUTE false for both RPCs.
select name as function_signature,
    has_function_privilege('authenticated', name, 'EXECUTE') as authenticated_can_execute,
    has_function_privilege('anon', name, 'EXECUTE') as anonymous_can_execute
from unnest(array[
    'public.commit_profile_change(uuid,uuid,bigint,text,text,jsonb)',
    'public.read_profile_snapshot(uuid)'
]) name;

-- Expect false for both roles: private receipt schema is not browser-readable.
select has_schema_privilege('authenticated', 'workout_sync_private', 'USAGE') as authenticated_private_access,
    has_schema_privilege('anon', 'workout_sync_private', 'USAGE') as anonymous_private_access;

-- Expect RLS true on all six public tables and the private receipt table.
select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname in
    ('profiles', 'routines', 'routine_exercises', 'workouts', 'workout_exercises', 'workout_sets'))
    or (n.nspname = 'workout_sync_private' and c.relname = 'receipts')
order by n.nspname, c.relname;
