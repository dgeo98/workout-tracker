-- Scoped smoke test for the existing project AFTER 003_cloud_sync.sql.
-- Review and run the ENTIRE script in SQL Editor. Do not select only a fragment.
-- Creates randomly named sample records only, then ROLLS BACK all changes.
-- Never clears existing history or changes/deletes existing routines/workouts.
-- Temporarily locks the shared profiles while running (maximum 30 seconds).
-- Do not edit the app during this brief test. If any error occurs, run ROLLBACK;
-- before trying another query. Existing cloud/local data must remain unchanged.
-- Tests DB roles/claims, not real Auth token validation or phone/laptop sync.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
-- Use PERFORM so setup claims do not appear as misleading result rows.
do $$
begin
    perform set_config('workout_tracker.smoke_passed', 'false', true);
    perform set_config('request.jwt.claim.sub', '225897e5-d613-4ddf-90ef-fd3e3c59204d', true);
    perform set_config('request.jwt.claims', '{"sub":"225897e5-d613-4ddf-90ef-fd3e3c59204d","role":"authenticated"}', true);
end;
$$;
set local role authenticated;

do $$
declare
    a uuid;
    b uuid;
    v bigint;
    vb bigint;
    op uuid := gen_random_uuid();
    bad_op uuid := gen_random_uuid();
    workout_op uuid := gen_random_uuid();
    rid text := 'review-routine-' || gen_random_uuid()::text;
    eid text := 'review-exercise-' || gen_random_uuid()::text;
    wid text := 'review-workout-' || gen_random_uuid()::text;
    weid text := 'review-workout-exercise-' || gen_random_uuid()::text;
    sid text := 'review-set-' || gen_random_uuid()::text;
    routine jsonb;
    workout jsonb;
    bad jsonb;
    first_reply jsonb;
    reply jsonb;
    snapshot jsonb;
begin
    select id into strict a from public.profiles where slot = 1;
    select id into strict b from public.profiles where slot = 2;
    v := (public.read_profile_snapshot(a)->>'syncVersion')::bigint;
    vb := (public.read_profile_snapshot(b)->>'syncVersion')::bigint;
    routine := jsonb_build_object('id', rid, 'name', 'Review routine',
        'exercises', jsonb_build_array(jsonb_build_object('id', eid, 'name', 'Review exercise')));

    -- Direct mutations and private receipts must be inaccessible to the browser.
    begin
        insert into public.routines(user_id, profile_id, name)
            values(auth.uid(), a, 'Must not write directly');
        raise exception 'FAIL: direct insert allowed';
    exception when insufficient_privilege then null;
    end;
    begin
        perform 1 from workout_sync_private.receipts;
        raise exception 'FAIL: private receipt access allowed';
    exception when insufficient_privilege then null;
    end;
    begin
        update public.profiles set name = 'Must not rename' where id = a;
        raise exception 'FAIL: profile update allowed';
    exception when insufficient_privilege then null;
    end;

    first_reply := public.commit_profile_change(a, op, v, 'routine', 'save', routine);
    reply := public.commit_profile_change(a, op, v, 'routine', 'save', routine);
    if reply <> first_reply then raise exception 'FAIL: retry response changed'; end if;
    if (public.read_profile_snapshot(a)->>'syncVersion')::bigint <> v + 1 then
        raise exception 'FAIL: retry advanced version';
    end if;
    begin
        perform public.commit_profile_change(a, op, v, 'routine', 'save', routine || '{"name":"Changed request"}'::jsonb);
        raise exception 'FAIL: reused operation accepted different content';
    exception when invalid_parameter_value then null;
    end;
    begin
        perform public.commit_profile_change(a, gen_random_uuid(), v, 'routine', 'save', routine);
        raise exception 'FAIL: stale version accepted';
    exception when serialization_failure then null;
    end;
    v := v + 1;

    -- Failure after parent edit/child deletion must restore the entire old tree.
    bad := jsonb_set(routine || '{"name":"Must roll back"}'::jsonb, '{exercises}',
        jsonb_build_array(routine->'exercises'->0, routine->'exercises'->0));
    begin
        perform public.commit_profile_change(a, bad_op, v, 'routine', 'save', bad);
        raise exception 'FAIL: duplicate child IDs accepted';
    exception when unique_violation then null;
    end;
    snapshot := public.read_profile_snapshot(a);
    if (snapshot->>'syncVersion')::bigint <> v or not exists
        (select 1 from jsonb_array_elements(snapshot->'routines') r
            where r->>'id' = rid and r->>'name' = 'Review routine'
                and jsonb_array_length(r->'exercises') = 1) then
        raise exception 'FAIL: incomplete routine rollback';
    end if;
    -- A failed transaction leaves no receipt: corrected retry with that unused
    -- operation ID can commit. Successful operation IDs can never be repurposed.
    perform public.commit_profile_change(a, bad_op, v, 'routine', 'save', routine);
    v := v + 1;

    -- IDs cannot be moved between profiles in the same shared account.
    begin
        perform public.commit_profile_change(b, gen_random_uuid(), vb, 'routine', 'save', routine);
        raise exception 'FAIL: existing routine reassigned to other profile';
    exception when unique_violation then null;
    end;
    if (public.read_profile_snapshot(b)->>'syncVersion')::bigint <> vb then
        raise exception 'FAIL: other profile changed';
    end if;

    workout := jsonb_build_object('id', wid, 'routineId', rid, 'name', 'Review workout',
        'startedAt', '2026-01-01T12:00:00Z', 'completedAt', '2026-01-01T13:00:00Z',
        'workoutDate', '2026-01-01', 'timeZone', 'America/New_York',
        'exercises', jsonb_build_array(jsonb_build_object('id', weid, 'name', 'Review exercise',
            'notes', 'Review note', 'sets', jsonb_build_array(jsonb_build_object(
                'id', sid, 'weight', '0', 'reps', '', 'weightUnit', 'lb')))));
    bad := jsonb_set(workout, '{exercises,0,sets,0,weight}', '"-1"'::jsonb);
    begin
        perform public.commit_profile_change(a, workout_op, v, 'workout', 'save', bad);
        raise exception 'FAIL: negative weight accepted';
    exception when invalid_parameter_value then null;
    end;
    snapshot := public.read_profile_snapshot(a);
    if (snapshot->>'syncVersion')::bigint <> v or exists
        (select 1 from jsonb_array_elements(snapshot->'history') w where w->>'id' = wid) then
        raise exception 'FAIL: partial workout remained';
    end if;
    reply := public.commit_profile_change(a, workout_op, v, 'workout', 'save', workout);
    v := v + 1;
    if not exists (select 1 from jsonb_array_elements(public.read_profile_snapshot(a)->'history') w
        where w->>'id' = wid and (w#>>'{exercises,0,sets,0,weight}')::numeric = 0
            and w#>>'{exercises,0,sets,0,reps}' = '') then
        raise exception 'FAIL: zero/unknown round trip';
    end if;

    perform public.commit_profile_change(a, gen_random_uuid(), v, 'routine', 'delete', jsonb_build_object('id', rid));
    v := v + 1;
    begin
        perform public.commit_profile_change(a, gen_random_uuid(), v, 'routine', 'save', routine);
        raise exception 'FAIL: deleted routine resurrected';
    exception when unique_violation then null;
    end;
    perform public.commit_profile_change(a, gen_random_uuid(), v, 'workout', 'delete', jsonb_build_object('id', wid));
    v := v + 1;
    snapshot := public.read_profile_snapshot(a);
    if not exists(select 1 from jsonb_array_elements(snapshot->'history') w
        where w->>'id' = wid and w->>'deletedAt' is not null) then
        raise exception 'FAIL: sample workout deletion did not retain deleted marker';
    end if;
    -- Retrying the old completed save after sample deletion returns its old receipt and
    -- cannot recreate the workout or advance the current profile version.
    perform public.commit_profile_change(a, workout_op, (reply->>'syncVersion')::bigint - 1, 'workout', 'save', workout);
    if (public.read_profile_snapshot(a)->>'syncVersion')::bigint <> v then
        raise exception 'FAIL: stale retry changed the profile';
    end if;

    -- An unrelated JWT subject gets no profile rows and cannot call the writer
    -- for the shared account, even though it has the authenticated role.
    perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    if exists(select 1 from public.profiles where id in (a, b)) or public.read_profile_snapshot(a) is not null then
        raise exception 'FAIL: unrelated account read shared data';
    end if;
    begin
        perform public.commit_profile_change(a, gen_random_uuid(), 0, 'routine', 'save', routine);
        raise exception 'FAIL: unrelated account wrote shared data';
    exception when insufficient_privilege then null;
    end;
    perform set_config('workout_tracker.smoke_passed', 'authenticated_checks_passed', true);
    raise notice 'PASS: grants, ownership, rollback, retry, conflict, profile isolation, and sample deletion checks; final ROLLBACK removes all test changes';
end;
$$;

set local role anon;
do $$
begin
    if current_setting('workout_tracker.smoke_passed', true) is distinct from 'authenticated_checks_passed' then
        raise exception 'NOT VERIFIED: run the entire smoke-test script';
    end if;
    begin
        perform public.read_profile_snapshot(gen_random_uuid());
        raise exception 'FAIL: signed-out RPC execution allowed';
    exception when insufficient_privilege then null;
    end;
    -- This marker is reached only after the preceding test blocks and the
    -- anonymous-role check have completed. ROLLBACK clears it with test data.
    perform set_config('workout_tracker.smoke_passed', 'true', true);
end;
$$;
reset role;
select case when current_setting('workout_tracker.smoke_passed', true) = 'true'
    then 'PASS - all smoke-test assertions completed'
    else 'NOT VERIFIED - run the entire script'
    end as test_result,
    'The final ROLLBACK removes sample records, receipts, and test version changes.' as cleanup;
rollback;
