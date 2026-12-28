-- PROPOSED migration: review before manual execution. PostgreSQL 15+.
-- Requires setup.sql and 002_profiles.sql. Do NOT rerun those scripts.
-- Adds save/read RPCs and metadata only. No existing workspace is uploaded,
-- assigned, deleted, or rewritten; the app remains local-only until integrated.
begin;

alter table public.profiles add column sync_version bigint not null default 0
    check (sync_version >= 0);
alter table public.routines add column deleted_at timestamptz;
alter table public.workouts add column deleted_at timestamptz;

create schema workout_sync_private;
revoke all on schema workout_sync_private from public, anon, authenticated;
create table workout_sync_private.receipts (
    user_id uuid not null references auth.users(id) on delete cascade,
    operation_id uuid not null,
    profile_id uuid not null,
    request jsonb not null,
    response jsonb not null,
    committed_at timestamptz not null default now(),
    primary key (user_id, operation_id),
    foreign key (user_id, profile_id) references public.profiles(user_id, id) on delete cascade
);
alter table workout_sync_private.receipts enable row level security;
revoke all on workout_sync_private.receipts from public, anon, authenticated;

-- Only the narrowly scoped writer below may mutate cloud records. Existing
-- SELECT grants and RLS remain; no new anonymous/profile-management privileges.
revoke insert, update, delete on public.routines, public.routine_exercises,
    public.workouts, public.workout_exercises, public.workout_sets
    from public, anon, authenticated;

create function public.commit_profile_change(
    p_profile_id uuid,
    p_operation_id uuid,
    p_expected_version bigint,
    p_kind text,
    p_action text,
    p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
    v_user uuid := auth.uid();
    v_version bigint;
    v_request jsonb;
    v_receipt workout_sync_private.receipts%rowtype;
    v_routine public.routines%rowtype;
    v_workout public.workouts%rowtype;
    v_id text;
    v_routine_id text;
    v_revision bigint;
    v_exercise jsonb;
    v_set jsonb;
    v_exercise_id text;
    v_position integer := 0;
    v_set_number integer;
    v_total_sets integer := 0;
    v_weight numeric;
    v_reps integer;
    v_started timestamptz;
    v_completed timestamptz;
    v_result jsonb;
begin
    -- This function's owner bypasses RLS: authorize explicitly BEFORE reading
    -- receipts or writing anything. user_id is never accepted from the client.
    if v_user is null then raise exception 'Sign in required' using errcode = '42501'; end if;
    if p_profile_id is null or p_operation_id is null or p_expected_version is null
        or p_expected_version < 0 then
        raise exception 'Profile, operation UUID, and nonnegative version are required' using errcode = '22023';
    end if;
    if p_kind is null or p_kind not in ('routine', 'workout') or p_action is null
        or p_action not in ('save', 'delete', 'clear') or (p_action = 'clear' and p_kind <> 'workout') then
        raise exception 'Unsupported operation' using errcode = '22023';
    end if;
    if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text) > 1048576 then
        raise exception 'Payload must be an object of at most 1 MiB' using errcode = '22023';
    end if;

    -- A profile row lock serializes saves/clear/delete across devices. This is
    -- also the ownership check, so a foreign/nonexistent profile is indistinct.
    select p.sync_version into v_version from public.profiles p
        where p.id = p_profile_id and p.user_id = v_user for update;
    if not found then raise exception 'Profile unavailable' using errcode = '42501'; end if;
    v_request := jsonb_build_object('profileId', p_profile_id, 'expectedVersion', p_expected_version,
        'kind', p_kind, 'action', p_action, 'payload', p_payload);
    select * into v_receipt from workout_sync_private.receipts
        where user_id = v_user and operation_id = p_operation_id;
    if found then
        if v_receipt.request is distinct from v_request then
            raise exception 'Operation ID reused with different content' using errcode = '22023';
        end if;
        -- Check receipts BEFORE version: retries after a lost response must
        -- succeed even after this or another device has committed more edits.
        return v_receipt.response;
    end if;
    if v_version <> p_expected_version then
        raise exception 'Profile changed on another device; refresh and resolve before saving'
            using errcode = '40001';
    end if;

    if p_action <> 'clear' then
        v_id := p_payload->>'id';
        if jsonb_typeof(p_payload->'id') is distinct from 'string'
            or coalesce(v_id, '') !~ '^[A-Za-z0-9_.:-]+$' or length(v_id) > 200 then
            raise exception 'A stable record ID is required' using errcode = '22023';
        end if;
    elsif p_payload <> '{}'::jsonb then
        raise exception 'Clear history takes an empty payload' using errcode = '22023';
    end if;

    if p_action = 'save' then
        if jsonb_typeof(p_payload->'name') is distinct from 'string'
            or coalesce(length(btrim(p_payload->>'name')), 0) not between 1 and 200
            or jsonb_typeof(p_payload->'exercises') is distinct from 'array' then
            raise exception 'Name and exercises are required' using errcode = '22023';
        end if;
        if jsonb_array_length(p_payload->'exercises') not between 1 and 100 then
            raise exception 'Provide 1 to 100 exercises' using errcode = '22023';
        end if;

        if p_kind = 'routine' then
            select * into v_routine from public.routines where user_id = v_user and id = v_id for update;
            if found then
                if v_routine.profile_id is distinct from p_profile_id or v_routine.deleted_at is not null then
                    raise exception 'Routine ID unavailable; do not reassign or resurrect it' using errcode = '23505';
                end if;
                v_revision := v_routine.revision + 1;
                update public.routines set name = p_payload->>'name', notes = coalesce(p_payload->>'notes', ''),
                    revision = v_revision, updated_at = now()
                    where user_id = v_user and profile_id = p_profile_id and id = v_id;
                delete from public.routine_exercises where user_id = v_user and profile_id = p_profile_id and routine_id = v_id;
            else
                v_revision := 1;
                insert into public.routines(user_id, profile_id, id, name, notes)
                    values(v_user, p_profile_id, v_id, p_payload->>'name', coalesce(p_payload->>'notes', ''));
            end if;
        else
            -- Completed workouts are immutable in the current UI. Exact retry
            -- is handled by receipt; a new request cannot overwrite history.
            if exists(select 1 from public.workouts where user_id = v_user and id = v_id) then
                raise exception 'Workout ID already exists' using errcode = '23505';
            end if;
            v_started := (p_payload->>'startedAt')::timestamptz;
            v_completed := (p_payload->>'completedAt')::timestamptz;
            if v_started is null or v_completed is null or not isfinite(v_started)
                or not isfinite(v_completed) or v_completed < v_started
                or coalesce(p_payload->>'workoutDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
                raise exception 'Valid start, completion, and local workout date are required' using errcode = '22023';
            end if;
            if p_payload->>'timeZone' is not null and not exists
                (select 1 from pg_catalog.pg_timezone_names where name = p_payload->>'timeZone') then
                raise exception 'Unknown timezone' using errcode = '22023';
            end if;
            v_routine_id := p_payload->>'routineId';
            if v_routine_id is not null then
                select * into v_routine from public.routines where user_id = v_user
                    and profile_id = p_profile_id and id = v_routine_id;
                if not found then raise exception 'Routine unavailable for this profile' using errcode = '23503'; end if;
                -- A workout started before its routine was deleted remains
                -- savable, with snapshots preserved and no active routine link.
                if v_routine.deleted_at is not null then v_routine_id := null; end if;
            end if;
            v_revision := 1;
            insert into public.workouts(user_id, profile_id, id, routine_id, name, started_at, completed_at,
                workout_date, time_zone, notes)
                values(v_user, p_profile_id, v_id, v_routine_id, p_payload->>'name', v_started, v_completed,
                    (p_payload->>'workoutDate')::date, p_payload->>'timeZone', coalesce(p_payload->>'notes', ''));
        end if;

        for v_exercise in select value from jsonb_array_elements(p_payload->'exercises') loop
            v_position := v_position + 1;
            v_exercise_id := v_exercise->>'id';
            if jsonb_typeof(v_exercise) is distinct from 'object'
                or jsonb_typeof(v_exercise->'id') is distinct from 'string'
                or coalesce(v_exercise_id, '') !~ '^[A-Za-z0-9_.:-]+$' or length(v_exercise_id) > 200
                or jsonb_typeof(v_exercise->'name') is distinct from 'string'
                or coalesce(length(btrim(v_exercise->>'name')), 0) not between 1 and 200 then
                raise exception 'Invalid exercise ID or name' using errcode = '22023';
            end if;
            if p_kind = 'routine' then
                insert into public.routine_exercises(user_id, profile_id, id, routine_id, exercise_name, position)
                    values(v_user, p_profile_id, v_exercise_id, v_id, v_exercise->>'name', v_position);
            else
                if jsonb_typeof(v_exercise->'sets') is distinct from 'array' then
                    raise exception 'Exercise sets must be an array' using errcode = '22023';
                end if;
                insert into public.workout_exercises(user_id, profile_id, id, workout_id, exercise_name, notes, position)
                    values(v_user, p_profile_id, v_exercise_id, v_id, v_exercise->>'name',
                        coalesce(v_exercise->>'notes', ''), v_position);
                v_set_number := 0;
                for v_set in select value from jsonb_array_elements(v_exercise->'sets') loop
                    v_set_number := v_set_number + 1;
                    v_total_sets := v_total_sets + 1;
                    if v_total_sets > 2000 or jsonb_typeof(v_set) is distinct from 'object'
                        or jsonb_typeof(v_set->'id') is distinct from 'string'
                        or coalesce(v_set->>'id', '') !~ '^[A-Za-z0-9_.:-]+$' or length(v_set->>'id') > 200 then
                        raise exception 'Invalid set ID or too many sets' using errcode = '22023';
                    end if;
                    v_weight := nullif(v_set->>'weight', '')::numeric;
                    v_reps := nullif(v_set->>'reps', '')::integer;
                    if (v_weight is null and v_reps is null) or v_weight < 0 or v_weight > 99999999.9999
                        or v_weight = 'NaN'::numeric or v_weight <> round(v_weight, 4) or v_reps < 0 then
                        raise exception 'Invalid weight/reps; blank is unknown, zero is recorded' using errcode = '22023';
                    end if;
                    insert into public.workout_sets(user_id, profile_id, id, workout_exercise_id, set_number,
                        weight, weight_unit, reps, notes)
                        values(v_user, p_profile_id, v_set->>'id', v_exercise_id, v_set_number,
                            v_weight, coalesce(v_set->>'weightUnit', 'lb'), v_reps, coalesce(v_set->>'notes', ''));
                end loop;
            end if;
        end loop;
        if p_kind = 'workout' and v_total_sets = 0 then
            raise exception 'A completed workout requires at least one entered set' using errcode = '22023';
        end if;
    elsif p_kind = 'routine' then
        update public.routines set deleted_at = now(), updated_at = now(), revision = revision + 1
            where user_id = v_user and profile_id = p_profile_id and id = v_id and deleted_at is null
            returning revision into v_revision;
        if not found then raise exception 'Routine unavailable' using errcode = '23503'; end if;
    elsif p_action = 'delete' then
        update public.workouts set deleted_at = now(), updated_at = now(), revision = revision + 1
            where user_id = v_user and profile_id = p_profile_id and id = v_id and deleted_at is null
            returning revision into v_revision;
        if not found then raise exception 'Workout unavailable' using errcode = '23503'; end if;
    else
        -- Explicit clear, guarded by the same profile version as every save.
        update public.workouts set deleted_at = now(), updated_at = now(), revision = revision + 1
            where user_id = v_user and profile_id = p_profile_id and deleted_at is null;
    end if;

    update public.profiles set sync_version = sync_version + 1
        where user_id = v_user and id = p_profile_id returning sync_version into v_version;
    v_result := jsonb_build_object('operationId', p_operation_id, 'profileId', p_profile_id,
        'kind', p_kind, 'action', p_action, 'id', v_id, 'revision', v_revision, 'syncVersion', v_version);
    insert into workout_sync_private.receipts(user_id, operation_id, profile_id, request, response)
        values(v_user, p_operation_id, p_profile_id, v_request, v_result);
    return v_result;
    -- No exception handler: any invalid child/constraint/version/receipt causes
    -- the entire RPC transaction to roll back, including all earlier writes.
end;
$$;

revoke all on function public.commit_profile_change(uuid, uuid, bigint, text, text, jsonb)
    from public, anon, authenticated;
grant execute on function public.commit_profile_change(uuid, uuid, bigint, text, text, jsonb) to authenticated;

-- Single-statement, RLS-respecting consistent snapshot. Include tombstones for
-- reconciliation; the UI must filter deletedAt, not display deleted records.
create function public.read_profile_snapshot(p_profile_id uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$
    select jsonb_build_object('profileId', p.id, 'syncVersion', p.sync_version,
        'routines', coalesce((select jsonb_agg(jsonb_build_object(
            'id', r.id, 'name', r.name, 'notes', r.notes, 'revision', r.revision, 'deletedAt', r.deleted_at,
            'exercises', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.exercise_name)
                order by e.position) from public.routine_exercises e
                where e.user_id = r.user_id and e.profile_id = r.profile_id and e.routine_id = r.id), '[]'::jsonb))
            order by r.created_at, r.id) from public.routines r
            where r.user_id = p.user_id and r.profile_id = p.id), '[]'::jsonb),
        'history', coalesce((select jsonb_agg(jsonb_build_object(
            'id', w.id, 'routineId', w.routine_id, 'name', w.name, 'startedAt', w.started_at,
            'completedAt', w.completed_at, 'workoutDate', w.workout_date, 'timeZone', w.time_zone,
            'notes', w.notes, 'revision', w.revision, 'deletedAt', w.deleted_at,
            'exercises', coalesce((select jsonb_agg(jsonb_build_object(
                'id', e.id, 'name', e.exercise_name, 'notes', e.notes,
                'sets', coalesce((select jsonb_agg(jsonb_build_object('id', s.id,
                    'weight', coalesce(s.weight::text, ''), 'reps', coalesce(s.reps::text, ''),
                    'weightUnit', s.weight_unit, 'notes', s.notes) order by s.set_number)
                    from public.workout_sets s where s.user_id = e.user_id
                        and s.profile_id = e.profile_id and s.workout_exercise_id = e.id), '[]'::jsonb))
                order by e.position) from public.workout_exercises e
                where e.user_id = w.user_id and e.profile_id = w.profile_id and e.workout_id = w.id), '[]'::jsonb))
            order by w.completed_at desc, w.id) from public.workouts w
            where w.user_id = p.user_id and w.profile_id = p.id), '[]'::jsonb))
    from public.profiles p where p.id = p_profile_id and p.user_id = (select auth.uid());
$$;
revoke all on function public.read_profile_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.read_profile_snapshot(uuid) to authenticated;

comment on function public.commit_profile_change(uuid, uuid, bigint, text, text, jsonb) is
    'Authenticated owned-profile-only writer; atomic receipt-backed saves, version conflicts, and soft deletion. No generic SQL or client user_id.';
comment on column public.profiles.sync_version is 'Server-owned monotonic version for coherent profile reads and conflict detection.';
notify pgrst, 'reload schema';
commit;
