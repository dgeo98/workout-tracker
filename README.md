# Workout Tracker

Open the [hosted workout tracker](https://dgeo98.github.io/workout-tracker/) on your laptop or phone. Sign in and select a profile to load its cloud data automatically. Existing local-only records need upload review. Unfinished drafts stay on their original device.

A mobile-friendly workout tracker built with plain HTML, CSS, and JavaScript. It runs entirely in the browser and can be deployed directly as a static website, including on GitHub Pages. No build step or frontend framework is required. Supabase cloud sync is available as an opt-in pilot for each profile/device; unfinished drafts remain local.

## Shared login, profiles, and backups

Empty workspaces load cloud routines/history automatically after profile selection. Existing local-only records still require upload review. This behavior passes 30 automated checks.

Each profile has independent routines/history and local drafts. See [cloud sync behavior and live testing](docs/cloud-sync-frontend.md). Cloud saving is OFF until you explicitly enable it for that profile on that device. Enabling merges/uploads local records after confirmation; no automatic upload was performed by this implementation.

The user has applied the [cloud-save SQL](docs/cloud-sync-review.md), confirmed permissions, and passed the scoped rollback smoke test. Do not rerun any of the existing migrations. Signed-in frontend and phone/laptop pilot checks remain pending.

Review [the profile design and manual setup steps](docs/profiles-review.md) and the new [profiles SQL migration](supabase/002_profiles.sql). The migration is populated with the user-provided shared Auth UUID and names Dilip and Keertana, and the user has confirmed successful execution and the two profile rows. Do not rerun it. The app reads the two server-provisioned profiles after login, remembers a valid last choice on each device, and provides Switch Profile without signing out. The workspace is hidden until a valid profile is selected. Cloud writes run only after that device/profile opts in; legacy storage is never automatically imported.

The Account & backup card downloads a version 3 JSON file containing exact raw legacy keys, profile workspaces (including saved drafts), pending cloud requests, recovery archives, and unsaved in-memory recovery snapshots. Authentication tokens are excluded. Confirm the download before clearing browser data. If storage reads fail but unsaved recovery exists, the export is explicitly labeled recovery-only. No import/restore UI exists yet.

Set the public `url` and `publishableKey` values in `supabase-config.js`. Only an HTTPS project URL and an `sb_publishable_...` key are accepted. Never use a secret/service-role key or database password. These public settings will be visible to anyone who loads the app. Authentication uses a version-pinned Supabase JS SDK loaded from jsDelivr; it requires internet access. Auth/profile failures leave export available.

Use a local HTTP server for testing, not `file://`. Keep email/password login enabled and turn off **Allow new users to sign up** in Supabase Auth general settings. Registration controls and calls have been removed from the app, but the project setting must be disabled manually to close the signup API. Configure the Site URL and allowed redirects to the actual application URLs, including the repository path and local test URL, for example `http://127.0.0.1:8000/`.

Sign in using the existing shared account, choose a profile, reload to restore the session/last profile, and sign out on this browser. Supabase manages password verification and session refresh. Its session and the selected profile ID use separate project/account-scoped keys; the app never stores the password. This phase does not include a password-reset screen.

**Selecting a profile loads only that profile's local workspace.** Profiles start empty and legacy data is not automatically imported. Enabling cloud sync adds the signed-in profile's cloud records and queues its local changes safely. Both people sharing the Auth login can select both profiles. The database smoke test passed using simulated database roles; real authenticated frontend and additional API checks remain part of the live pilot.

Page load no longer writes normalized routines back into localStorage. Explicit existing routine/workout edits and delete controls retain their current local behavior. No migration runs from the app. Enabled profiles send durable pending requests to the approved RPC functions.

Tests: `node --test tests/auth-backup.test.cjs tests/profile-workspace.test.cjs tests/cloud-sync.test.cjs` with Node.js available. Automated tests use a fake Auth client and browser elements to check backup fidelity, token exclusion, storage failure feedback, configuration validation, session-driven controls, auth errors, and sign-out without legacy writes. They do not prove live Supabase delivery, browser rendering, or RLS isolation.

Manual validation before cloud saving:

1. Download backups on every device/origin with real data and check the files. Confirm both legacy keys are unchanged after reload, authentication, and export.
2. After the profiles migration, sign in, select/switch profiles, reload, and sign out. Test incorrect credentials, offline/CDN/profile failures, narrow-screen layout, and a second tab receiving sign-out events. Sign-out is local to this browser, not all devices.
3. Use the shared and an unrelated test Auth account to verify the RLS scenarios in `docs/profiles-review.md` before enabling cloud workouts. No database-isolation claim is based solely on mock tests.
4. After selecting a profile, regression-test routine editing, start/finish/cancel, set entry, notes, history, previous sets, and backup. Cloud sync is implemented as an explicit opt-in pilot; complete the live tests in `docs/cloud-sync-frontend.md`. Legacy import and automatic recovery restore remain deferred.

## Features

- Create, edit, and delete routines.
- Search the built-in exercise library by exercise name; select with the mouse or keyboard and add exercises to routines.
- Start, cancel, and finish workouts.
- Record weights and reps, add or remove sets, and see previous workout values for each exercise and set.
- Add exercise notes and view them in completed workout history.
- Browse all completed workouts or filter history by exercise.
- Save routines and completed workouts in localStorage.

## Files and hosting review

- `index.html`: page structure, mobile viewport configuration, and relative references to `styles.css` and `script.js`.
- `styles.css`: responsive layout, including narrow-screen table sizing and wrapping for long names.
- `script.js`: exercise library, workout behavior, and browser storage.
- `.nojekyll`: tells GitHub Pages to serve this folder without Jekyll processing.
- `.gitignore`: excludes local editor, operating system, temporary, and environment files.

Keep the application files, including `auth.js`, `profile-storage.js`, `cloud-sync.js`, `backup.js`, and `supabase-config.js`, together with their current lowercase filenames. Auth and profile selection use Supabase over HTTPS; the SDK loads from jsDelivr. There are no server-side routes. Navigation switches sections within the page, so no routing rewrites are needed. Relative asset paths work under a repository URL such as `/workout-tracker/`.

## Run locally

For a quick look, open `index.html` in a modern browser. For consistent localStorage behavior and a more realistic hosting test, use a local HTTP server. If Python is installed, run this in PowerShell:

```powershell
cd "C:\Users\DG\Documents\Alienware\Project\Fitness App"
python -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000/>. Stop the server with Ctrl+C. Python is only an optional development tool; it is not needed by the deployed app. An editor's static preview server also works.

## Storage behavior

The existing keys are `workoutTrackerRoutines` and `workoutTrackerHistory`. Their names and data formats are unchanged.

Routines and completed workouts persist in the same browser profile and origin. Exercise notes are saved with completed workouts. Profile workouts and routine-form edits are saved as local drafts. Failed writes remain in memory and require recovery export before leaving. Local success is not a Supabase save.

Local files, localhost, and GitHub Pages have separate storage. Publishing the app does not upload or migrate your existing workout data. Data does not sync between devices or browsers, and clearing site data removes it. Storage must be allowed by the browser. Private browsing may discard data when the session closes. Project sites on the same `https://USERNAME.github.io` origin share localStorage, so copies of this tracker using these keys share data there.

## Manual test checklist

Use sample data on the local HTTP address, separate from your real workouts.

1. Open the browser developer tools. Check that `index.html`, `styles.css`, and `script.js` load successfully and that the console has no application errors.
2. Open Routines, create a routine, search for `bench`, select an exercise, and click Add. Check keyboard search with arrow keys, Enter, and Escape; check no-match searches and duplicate prevention.
3. Save the routine. Edit its name and exercises, save again, and reload to verify persistence.
4. Start the routine. Enter weight and reps, add a set, remove a set, and enter exercise notes. Verify values remain when switching tabs.
5. Finish the workout. Verify its sets and notes appear in History and in the exercise-specific history selector. Reload and check again.
6. Start another workout containing the same exercise. Confirm the Previous column shows the last completed workout's corresponding sets.
7. With sample data, check workout cancellation, routine deletion, and clearing history, including declining their confirmation prompts.
8. Repeat the main flow at widths of 320, 375, and 600 pixels and on a real phone. Check long routine names and notes, search results, set inputs, and buttons for readable wrapping and horizontal overflow. Also check a desktop width.
9. Repeat the checks on the published GitHub Pages URL. Expect separate, initially empty storage there.

## Create a new GitHub repository

Install Git if needed and sign in to GitHub. Create a new empty public repository named `workout-tracker`. Leave GitHub's README, .gitignore, and license initialization options unchecked because this folder already contains files.

Run the following in PowerShell, replacing `YOUR-USERNAME` with your GitHub username:

```powershell
cd "C:\Users\DG\Documents\Alienware\Project\Fitness App"
git init
git branch -M main
git add index.html styles.css script.js README.md .gitignore .nojekyll
git status
git commit -m "Prepare workout tracker for static deployment"
git remote add origin https://github.com/YOUR-USERNAME/workout-tracker.git
git push -u origin main
```

If Git asks for your commit identity, set it for this repository and retry the commit:

```powershell
git config user.name "Your Name"
git config user.email "YOUR-GITHUB-EMAIL"
```

Use Git's browser sign-in prompt or a personal access token if prompted for HTTPS authentication; a GitHub account password is not used for Git pushes. Repository creation and publishing are steps you perform; preparation of these files does not publish them.

## Deploy with GitHub Pages

1. After pushing, open your `workout-tracker` repository on GitHub.
2. Go to **Settings > Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select branch **main** and folder **/(root)**, then click **Save**.
5. Wait for the Pages deployment to finish. Check the Actions tab for errors if needed, then open the URL shown in Settings > Pages, typically `https://YOUR-USERNAME.github.io/workout-tracker/`.

The existing root-level `index.html` is the entry point. No build command, output directory, or custom workflow is needed. GitHub serves the public application files; users' localStorage data remains in their browsers.

For later changes:

```powershell
git add index.html styles.css script.js README.md .gitignore .nojekyll
git commit -m "Update workout tracker"
git push
```

GitHub Pages republishes changes pushed to the configured branch. If the browser displays an old version, wait for deployment to complete and refresh with Ctrl+F5.

Official guidance: [Creating a GitHub Pages site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) and [Configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
