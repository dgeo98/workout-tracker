/* Export legacy keys and profile workspaces, never Auth tokens or passwords.
   Keep the exact raw strings, including malformed JSON, for recovery. */
(function () {
    const button = document.querySelector('#export-backup-button');
    const status = document.querySelector('#backup-status');
    button.addEventListener('click', function () {
        let url;
        let link;
        try {
            const unsavedRecovery = window.WorkoutTracker?.recovery() || {};
            let storage;
            let workspaces;
            let storageReadError = null;
            try {
                storage = Object.fromEntries(['workoutTrackerRoutines', 'workoutTrackerHistory']
                    .map(key => [key, localStorage.getItem(key)]));
                workspaces = Object.fromEntries(Array.from({length: localStorage.length}, (_, index) => localStorage.key(index))
                    .filter(key => key && key.startsWith('workout-tracker:workspace:v1:'))
                    .map(key => [key, localStorage.getItem(key)]));
            } catch (error) {
                if (!Object.keys(unsavedRecovery).length) throw error;
                storageReadError = 'Browser storage unavailable; this file contains in-memory recovery only.';
                storage = null;
                workspaces = null;
            }
            const backup = {
                format: 'workout-tracker-local-backup',
                version: 3,
                exportedAt: new Date().toISOString(),
                origin: location.origin,
                storage, workspaces, unsavedRecovery, storageReadError
            };
            url = URL.createObjectURL(new Blob(
                [JSON.stringify(backup, null, 2)], {type: 'application/json'}
            ));
            link = document.createElement('a');
            link.href = url;
            link.download = `workout-tracker-backup-${Date.now()}.json`;
            document.body.appendChild(link);
            link.click();
            status.textContent = (storageReadError ? storageReadError + ' ' : '') +
                'Backup download requested. Confirm the file downloaded and keep it outside browser storage. It contains private workout data.';
        } catch (error) {
            status.textContent = 'Backup failed. Browser storage or downloads may be blocked. Your data has not been changed.';
        } finally {
            if (link) link.remove();
            if (url) setTimeout(() => URL.revokeObjectURL(url), 10000);
        }
    });
})();
