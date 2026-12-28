const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const clone = value => JSON.parse(JSON.stringify(value));
const scope = id => ({project: 'project.supabase.co', userId: 'shared-account', profileId: id, profileName: id});
const routine = id => ({id, name: id, exercises: [{id: id + '-exercise', name: 'Bench Press'}]});
const workout = id => ({id, routineId: null, name: id, startedAt: '2026-01-01T12:00:00Z',
    completedAt: '2026-01-01T13:00:00Z', workoutDate: '2026-01-01', timeZone: 'America/New_York',
    exercises: [{id: id + '-exercise', name: 'Bench Press', notes: '', sets: [{id: id + '-set', weight: '45', reps: '8'}]}]});
const tick = () => new Promise(resolve => setImmediate(resolve));

function server() {
    const profiles = new Map();
    const receipts = new Map();
    const calls = [];
    let commits = 0;
    const backend = {
        calls, profiles, receipts, lostResponse: false, offline: false, beforeReply: null, readGate: null, rejectNext: null,
        get commits() { return commits; },
        get(id) {
            if (!profiles.has(id)) profiles.set(id, {profileId: id, syncVersion: 0, routines: [], history: []});
            return profiles.get(id);
        },
        async rpc(name, args) {
            calls.push({name, args: clone(args)});
            if (backend.offline) return {error: {message: 'Offline'}};
            if (name === 'read_profile_snapshot') {
                const snapshot = clone(backend.get(args.p_profile_id));
                if (backend.readGate) await backend.readGate;
                return {data: snapshot};
            }
            if (backend.rejectNext) { const error = backend.rejectNext; backend.rejectNext = null; return {error}; }
            const stored = receipts.get(args.p_operation_id);
            if (stored) {
                assert.deepEqual(clone(args), stored.args, 'sent request must remain immutable on retry');
                return {data: clone(stored.result)};
            }
            const profile = backend.get(args.p_profile_id);
            if (args.p_expected_version !== profile.syncVersion) return {error: {code: '40001', message: 'Profile version conflict'}};
            const field = args.p_kind === 'routine' ? 'routines' : 'history';
            const current = profile[field].find(item => item.id === args.p_payload.id);
            if (args.p_action === 'delete') {
                if (!current || current.deletedAt) return {error: {code: '23503', message: 'Record unavailable'}};
                current.deletedAt = '2026-01-02T00:00:00Z';
            } else {
                if (current?.deletedAt || (current && args.p_kind === 'workout')) return {error: {code: '23505', message: 'Record already exists'}};
                profile[field] = profile[field].filter(item => item.id !== args.p_payload.id);
                profile[field].push({...clone(args.p_payload), deletedAt: null});
            }
            profile.syncVersion++;
            commits++;
            const result = {operationId: args.p_operation_id, profileId: args.p_profile_id, syncVersion: profile.syncVersion};
            receipts.set(args.p_operation_id, {args: clone(args), result: clone(result)});
            if (backend.beforeReply) await backend.beforeReply(args);
            if (backend.lostResponse) { backend.lostResponse = false; return {error: {message: 'Response lost after commit'}}; }
            return {data: result};
        }
    };
    return backend;
}

function client(backend, disk = new Map(), changed = () => {}) {
    const context = vm.createContext({window: {}, crypto: webcrypto, Intl, Date,
        setTimeout, clearTimeout, queueMicrotask, Uint8Array});
    for (const name of ['profile-storage.js', 'cloud-sync.js']) vm.runInContext(
        fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), context);
    let denied = false;
    const storage = new context.window.ProfileStorage({getItem: key => disk.get(key) ?? null,
        setItem(key, value) { if (denied) throw new Error('Storage quota exceeded'); disk.set(key, value); }});
    const engine = new context.window.CloudSync(storage, changed);
    engine.setSession(backend, 'shared-account', 'project.supabase.co');
    const local = {
        disk, storage, engine, Class: context.window.CloudSync,
        deny: value => { denied = value; },
        load: id => storage.load(scope(id)),
        state: id => clone(storage.peek(scope(id))),
        edit(id, fn) {
            const previous = storage.peek(scope(id));
            const next = clone(previous); fn(next);
            storage.save(scope(id), context.window.CloudSync.stage(previous, next));
        }
    };
    return local;
}

test('sync requires opt-in and merges local records with remote records without silent upload', async () => {
    const backend = server(); backend.get('Dilip').routines.push(routine('cloud-only'));
    const h = client(backend); h.load('Dilip');
    h.edit('Dilip', state => { state.routines.push(routine('local-only')); });
    await h.engine.run(scope('Dilip'));
    assert.equal(backend.calls.length, 0);
    await h.engine.enable(scope('Dilip'));
    assert.equal(backend.commits, 1);
    assert.deepEqual(h.state('Dilip').routines.map(r => r.id).sort(), ['cloud-only', 'local-only']);
    assert.equal(h.state('Dilip').sync.queue.length, 0);
    assert.equal(h.state('Dilip').sync.archive[0].workspace.routines[0].id, 'local-only');
});

test('lost confirmation survives reload and retries the exact durable operation without duplicates', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    h.edit('Dilip', state => { state.history.push(workout('session-1')); });
    const operation = h.state('Dilip').sync.queue[0];
    backend.beforeReply = async args => {
        const persisted = JSON.parse(h.disk.get(h.storage.key(scope('Dilip'))));
        assert.equal(persisted.sync.queue[0].id, args.p_operation_id);
        assert.equal(persisted.sync.queue[0].expectedVersion, 0);
    };
    backend.lostResponse = true;
    await h.engine.run(scope('Dilip'));
    assert.equal(backend.commits, 1);
    assert.equal(h.state('Dilip').sync.queue[0].id, operation.id);
    const reloaded = client(backend, h.disk); reloaded.load('Dilip'); backend.beforeReply = null;
    await reloaded.engine.run(scope('Dilip'), true);
    assert.equal(backend.commits, 1);
    assert.equal(reloaded.state('Dilip').history.length, 1);
    assert.equal(reloaded.state('Dilip').sync.queue.length, 0);
    const writes = backend.calls.filter(call => call.name === 'commit_profile_change');
    assert.deepEqual(writes[0].args, writes[1].args);
});

test('local storage failure prevents sending; an acknowledgment write failure is safe to retry after reload', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    h.edit('Dilip', state => { state.routines.push(routine('routine-1')); });
    h.deny(true); await h.engine.run(scope('Dilip'));
    assert.equal(backend.commits, 0);
    assert.equal(backend.calls.filter(c => c.name === 'commit_profile_change').length, 0);
    h.deny(false); h.storage.save(scope('Dilip'), h.storage.peek(scope('Dilip')));
    backend.beforeReply = async () => { h.deny(true); };
    await h.engine.run(scope('Dilip'), true);
    assert.equal(backend.commits, 1);
    const raw = JSON.parse(h.disk.get(h.storage.key(scope('Dilip'))));
    assert.equal(raw.sync.queue.length, 1, 'disk still has original request if acknowledgment cannot be persisted');
    backend.beforeReply = null;
    const reloaded = client(backend, h.disk); reloaded.load('Dilip');
    await reloaded.engine.run(scope('Dilip'), true);
    assert.equal(backend.commits, 1);
    assert.equal(reloaded.state('Dilip').sync.queue.length, 0);
});

test('another device causes a conflict; reapplying local changes is explicit and uses new request IDs', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    backend.get('Dilip').routines.push(routine('other-device'));
    backend.get('Dilip').syncVersion++;
    h.edit('Dilip', state => { state.routines.push(routine('local-edit')); });
    const original = h.state('Dilip').sync.queue[0].id;
    await h.engine.run(scope('Dilip'));
    assert.equal(h.state('Dilip').sync.conflict, true);
    assert.equal(h.state('Dilip').routines[0].id, 'local-edit');
    const count = backend.calls.length; await h.engine.run(scope('Dilip'), true);
    assert.equal(backend.calls.length, count, 'retry must not silently rebase a conflict');
    await h.engine.keepLocal(scope('Dilip'));
    const writes = backend.calls.filter(c => c.name === 'commit_profile_change');
    assert.notEqual(writes[1].args.p_operation_id, original);
    assert.deepEqual(h.state('Dilip').routines.map(r => r.id).sort(), ['local-edit', 'other-device']);
    assert.equal(h.state('Dilip').sync.conflict, false);
});

test('choosing the cloud copy archives pending edits and preserves the active workout draft', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    h.edit('Dilip', state => { state.routines.push(routine('local-edit')); state.draft = {...workout('unfinished'), routineId: 'local-edit'}; });
    backend.get('Dilip').syncVersion++;
    await h.engine.run(scope('Dilip'));
    await h.engine.enable(scope('Dilip'), true);
    assert.equal(h.state('Dilip').routines.length, 0);
    assert.equal(h.state('Dilip').draft.id, 'unfinished');
    assert.equal(h.state('Dilip').sync.queue.length, 0);
    const archived = h.state('Dilip').sync.archive.at(-1).workspace;
    assert.equal(archived.routines[0].id, 'local-edit');
    assert.equal(archived.sync.queue.length, 1);
    h.edit('Dilip', state => { state.history.push(state.draft); state.draft = null; });
    assert.equal(h.state('Dilip').sync.queue[0].payload.routineId, null, 'retained workout remains savable after archiving its local-only routine');
});

test('an uncertain sent save must be retried before choosing the cloud copy', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    h.edit('Dilip', state => { state.history.push(workout('session-1')); });
    backend.lostResponse = true; await h.engine.run(scope('Dilip'));
    await h.engine.enable(scope('Dilip'), true);
    assert.equal(h.state('Dilip').sync.queue.length, 1);
    assert.match(h.state('Dilip').sync.error, /uncertain save/);
    await h.engine.run(scope('Dilip'), true);
    assert.equal(h.state('Dilip').sync.queue.length, 0);
    assert.equal(backend.commits, 1);
});

test('definitively rejected payloads can be archived without trapping the user in endless retries', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    h.edit('Dilip', state => { state.history.push(workout('invalid-session')); });
    backend.rejectNext = {code: '23514', message: 'Invalid unit'};
    await h.engine.run(scope('Dilip'));
    assert.equal(h.state('Dilip').sync.queue[0].rejected, true);
    await h.engine.enable(scope('Dilip'), true);
    assert.equal(h.state('Dilip').sync.queue.length, 0);
    assert.equal(h.state('Dilip').sync.archive.at(-1).workspace.history[0].id, 'invalid-session');
    assert.equal(backend.commits, 0);
});

test('two devices based on the same profile version produce one commit and a retained conflict', async () => {
    const backend = server(); const first = client(backend); const second = client(backend);
    first.load('Dilip'); second.load('Dilip');
    await first.engine.enable(scope('Dilip')); await second.engine.enable(scope('Dilip'));
    first.edit('Dilip', state => { state.routines.push(routine('first-device')); });
    second.edit('Dilip', state => { state.routines.push(routine('second-device')); });
    await Promise.all([first.engine.run(scope('Dilip')), second.engine.run(scope('Dilip'))]);
    assert.equal(backend.commits, 1);
    const conflicts = [first.state('Dilip'), second.state('Dilip')].filter(state => state.sync.conflict);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].sync.queue.length, 1);
});

test('profile queues stay scoped and sign-out during a save retains its original request', async () => {
    const backend = server(); const changes = [];
    const h = client(backend, new Map(), (s, state) => changes.push({profileId: s.profileId, state: clone(state)}));
    h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    h.load('Keertana'); await h.engine.enable(scope('Keertana'));
    h.edit('Dilip', state => { state.routines.push(routine('dilip-routine')); });
    let release; const gate = new Promise(resolve => { release = resolve; });
    backend.beforeReply = async () => gate;
    const saving = h.engine.run(scope('Dilip')); await tick();
    h.engine.setSession(null, null, null); release(); await saving;
    assert.equal(h.state('Dilip').sync.queue.length, 1);
    assert.equal(h.state('Keertana').routines.length, 0);
    h.engine.setSession(backend, 'shared-account', 'project.supabase.co'); backend.beforeReply = null;
    await h.engine.run(scope('Dilip'));
    assert.equal(backend.commits, 1);
    assert.equal(h.state('Dilip').sync.queue.length, 0);
    assert.equal(backend.get('Keertana').routines.length, 0);
});

test('a delayed read cannot erase new pending edits or replace an open routine editor', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    let release; backend.readGate = new Promise(resolve => { release = resolve; });
    const reading = h.engine.run(scope('Dilip')); await tick();
    h.edit('Dilip', state => { state.routines.push(routine('new-local')); });
    release(); backend.readGate = null; await reading; await tick();
    assert.ok(h.state('Dilip').routines.some(r => r.id === 'new-local'));
    h.edit('Dilip', state => { state.routineDraft = {name: 'Unsaved edit', editingId: null, exercises: []}; });
    const reads = backend.calls.filter(c => c.name === 'read_profile_snapshot').length;
    backend.get('Dilip').syncVersion++;
    await h.engine.run(scope('Dilip'));
    assert.equal(backend.calls.filter(c => c.name === 'read_profile_snapshot').length, reads);
    assert.equal(h.state('Dilip').routineDraft.name, 'Unsaved edit');
});

test('offline creates followed by clearing history are sent in order without resurrection', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip'); await h.engine.enable(scope('Dilip'));
    backend.offline = true;
    h.edit('Dilip', state => { state.history.push(workout('session-1')); });
    await h.engine.run(scope('Dilip'));
    h.edit('Dilip', state => { state.history = []; });
    assert.equal(h.state('Dilip').sync.queue.length, 2);
    backend.offline = false; await h.engine.run(scope('Dilip'), true);
    assert.equal(backend.commits, 2);
    assert.ok(backend.get('Dilip').history[0].deletedAt);
    assert.equal(h.state('Dilip').history.length, 0);
    assert.equal(h.state('Dilip').sync.queue.length, 0);
});

test('bootstrap rejects conflicting cloud IDs without overwriting local records', async () => {
    const backend = server(); backend.get('Dilip').routines.push({...routine('same-id'), name: 'Cloud version'});
    const h = client(backend); h.load('Dilip');
    h.edit('Dilip', state => { state.routines.push(routine('same-id')); });
    await h.engine.enable(scope('Dilip'));
    assert.equal(backend.commits, 0);
    assert.equal(h.state('Dilip').routines[0].name, 'same-id');
    assert.equal(h.state('Dilip').sync.enabled, false);
    assert.match(h.state('Dilip').sync.error, /conflicts with a cloud record/);
});

test('matching imported timestamps/numbers normalize without duplicate uploads; malformed queues stay untouched', async () => {
    const backend = server(); const cloud = workout('same-session');
    cloud.startedAt = '2026-01-01T12:00:00+00:00'; cloud.completedAt = '2026-01-01T13:00:00+00:00';
    cloud.exercises[0].sets[0].weight = '45.0000'; backend.get('Dilip').history.push(cloud);
    const h = client(backend); h.load('Dilip');
    h.edit('Dilip', state => { state.history.push(workout('same-session')); });
    await h.engine.enable(scope('Dilip')); assert.equal(backend.commits, 0);
    const badKey = h.storage.key(scope('Broken'));
    const bad = clone(h.state('Dilip')); bad.sync.queue = [{id: 'not-a-uuid'}];
    h.disk.set(badKey, JSON.stringify(bad));
    const before = h.disk.get(badKey);
    assert.throws(() => h.load('Broken'), /Invalid cloud queue/);
    assert.equal(h.disk.get(badKey), before);
});

test('a second device downloads the same profile while keeping the other profile empty', async () => {
    const backend = server(); const laptop = client(backend); laptop.load('Dilip');
    laptop.edit('Dilip', state => { state.routines.push(routine('shared-routine')); state.history.push(workout('shared-session')); });
    await laptop.engine.enable(scope('Dilip'));
    const phone = client(backend); phone.load('Dilip'); await phone.engine.enable(scope('Dilip'));
    assert.equal(phone.state('Dilip').routines[0].id, 'shared-routine');
    assert.equal(phone.state('Dilip').history[0].id, 'shared-session');
    phone.load('Keertana'); await phone.engine.enable(scope('Keertana'));
    assert.equal(phone.state('Keertana').routines.length, 0);
    assert.equal(phone.state('Keertana').history.length, 0);
});

test('operation UUID fallback works when randomUUID is unavailable on an HTTP phone origin', () => {
    const context = vm.createContext({window: {}, crypto: {getRandomValues: buffer => webcrypto.getRandomValues(buffer)},
        Uint8Array, Intl, Date, setTimeout, clearTimeout, queueMicrotask});
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'cloud-sync.js'), 'utf8'), context);
    const previous = {version: 1, routines: [], history: [], draft: null, routineDraft: null,
        sync: {...context.window.CloudSync.blank(), enabled: true, version: 0}};
    const next = clone(previous); next.routines.push(routine('http-origin'));
    const staged = context.window.CloudSync.stage(previous, next);
    assert.match(staged.sync.queue[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('empty devices automatically connect and read existing cloud records without uploading', async () => {
    const backend = server(); backend.get('Dilip').routines.push(routine('already-saved'));
    const h = client(backend); h.load('Dilip'); await h.engine.connect(scope('Dilip'));
    assert.equal(h.state('Dilip').sync.enabled, true);
    assert.equal(h.state('Dilip').routines[0].id, 'already-saved');
    assert.equal(backend.commits, 0);
    backend.get('Dilip').routines[0].name = 'Updated on laptop'; backend.get('Dilip').syncVersion++;
    await h.engine.connect(scope('Dilip'));
    assert.equal(h.state('Dilip').routines[0].name, 'Updated on laptop');
});

test('automatic connection never uploads or replaces existing local-only data', async () => {
    const backend = server(); backend.get('Dilip').routines.push(routine('cloud-record'));
    const h = client(backend); h.load('Dilip'); h.edit('Dilip', state => { state.routines.push(routine('local-record')); });
    await h.engine.connect(scope('Dilip'));
    assert.equal(backend.calls.length, 0);
    assert.equal(h.state('Dilip').routines[0].id, 'local-record');
    assert.equal(h.state('Dilip').sync.enabled, false);
    assert.equal(backend.commits, 0);
});

test('local data created during automatic startup read still requires explicit upload review', async () => {
    const backend = server(); const h = client(backend); h.load('Dilip');
    let release; backend.readGate = new Promise(resolve => { release = resolve; });
    const connecting = h.engine.connect(scope('Dilip')); await tick();
    h.edit('Dilip', state => { state.routines.push(routine('typed-during-load')); });
    release(); backend.readGate = null; await connecting;
    assert.equal(backend.commits, 0);
    assert.equal(h.state('Dilip').routines[0].id, 'typed-during-load');
    assert.equal(h.state('Dilip').sync.enabled, false);
    assert.equal(h.state('Dilip').sync.error, null);
});
