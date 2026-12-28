# Independent local profile workspaces

Current update: local storage is now the durable foundation for opt-in cloud sync. See `cloud-sync-frontend.md` for current syncing, pending queues, backup version 3, and live tests. The local-only scope statements below describe the earlier increment.

This increment separates routines, completed history, active workout drafts, and unsaved routine edits by selected profile. Each profile starts empty. Original legacy storage keys are never used as defaults, changed, or deleted by the tracker. No Supabase workout reads/writes or database migrations are included.

`profile-storage.js` stores one versioned snapshot per project/account/profile. `auth.js` passes the authenticated profile context to `WorkoutTracker.activate` in `script.js`. Switching loads only that workspace; sign-out clears the displayed workspace while keeping saved snapshots. Auth tokens remain separate.

Each local write contains routines, history, the active workout, and routine-form edits together. Fields save as they change. Finishing writes the history entry and clears the draft in the same localStorage operation. If it fails, the entered workout remains available to finish again. Cancellation deliberately discards that profile's draft after confirmation.

Storage errors show a NOT saved message and Retry local save control. Unsaved snapshots remain in memory, separately per profile, including across switching/sign-out within the same page. A close/reload warning is requested for unsaved changes, but browsers may suppress it. Download recovery before leaving if saving fails. Clearing browser storage still removes locally saved workspaces.

Malformed snapshots block opening the affected profile without overwriting it. Backup preserves the raw stored contents. Observed changes from another tab cause a conflict rather than an overwrite; export recovery before reloading. The synchronous comparison is best-effort detection, not a cross-tab transaction lock: use one editing tab per profile. Cloud synchronization will need a separately reviewed concurrency mechanism.

## Backup

Version 2 includes raw legacy keys, raw profile workspaces (including saved drafts), and unsaved in-memory recovery snapshots. Auth tokens/passwords and preference keys are excluded. It exports all workspaces on this browser origin, so treat it as private data for both profiles. If storage cannot be read but unsaved memory exists, the file is labeled recovery-only. Confirm the download actually completed. No import/restore UI is implemented yet; retain files for later/manual recovery.

## Checks

Automated command when Node.js is available:

```text
node --test tests/auth-backup.test.cjs tests/profile-workspace.test.cjs
```

Tests use fake DOM/storage/Auth objects and actual tracker mutation handlers. They verify separation, restoration, finish/cancel, failed-write recovery, malformed-data preservation, conflict feedback, and unchanged legacy keys. They do not prove browser rendering, phone/laptop behavior, or live RLS.

Manual local-app checklist:

1. Create a Dilip routine. Switch to Keertana: the workspace should start empty. Create a different routine, then switch back and confirm separation.
2. Start a workout, enter weights/reps/notes, add/remove sets, switch away/back, and reload. Verify the draft survives and belongs only to its profile.
3. Finish the workout, then reload. Verify one history entry and no remaining draft. Check the other profile's history and previous-set values stay independent.
4. Edit a routine without saving; switch away/back and reload. Verify the form edits return only in their profile. Test canceling edits, canceling workouts, deleting routines, and clearing history using sample data.
5. Download backup and inspect its workspaces/drafts. If a NOT saved message occurs, keep the page open, export recovery, and retry once storage is available.
6. Check narrow-screen layout and remembered-profile restoration. Phone and laptop still have independent local data; cross-device workout sync is not enabled.

Next: review atomic profile-aware cloud save functions, authenticated reads, safe retry IDs, pending queues, conflicts, and live RLS tests. Review/approval is required before executing any new SQL. Do not rerun the existing migrations for this local increment.
