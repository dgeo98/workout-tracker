-- Phase 1: review and run manually in a NEW Supabase project's SQL Editor.
-- PostgreSQL 15+. No app data is imported and no Auth users are created.
-- Intentionally one-time: existing table names cause failure, not silent drift.
-- All DDL is transactional. Do not drop existing tables to resolve a collision.
begin;

create table public.routines (
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    id text not null default gen_random_uuid()::text check (length(id) > 0),
    name text not null check (length(btrim(name)) > 0),
    notes text not null default '',
    revision bigint not null default 1 check (revision > 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
);

create table public.routine_exercises (
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    id text not null default gen_random_uuid()::text check (length(id) > 0),
    routine_id text not null,
    exercise_name text not null check (length(btrim(exercise_name)) > 0),
    position integer not null check (position > 0),
    primary key (user_id, id),
    unique (user_id, routine_id, position),
    foreign key (user_id, routine_id) references public.routines(user_id, id) on delete cascade
);

create table public.workouts (
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    id text not null default gen_random_uuid()::text check (length(id) > 0),
    routine_id text,
    name text not null check (length(btrim(name)) > 0),
    started_at timestamptz not null,
    completed_at timestamptz not null,
    -- Calendar day at the place/time of the workout; not inferred from server UTC.
    workout_date date not null,
    time_zone text,
    notes text not null default '',
    revision bigint not null default 1 check (revision > 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (user_id, id),
    check (completed_at >= started_at),
    foreign key (user_id, routine_id) references public.routines(user_id, id)
        on delete set null (routine_id)
);

create table public.workout_exercises (
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    id text not null default gen_random_uuid()::text check (length(id) > 0),
    workout_id text not null,
    exercise_name text not null check (length(btrim(exercise_name)) > 0),
    notes text not null default '',
    position integer not null check (position > 0),
    primary key (user_id, id),
    unique (user_id, workout_id, position),
    foreign key (user_id, workout_id) references public.workouts(user_id, id) on delete cascade
);

create table public.workout_sets (
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    id text not null default gen_random_uuid()::text check (length(id) > 0),
    workout_exercise_id text not null,
    set_number integer not null check (set_number > 0),
    weight numeric(12,4) check (weight >= 0 and weight <> 'NaN'::numeric),
    weight_unit text not null default 'lb' check (weight_unit in ('lb', 'kg')),
    reps integer check (reps >= 0),
    notes text not null default '',
    primary key (user_id, id),
    unique (user_id, workout_exercise_id, set_number),
    check (weight is not null or reps is not null),
    foreign key (user_id, workout_exercise_id)
        references public.workout_exercises(user_id, id) on delete cascade
);

create index workouts_user_completed_idx on public.workouts(user_id, completed_at desc);
create index workouts_user_date_idx on public.workouts(user_id, workout_date);
create index workouts_user_routine_idx on public.workouts(user_id, routine_id);
create index workout_exercises_user_name_idx
    on public.workout_exercises(user_id, lower(exercise_name));
-- Parent lookup indexes for the remaining foreign keys are covered by the
-- unique (user_id, parent_id, position/set_number) indexes above.

alter table public.routines enable row level security;
alter table public.routine_exercises enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sets enable row level security;

-- USING protects existing rows; WITH CHECK protects inserted/updated ownership.
-- Composite foreign keys also prevent linking a child to another user's parent.
create policy own_routines on public.routines for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_routine_exercises on public.routine_exercises for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_workouts on public.workouts for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_workout_exercises on public.workout_exercises for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_workout_sets on public.workout_sets for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on table public.routines, public.routine_exercises, public.workouts,
    public.workout_exercises, public.workout_sets from public, anon, authenticated;
grant select, insert, update, delete on table public.routines, public.routine_exercises,
    public.workouts, public.workout_exercises, public.workout_sets to authenticated;

comment on table public.workouts is 'Completed sessions only; unfinished drafts stay on the device.';
comment on column public.workouts.workout_date is 'Local completion date; legacy dates require migration timezone review.';
comment on column public.workout_sets.weight is 'NULL means unrecorded; zero is a recorded value.';
comment on column public.routines.revision is 'Reserved for atomic optimistic concurrency in the later save RPC.';
comment on column public.workouts.revision is 'Reserved for atomic optimistic concurrency in the later save RPC.';

commit;
