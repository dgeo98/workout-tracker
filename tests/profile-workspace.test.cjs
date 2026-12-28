const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const scope = profileId => ({project: 'project.supabase.co', userId: 'shared-user', profileId, profileName: profileId});

function app(data = new Map(), backend = null) {
    const elements = new Map();
    const events = {};
    let denied = false;
    function element(id) {
        if (!elements.has(id)) {
            const classes = new Set(id === '#routine-form-container' ? ['hidden'] : []);
            elements.set(id, {
                value: '', hidden: false, dataset: {}, textContent: '', innerHTML: '', handlers: {},
                classList: {contains: name => classes.has(name), add: name => classes.add(name), remove: name => classes.delete(name), toggle() {}},
                setAttribute() {}, focus() {}, appendChild() {},
                querySelectorAll: () => [], addEventListener(name, fn) { this.handlers[name] = fn; }
            });
        }
        return elements.get(id);
    }
    const storage = {
        getItem: key => data.get(key) ?? null,
        setItem(key, value) { if (denied) throw new Error('Quota exceeded'); data.set(key, value); },
        get length() { return data.size; }, key: index => [...data.keys()][index]
    };
    const context = vm.createContext({
        window: {WORKOUT_SUPABASE_CONFIG: {url: 'https://project.supabase.co'}, addEventListener: (name, fn) => { events[name] = fn; }},
        document: {addEventListener() {}, querySelector: element, querySelectorAll: () => [], createElement: () => element('new-' + Math.random())},
        localStorage: storage, crypto: require('node:crypto').webcrypto,
        queueMicrotask, setTimeout, clearTimeout, URL,
        alert() {}, confirm: () => true, console
    });
    vm.runInContext(source('profile-storage.js'), context);
    if (backend) vm.runInContext(source('cloud-sync.js'), context);
    vm.runInContext(source('script.js'), context);
    if (backend) context.window.WorkoutTracker.setCloudSession(backend, 'shared-user');
    const run = code => vm.runInContext(code, context);
    return {context, run, element, data, storage, events, deny: value => { denied = value; },
        activate: id => context.window.WorkoutTracker.activate(id ? scope(id) : null),
        state: () => JSON.parse(run('JSON.stringify(workspaceSnapshot())'))};
}

function createRoutine(h) {
    h.run('openNewRoutineForm(); routineNameInput.value = "Push"; selectedLibraryExercise = "Barbell Bench Press"; addExerciseToRoutineForm();');
    h.element('#save-routine-button').handlers.click();
}

test('routines/history/drafts are independent and legacy storage is untouched', () => {
    const legacy = new Map([['workoutTrackerRoutines', 'original routines'], ['workoutTrackerHistory', 'original history']]);
    const h = app(legacy);
    h.activate('Dilip'); createRoutine(h);
    h.run('startWorkout(routines[0].id); updateSetValue(activeWorkout.exercises[0].id, activeWorkout.exercises[0].sets[0].id, "weight", "45");');
    const draftId = h.state().draft.id;
    h.activate(null); h.activate('Keertana');
    assert.equal(h.state().routines.length, 0);
    assert.equal(h.state().draft, null);
    h.activate('Dilip');
    assert.equal(h.state().draft.id, draftId);
    h.element('#finish-workout-button').handlers.click();
    assert.equal(h.state().draft, null);
    assert.equal(h.state().history.length, 1);
    h.activate('Keertana'); assert.equal(h.state().history.length, 0);
    const reloaded = app(legacy); reloaded.activate('Dilip');
    assert.equal(reloaded.state().history.length, 1);
    assert.equal(reloaded.state().draft, null);
    assert.equal(legacy.get('workoutTrackerRoutines'), 'original routines');
    assert.equal(legacy.get('workoutTrackerHistory'), 'original history');
});

test('workout sets/notes and routine edits survive refresh and switching', () => {
    const h = app(); h.activate('Dilip'); createRoutine(h);
    h.run('startWorkout(routines[0].id); updateSetValue(activeWorkout.exercises[0].id, activeWorkout.exercises[0].sets[0].id, "reps", "8"); addSet(activeWorkout.exercises[0].id);');
    h.run('activeWorkout.exercises[0].notes = "next session"; persistWorkspace(); openEditRoutineForm(routines[0].id); routineNameInput.value = "New name";');
    h.element('#routine-name').handlers.input();
    const reloaded = app(h.data); reloaded.activate('Dilip');
    assert.equal(reloaded.state().draft.exercises[0].sets.length, 2);
    assert.equal(reloaded.state().draft.exercises[0].notes, 'next session');
    assert.equal(reloaded.state().routineDraft.name, 'New name');
    reloaded.activate('Keertana'); assert.equal(reloaded.state().routineDraft, null);
    reloaded.activate('Dilip'); assert.equal(reloaded.state().routineDraft.name, 'New name');
    reloaded.element('#cancel-workout-button').handlers.click();
    const again = app(h.data); again.activate('Dilip'); assert.equal(again.state().draft, null);
});

test('failed finish retains the entered workout and exports unsaved recovery until retry', () => {
    const h = app(); h.activate('Dilip'); createRoutine(h);
    h.run('startWorkout(routines[0].id); updateSetValue(activeWorkout.exercises[0].id, activeWorkout.exercises[0].sets[0].id, "weight", "20");');
    h.deny(true);
    h.run('updateSetValue(activeWorkout.exercises[0].id, activeWorkout.exercises[0].sets[0].id, "reps", "12");');
    h.element('#finish-workout-button').handlers.click();
    assert.equal(h.state().history.length, 0);
    assert.equal(h.state().draft.exercises[0].sets[0].reps, '12');
    assert.match(h.element('#workspace-status').textContent, /NOT saved/);
    assert.equal(Object.keys(h.context.window.WorkoutTracker.recovery()).length, 1);
    let warned = false; h.events.beforeunload({preventDefault() { warned = true; }}); assert.equal(warned, true);
    h.activate('Keertana'); h.activate('Dilip');
    assert.equal(h.state().draft.exercises[0].sets[0].reps, '12');
    h.deny(false); h.element('#finish-workout-button').handlers.click();
    assert.equal(h.state().history.length, 1);
    assert.equal(h.state().draft, null);
    assert.equal(Object.keys(h.context.window.WorkoutTracker.recovery()).length, 0);
});

test('malformed records are preserved and conflicting tabs do not silently overwrite observed changes', () => {
    const h = app(); h.activate('Dilip'); createRoutine(h);
    const other = app(h.data); other.activate('Dilip');
    h.run('openEditRoutineForm(routines[0].id); routineNameInput.value = "First tab"; persistWorkspace();');
    const before = [...h.data.values()][0];
    other.run('openEditRoutineForm(routines[0].id); routineNameInput.value = "Second tab"; persistWorkspace();');
    assert.equal([...h.data.values()][0], before);
    assert.match(other.element('#workspace-status').textContent, /another tab/);
    const key = h.run('workspaceStorage.key({project:"project.supabase.co", userId:"shared-user", profileId:"Broken"})');
    h.data.set(key, '{broken');
    assert.throws(() => h.activate('Broken'));
    assert.equal(h.data.get(key), '{broken');
    const accountKey = h.run('workspaceStorage.key({project:"project.supabase.co", userId:"other-user", profileId:"Dilip"})');
    assert.ok(!h.data.has(accountKey));
    h.context.window.WorkoutTracker.activate({...scope('Dilip'), userId: 'other-user'});
    assert.equal(h.state().routines.length, 0);
    assert.equal(h.state().draft, null);
    h.context.window.WorkoutTracker.activate({...scope('Dilip'), project: 'another-project.supabase.co'});
    assert.equal(h.state().history.length, 0);
});

test('actual tracker handlers enqueue cloud saves, retain offline completions, and isolate profile UI', async () => {
    const remote = new Map();
    let offline = false;
    const writes = [];
    const backend = {async rpc(name, args) {
        if (offline) return {error: {message: 'Offline'}};
        const id = args.p_profile_id;
        if (!remote.has(id)) remote.set(id, {profileId: id, syncVersion: 0, routines: [], history: []});
        const data = remote.get(id);
        if (name === 'read_profile_snapshot') return {data: JSON.parse(JSON.stringify(data))};
        if (args.p_expected_version !== data.syncVersion) return {error: {code: '40001', message: 'Conflict'}};
        writes.push(args);
        const field = args.p_kind === 'routine' ? 'routines' : 'history';
        data[field] = data[field].filter(item => item.id !== args.p_payload.id);
        if (args.p_action === 'save') data[field].push(JSON.parse(JSON.stringify(args.p_payload)));
        data.syncVersion++;
        return {data: {operationId: args.p_operation_id, profileId: id, syncVersion: data.syncVersion}};
    }};
    const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
    const h = app(new Map(), backend); h.activate('Dilip'); createRoutine(h);
    assert.equal(writes.length, 0, 'local routines must not upload before explicit opt-in');
    h.element('#enable-cloud-sync').handlers.click(); await settle();
    assert.equal(h.state().sync.queue.length, 0);
    assert.equal(writes.length, 1);
    offline = true;
    h.run('startWorkout(routines[0].id); updateSetValue(activeWorkout.exercises[0].id, activeWorkout.exercises[0].sets[0].id, "reps", "8");');
    h.element('#finish-workout-button').handlers.click(); await settle();
    assert.equal(h.state().draft, null);
    assert.equal(h.state().history.length, 1);
    assert.equal(h.state().sync.queue.length, 1);
    assert.match(h.element('#cloud-status').textContent, /Needs attention/);
    h.activate('Keertana'); assert.equal(h.state().history.length, 0);
    assert.equal(h.element('#enable-cloud-sync').hidden, true);
    h.activate('Dilip'); offline = false;
    h.element('#refresh-cloud-sync').handlers.click(); await settle();
    assert.equal(h.state().sync.queue.length, 0);
    assert.equal(writes.length, 2);
    assert.equal(remote.get('Dilip').history.length, 1);
    assert.match(h.element('#cloud-status').textContent, /Synced/);
});

test('profile selection automatically displays cloud routines without an enable button', async () => {
    const backend = {async rpc(name, args) {
        assert.equal(name, 'read_profile_snapshot');
        return {data: {profileId: args.p_profile_id, syncVersion: 0, history: [], routines: [{
            id: args.p_profile_id + '-routine', name: args.p_profile_id + ' routine',
            exercises: [{id: args.p_profile_id + '-exercise', name: 'Bench Press'}]
        }]}};
    }};
    const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };
    const h = app(new Map(), backend); h.activate('Dilip'); await settle();
    assert.equal(h.state().routines[0].id, 'Dilip-routine');
    assert.equal(h.element('#enable-cloud-sync').hidden, true);
    h.activate('Keertana'); await settle();
    assert.equal(h.state().routines[0].id, 'Keertana-routine');
    const reloaded = app(h.data, backend); reloaded.activate('Dilip'); await settle();
    assert.equal(reloaded.state().routines[0].id, 'Dilip-routine');
    assert.equal(reloaded.element('#enable-cloud-sync').hidden, true);
});

test('preexisting local-only workspace stays intact behind an explicit upload choice', async () => {
    const local = app(); local.activate('Dilip'); createRoutine(local);
    const original = local.state().routines[0].id;
    let requests = 0;
    const backend = {async rpc() { requests++; throw new Error('Must not automatically upload local data'); }};
    const h = app(local.data, backend); h.activate('Dilip');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests, 0);
    assert.equal(h.state().routines[0].id, original);
    assert.equal(h.element('#enable-cloud-sync').hidden, false);
    assert.match(h.element('#cloud-status').textContent, /Local-only records need review/);
});
