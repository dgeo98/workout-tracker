-- Review and execute manually AFTER setup.sql. PostgreSQL 15+.
-- One-time transactional migration: no existing tables are dropped/recreated,
-- and NO existing routine/workout rows are assigned, updated, or deleted.
-- Prepared with the user-provided shared Auth UUID and profile names:
-- Dilip (slot 1) and Keertana (slot 2). Review before manual execution.
-- No database execution is authorized by filling in these values.
begin;

create table public.profiles (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    slot smallint not null check (slot in (1, 2)),
    name text not null check (length(btrim(name)) between 1 and 80),
    created_at timestamptz not null default now(),
    unique (user_id, slot),
    unique (user_id, id)
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
create policy read_own_profiles on public.profiles for select to authenticated
    using ((select auth.uid()) = user_id);
-- Profile creation/renaming/deletion is admin-managed in SQL Editor for now.
-- Two slots limit each account to two profiles. Only the shared account is seeded.
do $$
declare
    shared_account uuid := '225897e5-d613-4ddf-90ef-fd3e3c59204d'::uuid;
begin
    if not exists (select 1 from auth.users where id = shared_account) then
        raise exception 'The shared Auth account does not exist';
    end if;
    insert into public.profiles(user_id, slot, name)
        values (shared_account, 1, 'Dilip'), (shared_account, 2, 'Keertana');
end;
$$;

-- Nullable on purpose: preserve all old rows as unassigned. Authenticated API
-- access below requires a valid profile; old NULL rows remain visible only to
-- administrators until a SEPARATE reviewed migration assigns them.
alter table public.routines add column profile_id uuid;
alter table public.routine_exercises add column profile_id uuid;
alter table public.workouts add column profile_id uuid;
alter table public.workout_exercises add column profile_id uuid;
alter table public.workout_sets add column profile_id uuid;

alter table public.routines
    add constraint routines_profile_fk foreign key (user_id, profile_id)
        references public.profiles(user_id, id) on delete restrict,
    add constraint routines_profile_identity unique (user_id, profile_id, id);
alter table public.routine_exercises
    add constraint routine_exercises_profile_fk foreign key (user_id, profile_id)
        references public.profiles(user_id, id) on delete restrict,
    add constraint routine_exercises_profile_parent_fk foreign key (user_id, profile_id, routine_id)
        references public.routines(user_id, profile_id, id) on delete cascade;
alter table public.workouts
    add constraint workouts_profile_fk foreign key (user_id, profile_id)
        references public.profiles(user_id, id) on delete restrict,
    add constraint workouts_profile_identity unique (user_id, profile_id, id),
    add constraint workouts_profile_routine_fk foreign key (user_id, profile_id, routine_id)
        references public.routines(user_id, profile_id, id) on delete set null (routine_id);
alter table public.workout_exercises
    add constraint workout_exercises_profile_fk foreign key (user_id, profile_id)
        references public.profiles(user_id, id) on delete restrict,
    add constraint workout_exercises_profile_identity unique (user_id, profile_id, id),
    add constraint workout_exercises_profile_parent_fk foreign key (user_id, profile_id, workout_id)
        references public.workouts(user_id, profile_id, id) on delete cascade;
alter table public.workout_sets
    add constraint workout_sets_profile_fk foreign key (user_id, profile_id)
        references public.profiles(user_id, id) on delete restrict,
    add constraint workout_sets_profile_parent_fk foreign key (user_id, profile_id, workout_exercise_id)
        references public.workout_exercises(user_id, profile_id, id) on delete cascade;

create index routines_profile_idx on public.routines(user_id, profile_id);
create index routine_exercises_profile_idx on public.routine_exercises(user_id, profile_id, routine_id);
create index workouts_profile_date_idx on public.workouts(user_id, profile_id, completed_at desc);
create index workouts_profile_routine_idx on public.workouts(user_id, profile_id, routine_id);
create index workout_exercises_profile_idx on public.workout_exercises(user_id, profile_id, workout_id);
create index workout_sets_profile_idx on public.workout_sets(user_id, profile_id, workout_exercise_id);

-- Replace the five original permissive policies; leaving them in place would
-- OR the old owner-only rule with the new profile check and bypass that check.
drop policy own_routines on public.routines;
drop policy own_routine_exercises on public.routine_exercises;
drop policy own_workouts on public.workouts;
drop policy own_workout_exercises on public.workout_exercises;
drop policy own_workout_sets on public.workout_sets;

-- Every authenticated write needs a profile belonging to this login. Existing
-- unassigned rows cannot be read, changed, or deleted via the authenticated API.
-- Profile RLS applies to the EXISTS subquery too; no elevated functions needed.
do $$
declare table_name text;
begin
    foreach table_name in array array['routines', 'routine_exercises', 'workouts', 'workout_exercises', 'workout_sets']
    loop
        execute format(
            'create policy profile_owned on public.%I for all to authenticated
             using ((select auth.uid()) = user_id and exists
                 (select 1 from public.profiles p where p.user_id = %I.user_id and p.id = %I.profile_id))
             with check ((select auth.uid()) = user_id and exists
                 (select 1 from public.profiles p where p.user_id = %I.user_id and p.id = %I.profile_id))',
            table_name, table_name, table_name, table_name, table_name
        );
    end loop;
end;
$$;

comment on table public.profiles is 'Two admin-managed workout profiles under a shared Auth account; no privacy boundary between people sharing that login.';
commit;
