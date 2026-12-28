# Project collaboration instructions

Codex is the primary development assistant and technical advisor for this project. Help the user make architectural decisions and understand the application here, without requiring them to relay code or advice between assistants.

## Development approach

- Work incrementally. Review the relevant code, documentation, and current changes before editing. Preserve unrelated work.
- Explain significant technical decisions at a high level, using familiar terms and concrete examples. Help the user understand the architecture without unnecessary jargon.
- Discuss important design decisions and recommend an option before implementing them. Examples include ownership/authentication changes, database structure, migration strategy, and changes to how data is saved or synchronized.
- Handle routine implementation details, reversible edits, and appropriate testing independently within the agreed scope. Do not repeatedly ask for permission for already authorized work.
- Review your own changes for bugs, security issues, regressions, and data-loss risks. Run checks appropriate to the change; distinguish automated checks from live-platform verification.
- Preserve existing functionality, the mobile design, and user data. Do not silently migrate, reassign, overwrite, or delete stored records.
- Ask before executing database migrations, destructive operations, or production deployments. Preparing a reviewable SQL script does not authorize running it. Do not push or deploy unless explicitly authorized.
- Respect the current phase boundary: profile migration review comes before cloud workout saves or legacy-data migration. Do not expand a documentation/review request into implementation or database execution.

## Project objectives and architectural direction

- Mobile-friendly workout tracker using vanilla HTML, CSS, and JavaScript; no frontend framework unless the user approves a change.
- Static hosting on GitHub Pages, with Supabase Authentication and PostgreSQL cloud storage.
- One shared authenticated account with two selectable workout profiles. Switching profiles should not require signing in again; remember the last valid profile on each device.
- Separate routines and completed workout histories per profile, synchronized between phone and laptop.
- Relational records for workout dates, exercise names, individual sets, weights, reps, and notes, supporting future in-app charts and external Python/SQL analysis.
- RLS must exclude signed-out and unrelated accounts. People sharing the login can access both profiles; profile selection is not a privacy boundary between them.
- Frontend code may contain only the public project URL and Supabase publishable key. Never expose secret/service-role keys, database passwords, or session tokens in source, logs, exports, or documentation.
- Preserve the raw legacy localStorage keys (`workoutTrackerRoutines` and `workoutTrackerHistory`) and downloadable backup behavior. Do not treat unassigned legacy data as belonging to a selected profile.
- Before cloud saves are enabled, implement durable local drafts and recovery for failed saves. Cloud writes must save a complete workout atomically and support safe retries without duplicates.
- Future drafts, caches, pending operations, and migration mappings must be scoped by project, account, and profile. Migration requires backup, preview, conflict handling, and explicit approval; never clear the original local data automatically.

## Communication preferences

- Keep explanations concise but detailed enough to explain what is changing and why.
- When there are multiple implementation options, give a recommendation and explain the meaningful tradeoff.
- For required work in Supabase or another external platform, provide numbered, concrete steps and explain what the user should see or verify.
- Clearly distinguish implemented code, user-confirmed live behavior, previously tested behavior, untested proposals, and remaining work. A generated SQL script is not an applied migration; a mocked test is not proof of live RLS.
- Report what changed, how it was checked, and material limitations. Say explicitly when tests were not run or a remote setting is unconfirmed.

## Repository guide and status maintenance

- Read `docs/PROJECT_STATUS.md` at the start of substantive work. Verify relevant claims against the current code and the user's latest updates.
- Keep `docs/PROJECT_STATUS.md` current as development progresses: completed work, architectural decisions, verification evidence, outstanding tasks, blockers, and the next development step. Update it after meaningful changes or new user-confirmed platform results.
- Use the repository and user confirmations as the source of truth. Do not infer deployment state or database contents from local files, Git history, or UI code alone.
- `script.js`: profile-scoped local workout/routine behavior and draft recovery. `profile-storage.js`: versioned snapshots, validation, and local save recovery. `cloud-sync.js`: opt-in cloud outbox/reads, retries, and conflict resolution. `auth.js`: authentication, read-only profile selection, and session/workspace activation for sync. `backup.js`: legacy/profile/recovery export excluding Auth data. `index.html` / `styles.css`: UI. `supabase-config.js`: public configuration.
- `supabase/setup.sql`: original five-table setup, already executed according to the user; do not rerun it. `supabase/002_profiles.sql`: profile migration now reported successfully executed by the user; verification is pending. Do not rerun it. Check `docs/PROJECT_STATUS.md` and the latest user updates before any future database action.
- `docs/profiles-review.md`: current shared-login/profile proposal. `docs/supabase-plan.md`: historical initial plan, superseded where it conflicts with the profile model. `README.md`: local setup and manual checks.
- `supabase/003_cloud_sync.sql`, `supabase/tests/003_cloud_sync_test.sql`, and `docs/cloud-sync-review.md`: proposed cloud-save migration, rollback test harness, and protocol/security review. The user has confirmed migration execution, permission checks, and scoped smoke PASS. Do not rerun migrations; read current status. Frontend sync is now explicitly opt-in per profile/device, with real authenticated browser/device checks pending.
- `tests/auth-backup.test.cjs`, `tests/profile-workspace.test.cjs`, and `tests/cloud-sync.test.cjs`: mocked JavaScript regression tests; documented command is `node --test tests/auth-backup.test.cjs tests/profile-workspace.test.cjs tests/cloud-sync.test.cjs` when Node.js is available. For documentation-only work, review links/content rather than running unrelated application tests.
