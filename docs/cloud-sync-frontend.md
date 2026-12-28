# Cloud sync frontend: implementation and live checks

## Current behavior

Automatic startup update (December 28): empty device/profile workspaces now connect automatically after profile selection; the normal enable step is removed. Existing local-only records still require an upload/cloud-copy decision, and data created while startup loading is in progress is never implicitly uploaded. The new behavior passes 30 automated checks and is published; Pages deployment and live assets were verified.

Cloud sync starts automatically for an empty workspace under the selected authenticated profile. Workspaces containing saved local-only routines/history remain behind an explicit upload review; connecting never silently imports those records. No local data was automatically uploaded by this implementation. The original legacy keys remain untouched. No additional SQL migration is needed: the user already applied 003 and ran the scoped database smoke test successfully.

The enable confirmation shows the selected profile's local routine/workout counts. The app reads the current server snapshot and merges missing local records into it, saving local routines before dependent workouts. Matching records are not uploaded again. Same-ID records with different contents or a deletion marker pause the upload; nothing is silently overwritten. New empty devices can enable sync to download existing cloud records. New empty devices connect automatically; only existing local-only data needs an upload choice.

Draft workouts and routine-form edits stay local. A completed workout receives an explicit local completion date and browser timezone when finished. A retained draft whose local-only routine is no longer available can save its complete snapshot without that optional routine link.

## Storage and request flow

- `cloud-sync.js` stages changes as stable-UUID operations and manages one in-flight worker per profile in this page. It calls only `read_profile_snapshot` and `commit_profile_change`, using the existing signed-in Supabase JS client. [Supabase RPC reference](https://supabase.com/docs/reference/javascript/rpc).
- `profile-storage.js` stores local data, drafts, cloud version/base cache, queue, errors, and recovery archives together in the existing versioned workspace envelope. A local mutation and its pending operation must be durable before any cloud write is attempted.
- The exact request version/payload/UUID is persisted before each first send. Retry after a timeout/lost response uses the same request. Acknowledgment removes only the matching queue head; if local acknowledgment storage fails, the disk still contains the original request for safe retry.
- Metadata-only acknowledgments do not rebuild the editor. Snapshot reads preserve current drafts and are ignored if newer local pending work appeared during the request. Remote refresh waits while a routine form is open so its edit base is not silently changed.
- Auth sessions/client instances are never serialized into workspaces or backups. Account/project changes invalidate in-flight results. Profile-specific callbacks cannot replace a different displayed profile. Previously sent requests may have committed before sign-out; the original durable request remains safe to retry after signing in again.
- Refresh occurs after queue completion, enabled profile activation, returning to the window/visible page, reconnecting, and Refresh / retry sync. There is no realtime subscription, polling loop, or service worker. Full offline app startup is not guaranteed; offline edits are supported while the app is already loaded.

Statuses distinguish local persistence, active sync, pending saves, last refreshed cloud state, errors, and version conflicts. A local save is not a cloud confirmation. Requests time out after 20 seconds; the original request remains pending because the server might still have committed it.

## Conflicts and recovery

An SQL `40001` conflict pauses the queue; retries do not silently update its base version.

- **Reapply pending changes:** explicit confirmation fetches current cloud data and makes NEW requests for the pending changes. This can overwrite newer routine edits, so it is a deliberate user decision. Already deleted records cannot be resurrected and conflicting completed workout IDs cannot be overwritten.
- **Use cloud copy; archive local work:** explicit confirmation retains the old local state and queue in recovery archives, displays the current cloud copy, and stops those pending operations. Routine-form edits are archived; the active workout draft stays local. An uncertain sent operation must first be retried to establish its outcome. A definitive database rejection can instead be archived.
- **Download local backup:** version 3 includes raw legacy data, all workspace envelopes (including queues and archives), and unsaved in-memory recovery. Tokens, SDK clients, and passwords remain excluded. Confirm the download. Automatic import/restore of recovery archives is not implemented yet.

Storage failure pauses syncing and exposes Retry local save. Failed local data is retained in memory. If another tab changed the same key, export recovery before reloading instead of overwriting it. The local comparison is best-effort stale-tab detection, not a multi-tab transaction lock; use one editing tab per profile. Server profile versions detect writes from separate devices.

Clear History queues deletion of the displayed workout IDs in order, rather than calling the server's bulk-clear action. Pending workout creation followed by local deletion is sent as create then delete. This may be partially reflected remotely until the queue drains; conflicts/errors remain visible and recoverable. Routine deletion never queues deletion of its completed workouts. Deletes and retries retain the server's deletion markers.

## Completed verification

30 automated checks and JavaScript syntax checks passed through the available Node runtime. Tests use fake DOM/storage/Auth/API objects, including actual tracker handlers, to cover:

- Existing authentication, profile switching, legacy preservation, drafts, and backup behavior.
- Explicit opt-in/merge, independent profile queues, second-device downloads, and stable operation UUIDs on HTTP origins without `randomUUID`.
- Lost response/reload retry without duplicates; no send before local durability; recovery when an acknowledgment cannot be persisted.
- Same-version two-device conflicts in the API model, explicit reapply/cloud-copy decisions, archived data, and permanent rejection recovery.
- Sign-out during a save, delayed reads versus pending local edits, open routine editors, and offline creation/deletion ordering.
- Matching timestamp/number normalization, conflicting IDs, malformed stored queues, and token exclusion.

Real HTTP checks: the Supabase snapshot endpoint rejected a signed-out request with HTTP 401. The local page, new controller, tracker script, and storage script returned HTTP 200. No signed-in writes were made by the assistant, and no database migration or deployment was executed during this frontend increment.

Still required: real authenticated app saves/reads, real concurrent sessions, phone/laptop sync, and mobile layout checks. Mock API tests are not proof of those results.

With Node.js available, run:

```text
node --test tests/auth-backup.test.cjs tests/profile-workspace.test.cjs tests/cloud-sync.test.cjs
```

## Live pilot: laptop first

The user has confirmed cross-browser synchronization locally and requested GitHub Pages testing to avoid LAN firewall issues. The Pages release is now verified: use `https://dgeo98.github.io/workout-tracker/` on both laptop and phone. Sign in, select the same profile, and explicitly enable sync on each browser/device. The hosted origin has its own local storage: existing drafts and unsynced local requests do not move automatically, so confirm pending local data is synced or backed up before leaving the local app. No Windows network change is needed for the hosted test.

1. Download a backup. With the local server running, open `http://127.0.0.1:8000/` and hard-refresh with Ctrl+F5. Sign in and select Dilip.
2. Click Enable cloud sync / Upload local data & enable cloud sync, review the counts, and confirm only if you want those local records uploaded. If you want to retain them solely as an archive, use the separately confirmed cloud-copy option instead.
3. Create a sample routine named `Cloud test - Dilip`. Wait for Synced. Start and finish a small sample workout and wait for Synced again.
4. Open the same URL in a DIFFERENT browser (for example Edge instead of Chrome), sign in with the same account, select Dilip, and enable sync. Its empty local workspace should download the routine and history. This tests a second browser's independent local storage against the real API.
5. Select Keertana and enable sync there. Dilip's records must be absent. Create a differently named sample and confirm it remains separate when switching back.
6. In a loaded page, simulate a network outage, finish a sample workout, and check that it remains locally visible with a retained pending save/error. Restore network and click Refresh / retry sync. Confirm the other browser sees exactly one copy after refresh. Keep the page open during this outage test.
7. For a real version conflict, open the SAME routine for editing in both browsers before saving either. Save one, then the other. The second should pause with a conflict; deliberately choose one resolution and check the retained archive/backup. Use only sample records for deletion tests; do not clear real history as a test.

## Optional LAN test (hosted test recommended)

The app is now published, so prefer the verified HTTPS link above. The older LAN method below is optional and was blocked by the laptop's existing Public-network firewall rules; no firewall settings were changed.

The currently started server is laptop-loopback-only. To serve temporarily to your phone, open PowerShell in the repository and run a separate server on a different port:

```powershell
python -m http.server 8001 --bind 0.0.0.0
```

Keep that window open. With both devices on the same Wi-Fi, run `ipconfig` in another PowerShell window, find the laptop's active Wi-Fi IPv4 address, and open `http://YOUR-LAPTOP-IP:8001/` on the phone. If Windows asks about firewall access, allow Private networks. Stop this server with Ctrl+C when done.

The new port/address has separate local storage. Sign in, select Dilip, enable sync, and verify the cloud routine/history from the laptop. Drafts will not transfer. Reverse the save direction and refresh the laptop. No GitHub push/deployment is needed for this test.
