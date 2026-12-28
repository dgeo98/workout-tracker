/* Durable per-profile outbox. Auth tokens/client instances never enter storage. */
(function () {
    const copy = value => JSON.parse(JSON.stringify(value));
    const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    function uuid() {
        if (crypto.randomUUID) return crypto.randomUUID();
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    const blank = () => ({enabled: false, version: null, base: {routines: [], history: []},
        queue: [], error: null, conflict: false, archive: []});
    const numberText = value => value === '' || value == null ? '' :
        Number.isFinite(Number(value)) ? String(Number(value)) : String(value);
    const iso = value => Number.isNaN(new Date(value).getTime()) ? value : new Date(value).toISOString();
    function payload(kind, item) {
        if (kind === 'routine') return {id: item.id, name: item.name, notes: item.notes || '',
            exercises: item.exercises.map(e => ({id: e.id, name: e.name}))};
        const date = new Date(item.completedAt);
        const localDate = Number.isNaN(date.getTime()) ? '' :
            `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        return {id: item.id, routineId: item.routineId || null, name: item.name,
            startedAt: iso(item.startedAt), completedAt: iso(item.completedAt),
            workoutDate: item.workoutDate || localDate,
            timeZone: item.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
            notes: item.notes || '', exercises: item.exercises.map(e => ({id: e.id, name: e.name,
                notes: e.notes || '', sets: e.sets.map(s => ({id: s.id, weight: numberText(s.weight),
                    reps: numberText(s.reps), weightUnit: s.weightUnit || 'lb', notes: s.notes || ''}))}))};
    }
    function operation(kind, action, value) {
        return {id: uuid(), kind, action, payload: copy(value), expectedVersion: null};
    }
    function validate(sync) {
        if (!sync || typeof sync.enabled !== 'boolean' || !Array.isArray(sync.queue) ||
            !(sync.version === null || (Number.isSafeInteger(sync.version) && sync.version >= 0)) ||
            !sync.base || !Array.isArray(sync.base.routines) || !Array.isArray(sync.base.history) ||
            !Array.isArray(sync.archive) || typeof sync.conflict !== 'boolean' ||
            !(sync.error === null || typeof sync.error === 'string') ||
            (sync.enabled && !Number.isSafeInteger(sync.version)) || sync.queue.some(op =>
                !op || !uuidPattern.test(op.id) || !['routine', 'workout'].includes(op.kind) ||
                !['save', 'delete'].includes(op.action) || !op.payload || typeof op.payload.id !== 'string' ||
                (op.rejected !== undefined && typeof op.rejected !== 'boolean') ||
                !(op.expectedVersion === null || (Number.isSafeInteger(op.expectedVersion) && op.expectedVersion >= 0)))) {
            throw new Error('Invalid cloud queue. Download a backup before recovery.');
        }
    }
    function stage(previous, next) {
        next.sync = copy(previous?.sync || next.sync || blank());
        if (!next.sync.enabled) return next;
        for (const [kind, field] of [['routine', 'routines'], ['workout', 'history']]) {
            const old = new Map((previous?.[field] || []).map(item => [item.id, item]));
            const current = new Map(next[field].map(item => [item.id, item]));
            for (const item of next[field]) {
                if (!old.has(item.id) || !equal(payload(kind, old.get(item.id)), payload(kind, item))) {
                    const value = payload(kind, item);
                    if (kind === 'workout' && value.routineId &&
                        !next.routines.some(r => r.id === value.routineId) &&
                        !next.sync.base.routines.some(r => r.id === value.routineId) &&
                        !next.sync.queue.some(op => op.kind === 'routine' && op.action === 'save' && op.payload.id === value.routineId)) {
                        // A retained local draft may outlive a local-only or
                        // deleted routine. Its completed snapshot stays intact.
                        value.routineId = null;
                    }
                    next.sync.queue.push(operation(kind, 'save', value));
                }
            }
            for (const item of old.values()) if (!current.has(item.id)) {
                next.sync.queue.push(operation(kind, 'delete', {id: item.id}));
            }
        }
        return next;
    }
    function view(snapshot, queue = []) {
        const result = {routines: copy(snapshot.routines.filter(r => !r.deletedAt)),
            history: copy(snapshot.history.filter(w => !w.deletedAt))};
        for (const op of queue) {
            const field = op.kind === 'routine' ? 'routines' : 'history';
            result[field] = result[field].filter(item => item.id !== op.payload.id);
            if (op.action === 'save') result[field].push(copy(op.payload));
        }
        result.history.forEach(workout => workout.exercises.forEach(exercise => exercise.sets.forEach(set => {
            set.weight = numberText(set.weight);
            set.reps = numberText(set.reps);
        })));
        result.history.sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
        return result;
    }
    function archive(state) {
        const saved = copy(state);
        if (saved.sync) saved.sync.archive = [];
        return {savedAt: new Date().toISOString(), workspace: saved};
    }

    class CloudSync {
        constructor(storage, changed = () => {}) {
            this.storage = storage;
            this.changed = changed;
            this.client = null;
            this.userId = null;
            this.project = null;
            this.epoch = 0;
            this.running = new Map();
            this.messages = new Map();
        }
        setSession(client, userId, project) {
            if (this.userId !== userId || this.project !== project || this.client !== client) this.epoch++;
            this.client = client;
            this.userId = userId;
            this.project = project;
        }
        authorized(scope, epoch = this.epoch) {
            return this.client && this.userId === scope.userId && this.project === scope.project && epoch === this.epoch;
        }
        guard(scope, epoch) {
            if (!this.authorized(scope, epoch)) throw Object.assign(new Error('Session changed; pending saves retained.'), {code: 'SESSION_CHANGED'});
        }
        state(scope) { return this.storage.peek(scope); }
        notify(scope, state, entities = false) { this.changed(scope, copy(state), entities); }
        write(scope, change, entities = false) {
            if (this.storage.isUnsaved(scope)) throw new Error('Local changes are not durable. Retry the local save first.');
            const state = this.state(scope);
            state.sync = state.sync || blank();
            change(state);
            this.storage.save(scope, state);
            this.notify(scope, state, entities);
            return state;
        }
        async rpc(scope, epoch, name, args) {
            this.guard(scope, epoch);
            let timer;
            try {
                const result = await Promise.race([
                    this.client.rpc(name, args),
                    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Cloud request timed out. Retry sync; your pending save is retained.')), 20000); })
                ]);
                this.guard(scope, epoch);
                if (result.error) throw result.error;
                return result.data;
            } finally { clearTimeout(timer); }
        }
        async snapshot(scope, epoch) {
            const data = await this.rpc(scope, epoch, 'read_profile_snapshot', {p_profile_id: scope.profileId});
            if (!data || data.profileId !== scope.profileId || !Number.isSafeInteger(data.syncVersion) || data.syncVersion < 0 ||
                !Array.isArray(data.routines) || !Array.isArray(data.history)) throw new Error('Invalid cloud snapshot or profile access unavailable.');
            window.ProfileStorage.validate({version: 1, ...view(data), draft: null, routineDraft: null});
            return data;
        }
        fail(scope, error) {
            if (error.code === 'SESSION_CHANGED') return;
            const message = error.message || 'Cloud request failed. Retry sync when connected.';
            this.messages.set(this.storage.key(scope), message);
            try { this.write(scope, state => {
                state.sync.error = message;
                state.sync.conflict = state.sync.conflict || error.code === '40001';
            }); } catch (_) { this.notify(scope, this.state(scope)); }
        }
        async connect(scope) {
            if (!this.authorized(scope)) return;
            const state = this.state(scope);
            if (state.sync?.enabled) return this.run(scope, true);
            // Existing local-only records still require explicit upload review.
            if (state.routines.length || state.history.length) return;
            return this.enable(scope, false, true);
        }
        async enable(scope, useCloud = false, automatic = false) {
            const key = this.storage.key(scope);
            if (this.running.has(key)) return;
            const epoch = this.epoch;
            this.running.set(key, true);
            try {
                if (this.storage.isUnsaved(scope)) throw new Error('Save locally or export recovery before enabling cloud sync.');
                const remote = await this.snapshot(scope, epoch);
                this.write(scope, state => {
                    const local = copy(state);
                    // A user can create local data while the startup read is
                    // in flight. Do not turn that read into an implicit upload.
                    if (automatic && (local.routines.length || local.history.length)) {
                        throw Object.assign(new Error('Review local records before upload.'), {code: 'LOCAL_UPLOAD_REQUIRED'});
                    }
                    const sync = state.sync || blank();
                    if (sync.queue.some(op => op.expectedVersion !== null && !op.rejected) && !sync.conflict) {
                        throw new Error('Retry the uncertain save before replacing it with cloud data.');
                    }
                    const active = view(remote);
                    const queue = [];
                    if (!useCloud) {
                        for (const [kind, field] of [['routine', 'routines'], ['workout', 'history']]) {
                            const cloud = new Map(remote[field].map(item => [item.id, item]));
                            for (const item of local[field]) {
                                const value = payload(kind, item);
                                if (kind === 'workout' && value.routineId &&
                                    !local.routines.some(r => r.id === value.routineId) && !active.routines.some(r => r.id === value.routineId)) value.routineId = null;
                                const existing = cloud.get(item.id);
                                if (existing && (existing.deletedAt || !equal(payload(kind, existing), value))) {
                                    throw new Error('A local record conflicts with a cloud record. Export a backup, then choose the cloud copy or resolve it separately.');
                                }
                                if (!existing) queue.push(operation(kind, 'save', value));
                            }
                        }
                    }
                    const savedArchive = [...sync.archive, archive(local)];
                    Object.assign(state, view(remote, queue));
                    if (useCloud) state.routineDraft = null;
                    state.sync = {enabled: true, version: remote.syncVersion, base: active,
                        queue, error: null, conflict: false, archive: savedArchive};
                }, true);
                this.messages.delete(key);
            } catch (error) { if (error.code !== 'LOCAL_UPLOAD_REQUIRED') this.fail(scope, error); }
            finally { this.running.delete(key); this.notify(scope, this.state(scope)); }
            if (this.state(scope).sync?.enabled && !this.state(scope).sync.error &&
                !this.storage.isUnsaved(scope) && !this.messages.has(key)) return this.run(scope);
        }
        async run(scope, retry = false) {
            const key = this.storage.key(scope);
            if (this.running.has(key) || !this.authorized(scope)) return;
            let state = this.state(scope);
            if (!state.sync?.enabled || state.sync.conflict || ((state.sync.error || this.messages.has(key)) && !retry)) return;
            if (this.storage.isUnsaved(scope)) {
                this.messages.set(key, 'Local changes are not durable. Retry the local save before cloud sync.');
                this.notify(scope, state);
                return;
            }
            const epoch = this.epoch;
            this.running.set(key, true);
            this.notify(scope, state);
            try {
                if (retry) this.write(scope, next => { next.sync.error = null; });
                this.messages.delete(key);
                while ((state = this.state(scope)).sync.queue.length) {
                    this.guard(scope, epoch);
                    if (state.sync.conflict || this.storage.isUnsaved(scope)) throw new Error('Save local changes or resolve the conflict before syncing.');
                    let head = state.sync.queue[0];
                    state = this.write(scope, next => {
                        if (next.sync.queue[0].expectedVersion === null) next.sync.queue[0].expectedVersion = next.sync.version;
                        next.sync.queue[0].rejected = false;
                    });
                    head = state.sync.queue[0];
                    let result;
                    try {
                        result = await this.rpc(scope, epoch, 'commit_profile_change', {
                            p_profile_id: scope.profileId, p_operation_id: head.id,
                            p_expected_version: head.expectedVersion, p_kind: head.kind,
                            p_action: head.action, p_payload: head.payload
                        });
                    } catch (error) {
                        // These database rejections occur with no committed
                        // write for this request. Network/auth failures can be
                        // uncertain and must retain the exact request for retry.
                        if (['40001', '23503', '23505', '23514', '23502', '22P02', '22003', '22007', '22008', '22023'].includes(error.code)) {
                            this.write(scope, next => {
                                if (next.sync.queue[0]?.id === head.id) next.sync.queue[0].rejected = true;
                            });
                        }
                        throw error;
                    }
                    if (!result || result.operationId !== head.id || result.profileId !== scope.profileId ||
                        !Number.isSafeInteger(result.syncVersion) || result.syncVersion < head.expectedVersion + 1) {
                        throw new Error('Unrecognized save confirmation. The original request is retained for retry.');
                    }
                    this.write(scope, next => {
                        if (next.sync.queue[0]?.id !== head.id) throw new Error('Pending queue changed; original save retained.');
                        next.sync.queue.shift();
                        next.sync.version = Math.max(next.sync.version, result.syncVersion);
                        next.sync.base = view(next.sync.base, [head]);
                        next.sync.error = null;
                    });
                }
                state = this.state(scope);
                // Do not replace the base under an open routine editor. A save
                // based on this editor will still be version-checked by SQL.
                if (!state.routineDraft) {
                    const versionBeforeRead = state.sync.version;
                    const remote = await this.snapshot(scope, epoch);
                    if (remote.syncVersion < versionBeforeRead) throw new Error('Cloud returned an older profile version; retry refresh.');
                    state = this.state(scope);
                    if (!state.sync.queue.length && !state.routineDraft && state.sync.version === versionBeforeRead) {
                        this.write(scope, next => {
                            Object.assign(next, view(remote));
                            next.sync.base = view(remote);
                            next.sync.version = remote.syncVersion;
                            next.sync.error = null;
                        }, true);
                    }
                }
            } catch (error) { this.fail(scope, error); }
            finally {
                this.running.delete(key);
                this.notify(scope, this.state(scope));
            }
            state = this.state(scope);
            if (this.authorized(scope) && state.sync?.queue.length && !state.sync.error && !state.sync.conflict &&
                !this.storage.isUnsaved(scope) && !this.messages.has(key)) {
                queueMicrotask(() => this.run(scope));
            }
        }
        async keepLocal(scope) {
            const key = this.storage.key(scope);
            if (this.running.has(key) || !this.state(scope).sync?.conflict) return;
            const epoch = this.epoch;
            this.running.set(key, true);
            try {
                const remote = await this.snapshot(scope, epoch);
                this.write(scope, state => {
                    const sync = state.sync;
                    const saved = archive(state);
                    const queue = [];
                    // Reapply only acknowledged-conflicting requests after an
                    // explicit user choice, never an uncertain network retry.
                    const projected = view(remote);
                    for (const op of sync.queue) {
                        const field = op.kind === 'routine' ? 'routines' : 'history';
                        const existing = projected[field].find(item => item.id === op.payload.id);
                        const deleted = remote[field].some(item => item.id === op.payload.id && item.deletedAt);
                        if (op.action === 'delete' && !existing) continue;
                        if (op.action === 'save' && (deleted || (op.kind === 'workout' && existing && !equal(payload('workout', existing), op.payload)))) {
                            throw new Error('A deleted or conflicting completed record cannot be overwritten. Export recovery and choose the cloud copy.');
                        }
                        if (op.kind === 'workout' && op.action === 'save' && existing) continue;
                        const replacement = operation(op.kind, op.action, op.payload);
                        queue.push(replacement);
                        Object.assign(projected, view(projected, [replacement]));
                    }
                    Object.assign(state, view(remote, queue));
                    sync.queue = queue;
                    sync.version = remote.syncVersion;
                    sync.base = view(remote);
                    sync.error = null;
                    sync.conflict = false;
                    sync.archive.push(saved);
                }, true);
                this.messages.delete(key);
            } catch (error) { this.fail(scope, error); }
            finally { this.running.delete(key); this.notify(scope, this.state(scope)); }
            if (!this.state(scope).sync.error && !this.storage.isUnsaved(scope) && !this.messages.has(key)) return this.run(scope);
        }
        status(scope) {
            return {running: this.running.has(this.storage.key(scope)), message: this.messages.get(this.storage.key(scope)) || null};
        }
    }
    Object.assign(CloudSync, {stage, blank, validate, payload});
    window.CloudSync = CloudSync;
})();
