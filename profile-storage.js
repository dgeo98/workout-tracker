/* One atomic localStorage snapshot per project/account/profile. No cloud writes. */
(function () {
    const clone = value => JSON.parse(JSON.stringify(value));
    const text = value => typeof value === 'string';
    const identifier = value => text(value) && /^[A-Za-z0-9_.:-]+$/.test(value);
    const named = value => value && identifier(value.id) && text(value.name);
    const routine = value => named(value) && Array.isArray(value.exercises) && value.exercises.every(named);
    const workout = value => named(value) && text(value.startedAt) &&
        Array.isArray(value.exercises) && value.exercises.every(exercise => named(exercise) &&
            text(exercise.notes) && Array.isArray(exercise.sets) && exercise.sets.every(set =>
                set && identifier(set.id) && text(set.weight) && text(set.reps)));
    function validate(state) {
        if (!state || state.version !== 1 || !Array.isArray(state.routines) ||
            !state.routines.every(routine) || !Array.isArray(state.history) ||
            !state.history.every(item => workout(item) && text(item.completedAt)) ||
            !(state.draft === null || workout(state.draft)) ||
            !(state.routineDraft === null || (text(state.routineDraft.name) &&
                (state.routineDraft.editingId === null || text(state.routineDraft.editingId)) &&
                Array.isArray(state.routineDraft.exercises) && state.routineDraft.exercises.every(named)))) {
            throw new Error('Stored profile data is invalid. Download a backup before attempting recovery.');
        }
        if (state.sync !== undefined && state.sync !== null && window.CloudSync) window.CloudSync.validate(state.sync);
    }
    class ProfileStorage {
        constructor(storage) { this.storage = storage; this.entries = new Map(); }
        key(scope) {
            if (!scope || !scope.project || !scope.userId || !scope.profileId) throw new Error('Select a profile first.');
            return 'workout-tracker:workspace:v1:' + [scope.project, scope.userId, scope.profileId]
                .map(encodeURIComponent).join(':');
        }
        load(scope) {
            const key = this.key(scope);
            const cached = this.entries.get(key);
            // Unsaved state is never replaced by an older disk snapshot on switching.
            if (cached?.dirty) return clone(cached.state);
            const raw = this.storage.getItem(key);
            const state = raw === null
                ? {version: 1, routines: [], history: [], draft: null, routineDraft: null}
                : JSON.parse(raw);
            validate(state);
            this.entries.set(key, {raw, state: clone(state), dirty: false});
            return clone(state);
        }
        save(scope, state) {
            validate(state);
            const key = this.key(scope);
            const entry = this.entries.get(key);
            if (!entry) throw new Error('Load this profile before saving.');
            entry.state = clone(state);
            entry.dirty = true;
            if (this.storage.getItem(key) !== entry.raw) {
                throw new Error('This profile changed in another tab. Download recovery data, then reload to avoid overwriting it.');
            }
            const raw = JSON.stringify(state);
            this.storage.setItem(key, raw);
            entry.raw = raw;
            entry.dirty = false;
        }
        hasUnsaved() { return [...this.entries.values()].some(entry => entry.dirty); }
        isUnsaved(scope) { return Boolean(this.entries.get(this.key(scope))?.dirty); }
        peek(scope) {
            const entry = this.entries.get(this.key(scope));
            if (!entry) throw new Error('Load this profile first.');
            return clone(entry.state);
        }
        recovery() {
            return Object.fromEntries([...this.entries].filter(([, value]) => value.dirty)
                .map(([key, value]) => [key, clone(value.state)]));
        }
    }
    window.ProfileStorage = ProfileStorage;
    window.ProfileStorage.validate = validate;
})();
