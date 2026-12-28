// Run with Node.js: node --test tests/auth-backup.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness() {
    const elements = new Map();
    function element(id) {
        if (!elements.has(id)) elements.set(id, {
            hidden: true, value: '', textContent: '', disabled: false,
            handlers: {}, addEventListener(event, fn) { this.handlers[event] = fn; },
            reportValidity: () => true,
            querySelectorAll: () => [element('input'), element('button')],
            children: [],
            replaceChildren() { this.children = []; },
            appendChild(child) { this.children.push(child); },
            remove() {}, click() { this.clicked = true; }
        });
        return elements.get(id);
    }
    const store = new Map([
        ['workoutTrackerRoutines', '["legacy raw"]'],
        ['workoutTrackerHistory', '{malformed but recoverable'],
        ['other-auth-token', 'DO NOT EXPORT']
    ]);
    const changes = [];
    let blob;
    const context = vm.createContext({
        queueMicrotask,
        URL: Object.assign(class extends URL {}, {
            createObjectURL(value) { blob = value; return 'blob:test'; }, revokeObjectURL() {}
        }), Blob, Date, setTimeout() {},
        location: {origin: 'https://example.com', pathname: '/workout-tracker/'},
        window: {WorkoutTracker: {activate() {}, recovery: () => ({})}},
        document: {querySelector: element, createElement: () => {
            const item = {...element('template'), handlers: {}};
            return item;
        }, body: {appendChild() {}}},
        localStorage: {
            get length() { return store.size; },
            key: index => [...store.keys()][index],
            getItem: key => store.get(key) ?? null,
            setItem(key, value) { changes.push(key); store.set(key, value); },
            removeItem(key) { changes.push(key); store.delete(key); }
        }
    });
    return {context, element, store, changes, getBlob: () => blob};
}

test('backup preserves exact raw data, excludes tokens, and never writes storage', async () => {
    const h = harness();
    h.store.set('workout-tracker:workspace:v1:project:account:profile', '{exact raw workspace}');
    vm.runInContext(read('backup.js'), h.context);
    h.element('#export-backup-button').handlers.click();
    const result = JSON.parse(await h.getBlob().text());
    assert.equal(result.storage.workoutTrackerHistory, '{malformed but recoverable');
    assert.equal(result.storage.workoutTrackerRoutines, '["legacy raw"]');
    assert.equal(Object.keys(result.storage).length, 2);
    assert.equal(result.version, 3);
    assert.equal(Object.values(result.workspaces)[0], '{exact raw workspace}');
    assert.ok(!(await h.getBlob().text()).includes('DO NOT EXPORT'));
    assert.deepEqual(h.changes, []);
    h.context.localStorage.getItem = () => { throw Error('denied'); };
    h.element('#export-backup-button').handlers.click();
    assert.match(h.element('#backup-status').textContent, /Backup failed/);
    h.context.window.WorkoutTracker.recovery = () => ({profile: {draft: 'unsaved work'}});
    h.element('#export-backup-button').handlers.click();
    const recovery = JSON.parse(await h.getBlob().text());
    assert.equal(recovery.unsavedRecovery.profile.draft, 'unsaved work');
    assert.equal(recovery.storage, null);
    assert.match(h.element('#backup-status').textContent, /in-memory recovery only/);
});

test('unconfigured auth stays disabled without touching storage', async () => {
    const h = harness();
    vm.runInContext(read('auth.js'), h.context);
    await tick();
    assert.match(h.element('#account-status').textContent, /awaiting/);
    assert.deepEqual(h.changes, []);
});

test('auth restores sessions, handles login/errors, signs out without legacy writes', async () => {
    const h = harness();
    let listener;
    let options;
    const session = {user: {id: 'account-a', email: 'a@example.com'}};
    const calls = [];
    const auth = {
        onAuthStateChange(fn) { listener = fn; fn('INITIAL_SESSION', session); },
        async signInWithPassword(credentials) { calls.push(credentials.email); return {data: {session}}; },
        async signOut(opts) { assert.equal(opts.scope, 'local'); listener('SIGNED_OUT', null); return {}; }
    };
    const profileRows = [{id: 'profile-1', name: 'Me', slot: 1}, {id: 'profile-2', name: 'Girlfriend', slot: 2}];
    const from = table => {
        assert.equal(table, 'profiles');
        return {select: () => ({eq: () => ({order: async () => ({data: profileRows})})})};
    };
    h.context.mockImport = async () => ({createClient(url, key, opts) { options = opts; return {auth, from}; }});
    h.context.window.WORKOUT_SUPABASE_CONFIG = {url: 'https://project.supabase.co', publishableKey: 'sb_publishable_test'};
    vm.runInContext(read('auth.js').replace(/await import\('[^']+'\)/, 'await mockImport()'), h.context);
    await tick();
    assert.match(h.element('#account-status').textContent, /a@example.com/);
    assert.equal(options.auth.persistSession, true);
    assert.equal(options.auth.autoRefreshToken, true);
    assert.equal(h.element('#profile-picker').hidden, false);
    assert.equal(h.element('#tracker-content').hidden, true);
    h.element('#profile-options').children[0].handlers.click();
    assert.equal(h.element('#tracker-content').hidden, false);
    assert.equal(h.store.get('workout-tracker:project.supabase.co:last-profile:account-a'), 'profile-1');
    h.element('#switch-profile-button').handlers.click();
    assert.equal(h.element('#tracker-content').hidden, true);
    assert.equal(h.element('#account-form').hidden, true);
    h.element('#profile-options').children[1].handlers.click();
    assert.match(h.element('#account-status').textContent, /Girlfriend/);
    listener('SIGNED_OUT', null);
    h.element('#account-email').value = ' a@example.com ';
    h.element('#account-password').value = 'password123';
    h.element('#account-form').handlers.submit({preventDefault() {}});
    await tick();
    assert.deepEqual(calls, ['a@example.com']);
    assert.equal(h.element('#account-password').value, '');
    assert.match(h.element('#account-status').textContent, /Girlfriend/);
    await h.element('#sign-out-button').handlers.click();
    assert.equal(h.element('#account-form').hidden, false);
    auth.signInWithPassword = async () => ({error: {message: 'Invalid login credentials'}});
    h.element('#account-password').value = 'wrongpassword';
    h.element('#account-form').handlers.submit({preventDefault() {}});
    await tick();
    assert.match(h.element('#account-message').textContent, /Invalid login/);
    assert.equal(h.element('#sign-out-button').disabled, false);
    listener('SIGNED_IN', {user: {id: 'account-b', email: 'b@example.com'}});
    assert.match(h.element('#account-status').textContent, /b@example.com/);
    assert.ok(!h.element('#account-status').textContent.includes('a@example.com'));
    auth.signOut = async () => ({error: {message: 'Network unavailable'}});
    await h.element('#sign-out-button').handlers.click();
    assert.match(h.element('#account-message').textContent, /Network unavailable/);
    assert.equal(h.element('#sign-out-button').hidden, false);
    assert.ok(h.changes.every(key => key.startsWith('workout-tracker:project.supabase.co:')));
});

test('profile responses after sign-out are ignored and failures permit retry', async () => {
    const h = harness();
    let listener;
    let resolveQuery;
    let fail = false;
    const auth = {onAuthStateChange(fn) { listener = fn; fn('INITIAL_SESSION', {user: {id: 'account-a'}}); }};
    const from = () => ({select: () => ({eq: () => ({order: () => fail
        ? Promise.resolve({error: {message: 'Offline'}})
        : new Promise(resolve => { resolveQuery = resolve; })})})});
    h.context.mockImport = async () => ({createClient: () => ({auth, from})});
    h.context.window.WORKOUT_SUPABASE_CONFIG = {url: 'https://project.supabase.co', publishableKey: 'sb_publishable_test'};
    vm.runInContext(read('auth.js').replace(/await import\('[^']+'\)/, 'await mockImport()'), h.context);
    await tick();
    listener('SIGNED_OUT', null);
    resolveQuery({data: [{id: 'stale-profile', name: 'Old account'}]});
    await tick();
    assert.equal(h.element('#tracker-content').hidden, true);
    assert.equal(h.element('#profile-picker').hidden, true);
    assert.equal(h.element('#profile-options').children.length, 0);
    fail = true;
    listener('SIGNED_IN', {user: {id: 'account-b'}});
    await tick();
    assert.match(h.element('#profile-status').textContent, /Profiles unavailable/);
    assert.equal(h.element('#retry-profiles-button').disabled, false);
    assert.deepEqual(h.changes.filter(key => key.startsWith('workoutTracker')), []);
});

test('secret keys are rejected before SDK load or storage access', async () => {
    const h = harness();
    h.context.window.WORKOUT_SUPABASE_CONFIG = {url: 'https://project.supabase.co', publishableKey: 'sb_secret_forbidden'};
    vm.runInContext(read('auth.js'), h.context);
    await tick();
    assert.match(h.element('#account-message').textContent, /publishable key/);
    assert.deepEqual(h.changes, []);
});
