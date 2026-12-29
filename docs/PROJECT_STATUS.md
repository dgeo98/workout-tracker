# Project status

Last updated: December 28, 2026 (America/New_York).

Automatic-startup release verified: the user authorized publication on December 28. Application commit `c5f32713c36d04b4f12ec04c5a7ac7a4a458d5d5` was pushed to main; Pages run 52384541138 completed successfully. The live HTML, cloud controller, and tracker script returned HTTP 200 and matched the tested local files. All 30 checks and syntax checks passed before publishing. Cloud data now loads automatically for empty workspaces; existing local-only records still require review. Local storage remains for drafts, cached data, and pending saves. No SQL or Windows network changes were made. A fresh/private browser session can validate the no-enable-button startup against saved cloud routines.

Latest user validation and local usability change: the user confirmed hosted sync works on phone and laptop after using Enable cloud sync, and requested that routines appear automatically. Implemented locally: empty workspaces now connect/read cloud data on profile selection, session restoration, and subsequent reloads; existing enabled workspaces reconnect automatically. Existing local-only saved records still require an explicit upload/cloud-copy choice. An extra check prevents records created during startup loading from being uploaded implicitly. The enable button is hidden for normal empty-device startup and appears as Retry cloud connection only if needed. All 30 automated checks and JavaScript syntax checks passed. This behavior is now published with live assets verified; user validation in a fresh browser session remains pending. No SQL changes or data uploads were performed during this local change.

Published milestone: the user authorized pushing the app to GitHub and testing through GitHub Pages instead of changing Windows network settings. Application commit `228c631044708f9717742aca53146ffd17202b20` was pushed to `origin/main`. GitHub Pages run 52227633725 completed successfully (build, deploy, and report-build-status all succeeded). Verified `https://dgeo98.github.io/workout-tracker/` and all seven referenced JavaScript/CSS assets returned HTTP 200 and matched the tested local release. All 25 automated checks and syntax checks passed before pushing; a workspace scan detected no secret keys/access tokens/private keys. No SQL was executed, local data was not uploaded automatically, and no firewall/network settings were changed. This subsequent documentation update records that application release; the hosted phone/laptop sync was subsequently confirmed by the user. See the latest local usability change above for the latest published usability update.

Latest user clarification: there are no saved workouts or other existing workout data to carry over. Start Dilip and Keertana with empty, independent workspaces; a legacy-data import is not needed for this transition. This is not authorization to delete browser keys or existing database rows. Retain backup functionality and protect future drafts and failed saves.

Latest user validation: after the local test server was restarted, the user confirmed the app loads and saves separately by selected profile. Independent local profile saving is now user-confirmed. Specific draft-refresh, recovery-export, and phone/laptop scenarios remain unconfirmed unless separately reported. This result does not verify Supabase workout saving or synchronization.

Latest live sync validation (supersedes the earlier local-only verification limit): the user entered workout data in one browser, enabled/used sync in another browser, and confirmed the new data appeared there. Real signed-in cloud saving/reading and cross-browser synchronization are now user-confirmed for that tested profile/path. Do not infer all CRUD operations, both profiles, phone behavior, offline recovery, or simultaneous-edit conflict handling from this one successful scenario. Those remain targeted pilot checks before deployment.

Current phone-test blocker: the phone reports an unspecified error opening the LAN test page. Read-only host checks confirm Python listens on `0.0.0.0:8001` and the laptop gets HTTP 200 at `127.0.0.1:8001`. The active Wi-Fi IPv4 address was inspected and an exact HTTP phone URL supplied. Exact phone error/entered URL requested; no firewall/network settings changed. Diagnose that result before assuming an app or Supabase fault. LAN addresses can change; inspect the current adapter rather than treating the last address as permanent.

Phone diagnostic update: the user says the page stays loading. Read-only inspection confirms the active Wi-Fi is classified Public, and explicit inbound firewall rules block the running Python executable on Public networks while allowing it on Private networks. This is a concrete likely blocker, not proof that router/phone isolation is absent. A classification change was proposed but not authorized or performed. The user instead chose GitHub Pages testing, so do not continue the network-settings change. The server remains running on port 8001.

Earlier preparation (before the latest execution report): added proposed `supabase/003_cloud_sync.sql`, a rollback-based database test harness in `supabase/tests/003_cloud_sync_test.sql`, and `docs/cloud-sync-review.md`. These are review artifacts only: neither SQL script has been executed, PostgreSQL syntax/runtime validation remains pending, and no frontend cloud calls or queue have been added. Application behavior remains local-only.

Earlier approval/access check (before the latest execution report): the user approved moving ahead with the proposed cloud-save design/migration. No Supabase SQL/migration tools or configured CLI are currently available in this session. Continue via the user's SQL Editor workflow; execution is authorized but has not occurred or been reported successful. Added `supabase/003_cloud_sync_verify.sql` as a read-only post-migration structure/grant check. Do not ask for duplicate approval for the same reviewed migration, do not request secrets in chat, and do not infer application sync from database setup success. Disposable-project behavioral testing is still recommended before enabling cloud writes.

Latest database update (supersedes the pending-execution language above): the user reports SQL Editor returned success with no rows after running `003_cloud_sync.sql`. Treat the migration as user-reported applied; do not rerun it. Its schema/grants/functions and behavioral correctness have not yet been verified. The next step is the read-only `003_cloud_sync_verify.sql` in the same project. The earlier disposable-project recommendation meant a separate optional test environment before migration; do not instruct the user to recreate or reset their current project. App cloud saving remains disabled.

Latest verification evidence: the user supplied the final result table from `003_cloud_sync_verify.sql`. It shows `rls_enabled = true` for public.profiles, routine_exercises, routines, workout_exercises, workout_sets, workouts, and workout_sync_private.receipts. RLS enablement on all seven tables is now evidenced by the screenshot. The screenshot does not show earlier SELECT results, so RPC existence/security mode, column additions, authenticated write revocation, anonymous execution denial, and private-schema grants still need separate confirmation. Enabled RLS alone is not proof of policy correctness or RPC ownership enforcement.

Subsequent user verification: the targeted RPC query returned the expected two rows: commit_profile_change is security definer, read_profile_snapshot is invoker, both allow authenticated execution, and both deny anonymous execution. RPC existence, those security modes, and those execution grants are now user-confirmed. Direct table mutation revocation, private receipt schema access, and behavioral/ownership/rollback/retry/concurrency checks remain pending. App cloud saving is still disabled.

Further user verification: both combined permission checks returned true. Authenticated SELECT is present on the five workout/routine tables and INSERT/UPDATE/DELETE are revoked; authenticated/anonymous USAGE on the private receipt schema is denied. These grants and the earlier function/RLS settings are now user-confirmed. Actual save/rollback/retry/version-conflict/ownership behavior and concurrent-device tests remain pending. App cloud saving is still disabled.

Prepared next behavioral check: `supabase/tests/003_cloud_sync_smoke.sql` is a scoped variant of the disposable-project harness for the existing project. It creates randomly named sample records, touches only those records for edit/delete tests, impersonates database JWT claims to test roles/ownership, and ends in ROLLBACK so sample rows, receipts, and version changes do not persist. It does not call clear-history or modify existing routines/workouts. It has been statically reviewed but not executed. Run the whole script; if it errors, explicitly roll back before another query. Local app/cloud integration remains unchanged and disabled pending results.

Smoke-test feedback: the user saw only the setup JSON claims result and no explicit success/error status. This is not recorded as a behavioral pass. Updated the smoke test to suppress setup result rows and return a final `test_result` row gated by a transaction-local marker set after all assertions and the anonymous-role check. The script still ends in ROLLBACK. Ask the user to clear any open transaction with ROLLBACK, run the complete updated test once, and report the explicit result or first error. Do not rerun migration 003.

Latest confirmed milestone: the user supplied a screenshot showing `PASS - all smoke-test assertions completed` from the updated scoped smoke script, with the final ROLLBACK present. Record the scoped database smoke test as user-run/passed: authenticated table/profile/private-receipt grants, routine save/edit, child-error rollback, operation retry/different-content rejection, stale-version conflict, same-account cross-profile ID protection, workout save/invalid-set rollback, zero/unknown round-trip, sample-only soft deletion/no resurrection, unrelated-subject denial, and anonymous RPC denial. The test's changes are rolled back by the full script. This uses simulated database claims/roles, not real Auth HTTP requests. Concurrent sessions, clear-history behavior, and phone/laptop synchronization are NOT covered by this smoke pass. No frontend cloud-save code is enabled yet.

## Latest implementation: cloud-sync frontend

The user authorized frontend integration. Implemented `cloud-sync.js`, durable per-profile outboxes in workspace snapshots, authenticated RPC wiring, explicit enable/upload confirmation, refresh/retry controls, sync/error/conflict states, recovery archives, and backup format 3. Existing workspaces are NOT auto-enabled or uploaded. Drafts remain local. All 25 mocked/integration checks and JavaScript syntax checks passed through the available Node runtime. The real signed-out snapshot HTTP endpoint returned 401; the local page and new scripts returned 200. The user has now confirmed a signed-in save and cross-browser synchronization for new workout data. Real concurrent-edit conflicts, mobile rendering, and phone/laptop synchronization remain pilot checks. No SQL, automatic upload, push, or deployment was executed in this increment. Read `docs/cloud-sync-frontend.md` for the live checklist.

## Current position

The app is a vanilla JavaScript workout tracker transitioning from browser-only storage to Supabase. The original five-table database setup has been executed and live login works, according to the user. **The user reports successful manual execution of the profile migration, confirms the expected Dilip/Keertana rows, and confirms switching between profiles works in the app.** The approved local storage increment now gives each profile independent routines, history, workout drafts, and routine-form edits. New workspaces start empty; original legacy keys remain untouched. Independent local saving is automated-tested and now confirmed by the user in the browser; detailed draft/recovery scenarios remain pending. Schema/policy inspection, remembered-choice restoration, and RLS enforcement still need verification. Frontend cloud saving/reading is now implemented behind explicit device/profile opt-in. Cross-device synchronization is covered by the mocked API model but not yet verified on real devices. Legacy-data import is not needed for the current transition.

The migration was authorized, then the user ran the prepared script manually because a Supabase connector was unavailable. They reported success with no displayed rows. The script ends with COMMIT rather than SELECT, so an empty result display does not mean its INSERT created no rows. Do not rerun either migration; use read-only verification next. The assistant has not executed the migration or independently inspected the live database.

The remote is `dgeo98/workout-tracker`. The integration work started from baseline commit `ea2f8d6` (`Trigger GitHub Pages deployment`). Refer to the publishing checkpoint and current Git state for the release result; the baseline alone does not establish what is currently deployed. No database migration is part of publishing these static app files.

## Completed work and verification

| Area | Implemented or confirmed | Verification / remaining limit |
| --- | --- | --- |
| Local tracker | Independent routines/history and previous sets per selected profile; completed snapshots saved together with draft clearing | User confirms separate local saves by selected profile; detailed draft/recovery and additional device checks pending |
| Local backup | Version 3 exports legacy values, profile workspaces/drafts, cloud queues/recovery archives, and unsaved recovery; excludes Auth tokens | Backup fidelity, token exclusion, and recovery-only export when storage reads fail passed automated checks; real downloads need user confirmation |
| Data preservation | Tracker never reads legacy keys as defaults or writes/deletes them; new versioned workspace keys are scoped to project/account/profile | Automated tests verify unchanged legacy keys, isolation, and malformed workspace preservation |
| Supabase configuration | Public project URL and publishable key configured in `supabase-config.js` | Previous read-only Auth settings request returned HTTP 200; no secret credentials used |
| Original schema | `routines`, `routine_exercises`, `workouts`, `workout_exercises`, `workout_sets`, constraints, indexes, and owner RLS | User confirmed `supabase/setup.sql` executed and all five tables exist; live RLS enforcement has not been verified |
| Authentication | Email/password login, persisted/refreshed session, local-browser sign-out, error messages | User confirmed live login with a manually created Supabase account; later profile behavior is not live-validated |
| Public registration UI | Registration button and `signUp` call removed | Supabase's **Allow new users to sign up** setting must also be disabled manually; completion is unconfirmed |
| Profile UI | Read-only server profile list, selection, Switch Profile, last-choice preference scoped by project/account/device origin, stale-response protection and retry | User confirms live profile switching works; remembered-choice restoration and device-specific coverage remain unconfirmed |
| Profile migration | `supabase/002_profiles.sql`, populated with the user-provided shared Auth UUID and names Dilip/Keertana | User reports successful execution and confirms the two expected rows from the read-only SELECT; columns, policies, and live RLS not independently verified |
| Collaboration instructions | Root `AGENTS.md` and this status document | Added in the current documentation-only phase |

Nine automated checks and JavaScript syntax checks passed for the local profile-storage increment. Test bodies were executed through the available Node runtime with fake DOM/storage/Auth objects, including actual tracker mutation handlers. Coverage includes profile/account/project isolation, draft/routine-edit restoration, finish/cancel, failed writes and retry, backup contents/token exclusion, recovery-only exports, malformed data preservation, and observed stale-tab conflicts. These checks do not establish browser rendering or live RLS. The standard command for Node.js is `node --test tests/auth-backup.test.cjs tests/profile-workspace.test.cjs`. No SQL or deployment was executed.

## Architecture and decisions

| Component | Current responsibility |
| --- | --- |
| `index.html`, `styles.css` | Responsive interface, account/backup card, profile picker, and existing tracker tabs |
| `script.js` | Profile workspace activation, tracker mutations/drafts, durable queue staging, sync controls/status, and scoped cloud notifications |
| `cloud-sync.js` | Opt-in bootstrap/merge, serialized durable RPC requests, snapshot refresh, conflict/retry handling, and archives |
| `profile-storage.js` | Validated local snapshots with drafts, cloud cache/version, outbox, and archives; failed-write recovery and stale-tab detection |
| `backup.js` | Version 3 export of raw legacy keys, profile snapshots/outboxes/archives, and unsaved recovery; excludes Auth data |
| `auth.js` | Supabase Auth, read-only profile query, and passing session/project/profile context to the tracker/cloud controller |
| `supabase-config.js` | Public project URL and publishable key |
| Supabase JS SDK | Version-pinned browser module from jsDelivr; internet required for Auth/profile loading |
| Supabase PostgreSQL | Original five-table schema confirmed earlier; profile-aware additions now reported applied by the user, pending read-only verification |

Decisions already agreed:

- Keep vanilla HTML/CSS/JavaScript and GitHub Pages-compatible static hosting; no frontend framework or build pipeline introduced.
- Use one shared Auth account with two selectable profiles. RLS protects the shared account from outsiders, not one member of the couple from the other.
- Preserve completed-workout snapshots independently of routine edits/deletion. Queryable rows represent workouts, exercises, and individual sets rather than opaque JSON history blobs.
- Keep missing numeric values distinct from zero. Current UI assumes pounds; schema permits explicit pounds/kilograms. Legacy timestamps do not establish the original local timezone.
- Preserve text IDs, including legacy non-UUID IDs. Original primary keys remain `(user_id, id)`; future imports into different profiles need stable destination-specific ID mappings.
- Keep backup and migration separate. Legacy data stays unassigned until a reviewed import/assignment preview is approved.
- Atomic, retry-safe cloud writes, profile-scoped drafts/queues, and conflict handling must precede enabling cloud saves. Migration 003 now provides server-owned profile versions, receipts, and save/read RPCs; the user confirmed its scoped database smoke PASS. The frontend pilot adds durable queues and explicit opt-in.

New proposal awaiting review: a server-owned profile version, private exact-request receipts, and soft-delete markers; one authenticated owned-profile-only writer plus a single-statement invoker snapshot reader. The proposed writer uses `security definer` with explicit ownership checks and restricted execution so direct browser table mutations can be revoked. This changes the earlier invoker-writer preference; it has not been applied or validated. Initial completed workouts would be immutable, and version conflicts would preserve local edits for explicit resolution rather than auto-merge.

## Current limitations affecting use

- Latest local page-load issue: no server was reachable at `http://127.0.0.1:8000/`. Started a background Python HTTP server bound to laptop loopback and verified HTTP 200 for the page, `profile-storage.js`, `script.js`, `auth.js`, `backup.js`, and `styles.css`. This verifies file serving, not browser execution or live login. This local server is temporary and must be running when testing; it is not a deployment and the loopback binding is not phone-accessible.

- The profile picker and workout workspace require valid server profiles. After the reported migration success, reload the local app (or use Reload profiles) to validate access. If loading still fails, the tabs remain hidden and backup remains available; this does not mean local data was erased.
- Cloud sync is available only after explicit opt-in per profile/device. Real phone/laptop UI/sync tests remain pending; drafts are deliberately device-local. Network is required to initially load the app; offline startup is not implemented.
- Workout drafts and routine-form edits now save on each mutation. If local saving fails, snapshots remain in memory, close/reload requests a warning, and backup can export recovery. Browsers may suppress unload warnings; confirm a recovery download before leaving in that state.
- Malformed/unsupported workspace snapshots block opening without replacing their raw contents. Failed writes show NOT saved and a retry control. Recovery files have no import/restore UI yet. Stale-tab comparisons detect observed changes but do not provide atomic cross-tab locking; use one editing tab per profile.
- Browser storage is origin/device-specific. Clearing it before a verified cloud save or external backup can lose data. Authentication session persistence is not workout synchronization.
- UI hiding is not protection for localStorage against someone sharing the same browser profile.

## Profile migration (execution reported; verification pending)

Reviewed `supabase/002_profiles.sql` against the original `supabase/setup.sql`, `auth.js`, and the profile design document. The user-provided shared Auth UUID and profile names were inserted, and the user subsequently reported successful manual execution. Trailing backslashes in the user's message were treated as separators, not part of the UUID or names. No direct live database verification has been performed by the assistant.

The reviewed script:

1. Creates `profiles` with two numbered slots per account; seeds exactly two rows for shared account `225897e5-d613-4ddf-90ef-fd3e3c59204d`: slot 1 `Dilip`, slot 2 `Keertana`. Browser profile access is SELECT-only.
2. Alters the five existing tables in place, adding nullable `profile_id` columns. No existing workout/routine row is assigned, updated, or deleted.
3. Adds owned-profile foreign keys and matching-profile parent/child relationships. Existing IDs, primary keys, original relationships, and grants remain.
4. Replaces the five original permissive owner policies with policies requiring both the owning login and an owned profile. It does not merely add policies alongside the old ones.
5. Leaves existing cloud rows with NULL profile references intact but inaccessible through normal authenticated API access. Administrators retain access for later reviewed assignment.

Review conclusions and prerequisites:

- The design matches the shared-login/two-profile objective. There is no static-review basis for claiming it has already created separate live histories.
- The script checks shared Auth account existence before seeding. The user confirmed the read-only verification query returned slot 1 Dilip and slot 2 Keertana; this verifies the expected rows, not live RLS enforcement.
- The script assumes the unchanged original schema and original policy names. It is a one-time migration, not a rerunnable setup script. Do not rerun it after reported success.
- Nullable profile columns intentionally preserve old records. Normal authenticated clients must supply a valid profile through RLS; NULL is not an approved default destination.
- Existing primary keys are still account-scoped, so the same ID cannot independently exist in both profiles under that account. Review deterministic import mappings before legacy migration.
- Profile deletion is restricted while records reference it. The migration also retains original parent/child foreign keys and adds profile-aware ones. Validate combined routine/workout deletion behavior and Auth-account deletion ordering in a disposable database before relying on it; cascading relationships have not been executed/tested here.
- RLS isolation, cross-profile link rejection, NULL-profile rejection, profile write denial, and behavior for unrelated accounts require real user-token tests. SQL Editor's privileged role cannot prove them.
- Disabling public signup is an external Auth setting and is not performed by this migration.

## Outstanding work

| Priority | Task | Dependency / acceptance evidence |
| --- | --- | --- |
| Next | Run the opt-in signed-in frontend pilot across two browsers, then phone/laptop | Implementation and 25 automated checks pass; no real signed-in saves/devices tested by assistant |
| Next | Verify profile columns/policies and compare existing workout/routine counts with any recorded baseline | Read-only inspection; no claimed preservation comparison without a baseline |
| Next | Confirm public signup is disabled; validate picker, switching, remembered choice, and sign-out on phone/laptop | Step-by-step manual checks in `docs/profiles-review.md` |
| Before cloud saves | Verify RLS and foreign keys with shared, unrelated, and signed-out callers | Disposable test records; both successful owned operations and denied unauthorized operations |
| Implemented; manual validation pending | Profile-scoped local storage, drafts, and recovery export | Automated checks passed; user browser/download checks pending |
| Implemented; live API/device checks pending | Transactional RPCs, durable queues, stable retry IDs, and conflict decisions | SQL smoke PASS and modeled client checks pass; real signed-in concurrent-device pilot remains pending |
| Live pilot next | Verify the implemented opt-in cloud queries/saves, status, and conflict flows on real browsers/devices | Signed-in cross-browser save/read confirmed by user; basic hosted phone/laptop sync now user-confirmed; offline/conflict and automatic-startup live tests remain |
| Deferred / not needed for current transition | Legacy-data import preview and stable destination mappings | User confirms no existing data needs importing; revisit only if data is later supplied, without automatically deleting old keys |
| Later | In-app analytics and Python/SQL export/analysis | Reliable normalized cloud data and unit/date handling |

## Recommended next development step

The user confirmed basic sync on hosted phone and laptop. Their requested automatic-startup improvement is now published, with 30 automated checks and live asset verification passed. Next verify automatic loading in a fresh/private browser session without pressing Enable. Existing local-only records must retain an explicit upload choice. Follow with offline recovery and concurrent-edit checks using sample records; public-signup disablement remains unconfirmed. No additional SQL migration is needed.

Read-only profile verification in a new SQL Editor query:

```sql
select slot, name
from public.profiles
where user_id = '225897e5-d613-4ddf-90ef-fd3e3c59204d'::uuid
order by slot;
```

Results confirmed by the user: slot 1 Dilip, slot 2 Keertana. No need to repeat this query unless diagnosing a new issue. A privileged SQL Editor result verifies rows, not authenticated-client RLS enforcement.

## Sources and maintenance

Use the current code plus `README.md`, `docs/profiles-review.md`, `supabase/setup.sql`, `supabase/002_profiles.sql`, and `tests/auth-backup.test.cjs`. `docs/local-profile-storage.md` describes the current storage increment. `docs/supabase-plan.md` records the initial design and is superseded on profile ownership. User confirmations establish original-schema execution, live login, and now reported manual profile-migration success. The earlier pending status is superseded by the latest user report.

Update this document after meaningful implementation, verification, or user-confirmed external changes. Record whether each result is implemented, mocked-tested, live-tested, proposed, or blocked, and revise the next step accordingly. Do not record credentials, access tokens, or personal workout contents here.
Local Buff Buddy mobile prototype in buddy-preview.html with four breed choices, two themes and progress stages at start, two and four completed exercises. Sample data only. Browser and phone validation pending.
Local prototype art revised to flat cartoon sprites without idle motion. Edit buddy-phrases.js for per-profile bootcamp/playful lines at the four existing milestones. Browser testing pending.
Local preview opens on the focused warmed-up Dachshund, with a looping breathing WebP and reduced-motion still. Phone validation pending.
Rebuilt local Dachshund breathing WebP using continuous pixel sampling to prevent skipped rows. Verified decoded transparency across 48 frames and opaque central chest. Phone review pending.
All 16 local preview poses now have breathing WebP loops and reduced-motion stills. Warm-up expressions redrawn. Next review on phone and agree how real exercises count before tracker integration.
Local clickable preview updated with sticky compact Buddy header, profile menu, per-profile device breed preference, sample routines/history and workout navigation. HTML served HTTP 200. Browser layout review pending. Demo progress resets on reload or Reset demo.
Dec 29: local buddy-preview.html opens on Routines with searchable builder, larger Buddy, previous sets, exercise notes and optional partial completion. Simulated DOM confirmed one-exercise sample completion and previous reps on reopening after supplying the missing firstElementChild mock. HTTP 200. Real mobile layout pending. Demo records reset on refresh.
Dec 29 preview: grouped exercise lists, muscle dropdown, search and profile-specific custom exercises, elapsed workout timer and history duration. HTTP 200. Simulated DOM checked Chest search, custom routine creation and 65-second elapsed time. Phone review pending. Sample records last for the page session.
Preview revision: corrected corrupted punctuation, removed scroll/start dog shrinking, aligned previous sets with active rows, added empty workout stop and discard confirmation. Simulated DOM verified three rows before/after start, stopping without history and declining discard. Mobile visual validation pending.
Local preview now supports editing selected routines before starting, removable selections and independent workout list scrolling with fixed Buddy, tabs, timer and finish control. HTTP 200 and simulated DOM verified fifth exercise, unchanged sample history and scroll restoration. Physical phone layout pending.
Dec 29 local preview supersedes pinned Buddy layout. Buddy scrolls with page, active timer row sticks and bottom dock holds controls and tabs. Routine editor arrows save template order in demo session. Reorder dialog moves exercise objects for this workout only. HTTP 200 and simulated DOM verified order separation and set/notes retention. Real mobile review pending.
Dec 29 preview correction: literal question marks replaced with encoding-safe arrow/remove labels. Buddy stays visible over independent exercise scrolling before and during workouts. HTTP 200; mobile visual review pending.
Local preview mobile layout pass: workout header condensed, notes expandable, bottom controls reserve actual height. Local HTTP 200. Headless Chrome returned no DOM output, so physical iPhone fit remains unverified. Target 390 x 844 CSS pixels for standard iPhone 12/13 with shorter browser viewport checks.
Dec 29: user authorized separate Pages preview. Added visible sample-data reset notice and link to the real tracker. Preview uses session-only sample workouts and device breed preference. Hosted mobile review pending.
