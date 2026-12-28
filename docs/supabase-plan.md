# Supabase integration: first review

The original per-account design below is superseded for profile ownership by `docs/profiles-review.md` and `supabase/002_profiles.sql`. Review those for the shared-login/two-profile model; do not rerun the original setup script.

## Scope and code review

Reviewed the local checkout whose Git remote is `https://github.com/dgeo98/workout-tracker.git`, at commit `ea2f8d6`. No remote fetch or comparison was performed. The working tree was clean before this phase. Reviewed `script.js`, `index.html`, `styles.css`, and `README.md`. There is no frontend framework, build system, or existing Supabase client.

- `script.js` loads `workoutTrackerRoutines` and `workoutTrackerHistory` from localStorage and renders the three existing tabs.
- Routines contain `{id, name, exercises: [{id, name}]}`. Older routines may contain exercise-name strings; normalization generates exercise IDs and writes routines back on page load.
- Starting a workout copies the routine name and exercises into a new object with `id`, `routineId`, and ISO `startedAt`. Exercises have independent IDs, names, notes, and sets. Sets have IDs and string weight/reps values.
- Finishing adds ISO `completedAt`, removes entirely empty sets, prepends history, saves localStorage, then clears the active workout. Partially entered sets are allowed. History and previous-set lookup match exercise names without case sensitivity.
- History displays pounds. There is no stored unit or original timezone. IDs use UUIDs when available, with a timestamp/random text fallback.
- Active workouts and routine edits exist only in memory. Refresh loses them. Storage reads do not validate the full data shape; writes and storage-access errors are not handled. An import must read the raw keys rather than trusting normalized application state.

Only the SQL and this document are added in phase 1. No application behavior, browser data, remote repository, deployment, or Supabase project is changed.

## Recommended schema

| Table | Purpose and queryable fields |
| --- | --- |
| `routines` | Account-owned routine ID, name, notes, revision and timestamps |
| `routine_exercises` | Ordered exercise names belonging to each routine |
| `workouts` | Completed session, optional routine reference, name snapshot, start/completion timestamps, local calendar date, timezone, notes |
| `workout_exercises` | Ordered exercise-name snapshots and exercise notes for a completed workout |
| `workout_sets` | Individual numbered sets, numeric weight, explicit unit, integer reps, optional notes |

Supabase's `auth.users` supplies account identity; a separate profiles table is unnecessary for the current features. Each table has `user_id`. Composite parent/child foreign keys enforce ownership even when a client sends a fabricated parent ID. RLS checks both existing and new row ownership for all four CRUD operations. Signed-out clients have no table privileges. The browser will use the project URL, publishable key, and the signed-in user's Auth session. Never put secret/service-role keys or database passwords in the frontend.

Text IDs preserve the existing UUID and fallback formats. Composite primary keys `(user_id, id)` also let two accounts import the same personal backup independently. Keep stable original IDs for retry deduplication; do not generate new top-level IDs on each import. New records can use UUID strings.

Deleting a routine cascades its exercise list, but only clears the routine reference on completed workouts. Workout names, exercises, sets, and notes remain independent. Deleting a workout deletes its exercise and set rows. Deleting an Auth account deletes that account's records. These operations will retain explicit UI confirmations.

No shared exercise catalog is required initially: the current JavaScript library stays intact. Stored exercise names preserve history; a catalog for aliases, muscle groups, and renamed exercises can be added later. Current name-based history lookup can be retained with case-insensitive queries.

Blank weight or reps becomes SQL NULL, never an invented zero. Zero remains zero; entirely blank sets are omitted. Invalid, negative, fractional-rep, oversized, or malformed legacy values must be reported for review rather than silently rounded, dropped, or coerced. Original backup text is retained. Pounds match the current UI; future kilograms are supported explicitly. Timestamps use `timestamptz`; `workout_date` preserves the local completion day for charts. Legacy ISO timestamps lack the original timezone: preview the proposed migration timezone/date, allow correction, and do not invent historical timezone certainty.

## SQL setup and review

Open `supabase/setup.sql`. It targets PostgreSQL 15+ in a new Supabase project. Execute the complete script once in the Supabase SQL Editor after review. The transaction creates five tables, constraints, indexes, policies, and explicit grants. It creates no accounts or sample records and imports nothing. Existing table-name collisions fail instead of silently reusing an incompatible schema. If it fails, inspect the error and roll back any open transaction before retrying; do not drop existing data to make it run.

The schema is a foundation. Atomic save/import RPC functions, server-maintained revisions/timestamps, and conflict handling belong in the next reviewed migration before cloud writes are enabled. Several independent browser inserts are not a safe complete-workout save. The RPCs should run with caller privileges (`security invoker`), a fixed search path, and authenticated-only execution. They must commit the whole parent/exercise/set tree or roll back everything, and enforce at least one entered set per completed workout. Revision fields in this first script do not enforce concurrency by themselves.

No database connection or PostgreSQL executable is available in this workspace, so this SQL has not been executed against Supabase. Before enabling the application, validate in a test project using two real Auth test accounts: A can CRUD its own complete trees; B sees none of A's records and cannot insert/update/delete them, change ownership, or link to A's parents; signed-out access is denied. Also verify routine deletion preserves history, workout deletion removes children, malformed sets fail, a failed tree save rolls back, and repeating a successful save returns the same record without extra children. SQL Editor normally runs as a privileged role and is not proof that browser RLS works.

## Safe backup now

Before refreshing or changing the deployed app, finish any in-memory workout. Back up on each browser/origin that contains real records (phone, laptop, GitHub Pages, localhost, or local file). Those storage areas may differ. The current app has no export button. If comfortable using the browser console on the tracker page, this optional snippet downloads the exact two raw storage strings without changing either key:

```javascript
(() => {
  const keys = ['workoutTrackerRoutines', 'workoutTrackerHistory'];
  const backup = {
    format: 'workout-tracker-local-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    origin: location.origin,
    storage: Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]))
  };
  const url = URL.createObjectURL(new Blob(
    [JSON.stringify(backup, null, 2)], {type: 'application/json'}
  ));
  const link = document.createElement('a');
  link.href = url;
  link.download = `workout-tracker-backup-${Date.now()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
})();
```

Confirm the file downloaded and contains the expected data before proceeding. Keep a copy outside browser storage. It includes private workout notes; keep it private. It cannot capture the current in-memory workout or unsaved routine edits. A later visible export/import UI will avoid needing the console.

## Next implementation increments, after review

1. Add backup/export and import preview, robust storage error handling, and versioned local drafts before introducing cloud saves. Check storage writes succeed before showing a draft as protected. Save on each workout mutation and restore after refresh; storage denial/quota errors must leave the visible workout intact and offer a downloadable recovery file.
2. Add minimal account controls using Supabase Auth (recommended initial option: email/password, email confirmation, password reset, sign out). Configure allowed site and local redirect URLs in Supabase. Keep the existing tabs and workout flow, using vanilla JavaScript and the Supabase client library. Frontend configuration contains only project URL and publishable key. Ask for those public values at that stage.
3. Add authenticated transactional save/import functions and a storage adapter mapping rows to the current UI objects. Persist a completed snapshot to a local pending queue before any network request. Use the same stable operation and record IDs on retries, including after a server commit with a lost response. Keep drafts/pending snapshots until the matching server commit is confirmed; show pending/error/synced status. Treat cached history as distinct from pending changes. Fetch cloud history newest first so previous-set behavior stays consistent. Loading on sign-in/foreground and after saves provides cross-device access; realtime updates can wait.
4. Preview migration into the explicitly selected account: show counts, malformed rows, existing-ID conflicts and unresolved routine links before upload. Import routines before workouts; a workout whose routine was already deleted gets a NULL link with its original snapshot preserved. Transactionally skip exact matches. Same ID with different contents requires a user decision, never a blind upsert. Deterministic child IDs for legacy string exercises must derive from stable parent ID and position, not the current random normalization. Persist the mapping in the portable backup/manifest. Compare matching names/dates/content for different IDs and flag possible duplicates for review; never auto-merge distinct sessions. Retrying the same backup must add zero duplicates. Keep raw legacy keys and backup files unchanged, verify cloud row counts and reconstructed contents, and test access from a second device before calling migration complete.
5. Namespace new drafts, caches, pending queues, and migration manifests by Supabase project and user ID. Legacy keys remain unclaimed until an explicit import; signing in must never silently upload them. Signing out/account switching clears the displayed account state and stops old requests from affecting the new session, while retaining the prior account's pending data separately. Require that account to sign in again to retry its queue. Warn about pending work before destructive actions; serialize writes per record and use atomic revision checks to surface multi-device conflicts. Delete/clear-history flows must cancel or reconcile queued writes so stale retries cannot resurrect deleted records.

Locally retained drafts and pending saves can still be lost if browser data is cleared before successful sync. The UI must make that state clear. Only confirmed cloud records survive clearing the browser; downloadable backups provide an additional recovery copy.

## Analysis example

This query returns one row per recorded set, suitable for CSV export to Excel or a Python dataframe. `workout_date` supports daily grouping, and weights must be converted before combining units.

```sql
select w.workout_date, w.started_at, w.completed_at, w.name as workout_name,
       e.exercise_name, e.position as exercise_order, e.notes as exercise_notes,
       s.set_number, s.weight, s.weight_unit, s.reps, s.notes as set_notes
from public.workouts w
join public.workout_exercises e
  on (e.user_id, e.workout_id) = (w.user_id, w.id)
join public.workout_sets s
  on (s.user_id, s.workout_exercise_id) = (e.user_id, e.id)
where w.user_id = 'REPLACE_WITH_YOUR_AUTH_USER_UUID'::uuid
order by w.completed_at, w.id, e.position, s.set_number;
```

The explicit account filter matters for privileged SQL Editor queries. Browser queries remain subject to RLS. Use authenticated API access for user-facing analysis; keep any privileged Python/database credentials in your private analysis environment only.

Official references: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [API keys](https://supabase.com/docs/guides/getting-started/api-keys), and [database functions](https://supabase.com/docs/guides/database/functions).
