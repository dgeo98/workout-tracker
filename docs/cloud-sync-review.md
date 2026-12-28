# Cloud saving: SQL and protocol review

Frontend update: the approved protocol is implemented behind explicit per-profile/device opt-in. See `cloud-sync-frontend.md` for current behavior and testing. The user has confirmed the migration, permission checks, and scoped database smoke PASS; earlier proposed/untested wording below is retained as design history.

Current update: the user has since reported successful execution of 003 and confirmed RLS enablement, RPC security/execution grants, revoked browser table mutations, and hidden private receipt schema. The original proposal/untested notes below describe the preparation stage. Behavioral validation is now the next checkpoint; use `supabase/tests/003_cloud_sync_smoke.sql` for a bounded, rollback-only sample test in the existing project. Unlike the original disposable-project harness, it does not clear all profile history. Both harnesses remain unexecuted by the assistant. App cloud saving is still disabled; do not rerun the migration.

Status: proposed, not executed. The application still saves locally. Review `supabase/003_cloud_sync.sql` and `supabase/tests/003_cloud_sync_test.sql` before authorizing any database execution. No frontend code, existing local data, or previously applied migrations are changed in this increment.

## Recommendation

Use one database call for a routine or completed workout, rather than sending its parent, exercises, and sets in separate network requests. The database commits the complete operation or rolls everything back. Keep local drafts and a durable pending-save queue so a network failure cannot discard work.

Use conservative conflict detection for this small shared-account application: every profile has a server-owned version number. If either device changed that profile since the pending operation's base version, stop and fetch the new state. Preserve the local edit and offer a resolution; do not silently overwrite another device's work. This may flag edits to unrelated routines within the same profile. It is simpler to validate than automatic merging and can be refined later.

## Proposed database additions

| Addition | Purpose |
| --- | --- |
| `profiles.sync_version` | Server-owned profile version, advanced once per committed operation |
| `routines.deleted_at`, `workouts.deleted_at` | Hidden deletion markers; history/snapshots remain intact and stale retries cannot recreate deleted IDs |
| Private operation receipts | Remember an operation UUID, exact JSON request, and original successful response; retry returns the receipt without repeating the write |
| `commit_profile_change(...)` | Authenticated owned-profile-only atomic writer for the allowed operations |
| `read_profile_snapshot(profile_id)` | One RLS-respecting statement returns the profile version, routine trees, and workout/exercise/set trees |

No tables are dropped/recreated and no existing workout/routine is assigned, uploaded, or deleted by executing the migration. It adds metadata and callable endpoints; actual workout data changes happen only on subsequent writer calls. Do not rerun `setup.sql` or `002_profiles.sql`. The new script is a one-time migration and intentionally fails on preexisting conflicting objects instead of silently replacing unknown definitions.

### Write security decision

This proposal deliberately changes the earlier preference for `security invoker` writers. The writer is `security definer` so we can revoke direct INSERT/UPDATE/DELETE privileges from browser roles. Otherwise an invoker function needs those same table-write privileges, allowing clients to bypass the receipt/version protocol by writing tables directly.

The writer has a fixed empty search path, fixed fully qualified table references, no dynamic SQL, no caller-supplied user ID, authenticated-only execution, and an explicit `auth.uid()`/profile ownership check before receipts or writes. Every record query/write is scoped to the authenticated owner and selected profile; same-account IDs cannot be reassigned to another profile. The function owner is privileged, so these checks are essential: RLS is not the writer's authorization mechanism internally. Review and test them before executing this migration or enabling cloud saves.

Base tables retain SELECT grants and their existing RLS. The snapshot reader is `security invoker`, so it respects RLS. Private receipts have no browser schema/table grants and RLS is enabled without browser policies. No secret keys or passwords are added. Profiles remain admin-managed; clients cannot create, rename, or delete them. Both people sharing the Auth login can still select both profiles.

This follows Supabase's documented distinction between invoker/definer functions and function grants: [database functions](https://supabase.com/docs/guides/database/functions). Unlike a normal read function, this controlled writer needs privileges that clients intentionally do not receive.

## Writer contract

`commit_profile_change(p_profile_id, p_operation_id, p_expected_version, p_kind, p_action, p_payload)`:

- `p_profile_id`: a profile owned by the signed-in Auth user.
- `p_operation_id`: a new UUID per logical request, persisted locally before sending. Retry the identical sent request with the same UUID, including its original version. A committed UUID cannot be reused for changed content or a different profile.
- `p_expected_version`: the version of the profile on which the operation is based.
- `p_kind`: `routine` or `workout`.
- `p_action`: `save`, `delete`, or `clear` (`clear` is workouts only).
- `p_payload`: an object matching the operation below. User IDs, ownership, revision increments, and timestamps for database maintenance are server-managed.

The writer locks the profile row, checks ownership, checks for an exact successful receipt, then checks the version before changing data. Different operations on the same profile serialize. The receipt, profile version increment, parent, and all children commit together. An exact retry is recognized before the version check, even if other devices have since saved more records. Its response describes that historical commit, not necessarily the latest profile state: the client must not move its current version backward or resurrect old UI state when processing it.

| Operation | Payload and behavior |
| --- | --- |
| Save routine | `{id, name, notes?, exercises: [{id, name}]}`; creates or replaces that routine's ordered exercise list, retaining workout snapshots |
| Save workout | `{id, routineId, name, startedAt, completedAt, workoutDate, timeZone, notes?, exercises: [{id, name, notes?, sets: [{id, weight, reps, weightUnit?, notes?}]}]}`; creates one immutable completed session |
| Delete routine/workout | `{id}`; marks an existing active record deleted; saves cannot resurrect the ID |
| Clear history | `{}`; marks all currently active workouts in this profile deleted, guarded by the profile version |

Current UI has no completed-workout editing, so a different request cannot overwrite an existing workout. Exact retries are handled by receipt. New records/exercises/sets need stable IDs, not regenerated IDs on each retry. Existing account-scoped primary keys remain; cross-profile ID collisions fail without overwriting either profile.

Routine names/exercise names are limited to 200 characters, exercises to 100, total workout sets to 2,000, and request size to 1 MiB. These proposed limits must be matched by frontend validation. Entirely blank sets should be filtered before submission. Partial sets are allowed: blank/missing weight or reps is SQL NULL, recorded zero stays zero. Negative values, fractional reps, non-finite weights, excess precision beyond four decimals, duplicate child IDs, and invalid units fail the whole transaction. Current units default to pounds. `workoutDate` is an explicit ISO local completion date; `timeZone` should be the browser's IANA timezone. Do not infer the local date by slicing a UTC timestamp. Old/imported data with uncertain timezone would need separate review.

If a routine was soft-deleted while its workout draft was in progress, the workout can still save with its snapshot and a NULL routine link. A nonexistent or foreign-profile routine ID is rejected. A failed save creates no receipt and advances no version. A successful save response includes operation/profile IDs, kind/action, record ID/revision where applicable, and the committed `syncVersion`.

Error handling:

- `40001`: profile version conflict. Fetch current state, keep local work, and offer resolution. Do not automatically replace the expected version and resubmit.
- `42501`: session/ownership/permission problem. Pause that profile's queue and sign in/recheck access.
- Validation, foreign-key, or duplicate-ID errors: stop automatic retries and preserve the payload for correction or recovery export.
- Transport failure or lost response: retry the exact immutable request with the same operation ID. A later commit response is processed against its original scope, never whichever profile is currently displayed.

Receipts and deletion markers are retained indefinitely in this first design. Pruning them would need a separate retention/client-recovery policy. Privileged SQL Editor/service-role changes bypass the normal protocol; manual maintenance must coordinate versions/caches. Do not use privileged SQL edits as a regular app write path.

## Planned frontend flow (not implemented here)

1. On profile selection, show its local cache/draft immediately, then fetch its cloud snapshot. Check the response still belongs to the same active project/account/profile. Filter deleted markers from normal lists but retain them for reconciliation.
2. Save an immutable pending request and the changed local state in one durable local write before any network request. If local persistence fails, keep work visible and offer recovery export; do not claim cloud protection.
3. Send one operation at a time per profile. For queued unsent operations, finalize and persist their base version before first transmission, taking already-confirmed local operations into account. Never mutate an already-sent request. New edits while it is in flight need a separate operation.
4. After confirmation, persist the acknowledgment and remove only the matching queue entry. If persisting that acknowledgment fails, leave the original request retryable; the server receipt prevents a duplicate. Keep locally pending payloads separate from replaceable read caches.
5. Show `Saved locally / Pending cloud save`, `Synced`, `Needs attention`, or a conflict state. Clear the active workout only after its completed snapshot and pending request are durable; cloud failure leaves that completed snapshot recoverable. Drafts remain device-local.
6. Fetch after saves, on profile selection, on returning to the app, and on a visible refresh action. Realtime subscriptions are deferred. Phone/laptop tests must demonstrate both profile separation and same-profile synchronization.
7. On switch/sign-out, keep each queue scoped to its original profile/account. Delete and clear-history flows must reconcile queued operations first; a stale pending create must not be silently rebased after clear and uploaded again. Conflicts require an explicit decision.

The user initially had no saved data, but local testing may now have created routines or workouts. Do not assume the current local workspaces are empty. Before enabling sync for them, compare local/cloud state and offer an explicit, reviewable choice to upload or retain local test data; do not silently discard or upload it. Original legacy keys stay untouched. Backup must expand to include pending requests and any future cache format, still excluding tokens.

## Review and validation checkpoint

No PostgreSQL server/client/parser is available in the current workspace, and no Supabase database connector is connected. SQL has been statically reviewed against the existing schema and Supabase function guidance, but **neither new SQL script has been executed or proven syntactically/runtime valid against PostgreSQL**. Existing JavaScript tests are not evidence for these new database functions; they were not rerun for this SQL/documentation-only increment.

Recommended next steps after reviewing this design:

1. Use a disposable/test Supabase project first. Create a test Auth account, apply the original schema and profiles setup there with that test UUID, then apply the reviewed `003_cloud_sync.sql` only after approval. Do not rerun setup in the existing project.
2. In the test harness, replace the shared UUID in its initial claim settings with the test account's UUID. Run the complete `003_cloud_sync_test.sql` only after review. It writes temporary data inside a transaction and ends with ROLLBACK, including all test receipts/version changes. A failure requires rolling back the transaction before retrying.
3. Confirm its assertions for authenticated grants, foreign ownership denial, exact retry, changed-request rejection, stale versions, child-validation rollback, zero/unknown values, soft deletion, clear history, and no resurrection. This simulates database JWT claims; real user-token API checks and concurrent-device checks remain necessary.
4. Add concurrent-session tests: two requests based on the same profile version must produce one commit and one conflict; identical simultaneous requests must return one committed operation; unrelated profiles must remain independent. Test read snapshots during writes for consistent complete trees.
5. After test-project validation and explicit migration approval, apply the migration to the existing project. Verify existing row counts/content and ACL/RLS, then integrate the frontend behind a disabled-by-default cloud-save feature gate until live tests pass.

Do not execute the proposed migration merely because it is in the repository. No cloud workout save is enabled by this preparatory work.
