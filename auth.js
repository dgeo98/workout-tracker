// Auth, read-only profile selection, and passing session context to cloud sync.
const form = document.querySelector('#account-form');
const email = document.querySelector('#account-email');
const password = document.querySelector('#account-password');
const signOut = document.querySelector('#sign-out-button');
const status = document.querySelector('#account-status');
const message = document.querySelector('#account-message');
let client;
let busy = false;
const picker = document.querySelector('#profile-picker');
const profileStatus = document.querySelector('#profile-status');
const profileOptions = document.querySelector('#profile-options');
const switchProfile = document.querySelector('#switch-profile-button');
const retryProfiles = document.querySelector('#retry-profiles-button');
const tracker = document.querySelector('#tracker-content');
const navigation = document.querySelector('.tab-navigation');
let accountId = null;
let profiles = [];
let selectedProfile = null;
let requestVersion = 0;
let preferencePrefix = '';

function showProfile(profile) {
    try {
        if (!window.WorkoutTracker) throw new Error('Workout workspace did not load. Reload the page.');
        window.WorkoutTracker.activate(profile ? {
            project: new URL(window.WORKOUT_SUPABASE_CONFIG.url).hostname,
            userId: accountId, profileId: profile.id, profileName: profile.name
        } : null);
    } catch (error) {
        message.textContent = error.message || 'Unable to open this profile. Download a backup before recovery.';
        profile = null;
    }
    selectedProfile = profile;
    picker.hidden = Boolean(profile) || !accountId;
    tracker.hidden = !profile;
    navigation.hidden = !profile;
    switchProfile.hidden = !profile;
    if (profile) {
        status.textContent = `Profile: ${profile.name}.`;
    }
}

function selectProfile(profile) {
    if (!accountId || !profiles.some(item => item.id === profile.id)) return;
    showProfile(profile);
    if (!selectedProfile) return;
    try {
        localStorage.setItem(preferencePrefix + accountId, profile.id);
    } catch (error) {
        message.textContent = 'Profile selected for this session. This browser could not remember it.';
    }
}

async function loadProfiles() {
    if (!accountId || !client) return;
    const userId = accountId;
    const version = ++requestVersion;
    profiles = [];
    showProfile(null);
    profileOptions.replaceChildren();
    profileStatus.textContent = 'Loading profiles...';
    retryProfiles.disabled = true;
    try {
        const {data, error} = await client.from('profiles')
            .select('id, name, slot').eq('user_id', userId).order('slot');
        if (version !== requestVersion || userId !== accountId) return;
        if (error) throw error;
        profiles = data || [];
        profileStatus.textContent = profiles.length
            ? 'Choose your workout profile.'
            : 'No profiles are configured for this account. Review and run the profiles SQL migration first.';
        profiles.forEach(profile => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'primary-button';
            button.textContent = profile.name;
            button.addEventListener('click', () => selectProfile(profile));
            profileOptions.appendChild(button);
        });
        let remembered;
        try { remembered = localStorage.getItem(preferencePrefix + userId); }
        catch (error) { message.textContent = 'Profile preference is unavailable on this browser.'; }
        const previous = profiles.find(profile => profile.id === remembered);
        if (previous) showProfile(previous);
    } catch (error) {
        if (version !== requestVersion || userId !== accountId) return;
        profileStatus.textContent = 'Profiles unavailable. Check your connection and that the profiles migration has been executed, then reload profiles. Backup remains available.';
    } finally {
        if (version === requestVersion) retryProfiles.disabled = false;
    }
}

switchProfile.addEventListener('click', () => {
    showProfile(null);
    status.textContent = 'Choose a profile. Your login is still active.';
    // Keep the persisted last choice until another valid profile is selected.
});
retryProfiles.addEventListener('click', () => loadProfiles());

function renderSession(session) {
    form.hidden = Boolean(session);
    signOut.hidden = !session;
    status.textContent = session
        ? `Signed in as ${session.user.email || 'your account'}.`
        : 'Signed out. Sign in to choose a workout profile. Local backup remains available.';
    password.value = '';
    const nextId = session?.user.id || null;
    window.WorkoutTracker?.setCloudSession?.(client, nextId);
    if (nextId !== accountId) {
        accountId = nextId;
        requestVersion += 1;
        profiles = [];
        profileOptions.replaceChildren();
        showProfile(null);
        // Defer database calls outside the synchronous Auth callback.
        if (accountId) queueMicrotask(() => loadProfiles());
    } else if (selectedProfile) {
        showProfile(selectedProfile);
    }
}

function setBusy(value) {
    busy = value;
    form.querySelectorAll('input, button').forEach(element => { element.disabled = value; });
    signOut.disabled = value;
}

async function authenticate() {
    if (!client || busy || !form.reportValidity()) return;
    setBusy(true);
    message.textContent = 'Signing in...';
    try {
        const credentials = {email: email.value.trim(), password: password.value};
        const result = await client.auth.signInWithPassword(credentials);
        if (result.error) throw result.error;
        renderSession(result.data.session);
        message.textContent = 'Signed in. Select a profile to view its sync status.';
    } catch (error) {
        message.textContent = error.message || 'Unable to connect. Check your connection and try again.';
    } finally {
        password.value = '';
        setBusy(false);
    }
}

form.addEventListener('submit', event => { event.preventDefault(); authenticate(); });
signOut.addEventListener('click', async () => {
    if (!client || busy) return;
    setBusy(true);
    message.textContent = 'Signing out…';
    try {
        const {error} = await client.auth.signOut({scope: 'local'});
        if (error) throw error;
        renderSession(null);
        message.textContent = 'Signed out on this browser. Local workout data has not changed.';
    } catch (error) {
        message.textContent = error.message || 'Sign-out failed. Please retry.';
    } finally {
        setBusy(false);
    }
});

async function initialize() {
    try {
        const config = window.WORKOUT_SUPABASE_CONFIG;
        if (!config?.url || !config?.publishableKey) {
            status.textContent = 'Account connection is awaiting Supabase configuration. Local tracking and backup are available.';
            return;
        }
        const url = new URL(config.url);
        if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
            !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)) {
            throw new Error('Use an HTTPS Supabase project URL and a publishable key beginning sb_publishable_.');
        }
        // Fail clearly rather than silently using an in-memory Auth session.
        const storageKey = `workout-tracker:${url.hostname}:auth`;
        preferencePrefix = `workout-tracker:${url.hostname}:last-profile:`;
        const probe = `${storageKey}:probe`;
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        const {createClient} = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/+esm');
        client = createClient(url.origin, config.publishableKey, {
            auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey}
        });
        client.auth.onAuthStateChange((_event, session) => {
            renderSession(session);
            message.textContent = '';
        });
        // INITIAL_SESSION from the listener restores UI, including confirmation redirects.
    } catch (error) {
        status.textContent = 'Account connection unavailable. Local tracking and backup remain available.';
        message.textContent = error.message || 'Check your network connection and configuration, then reload.';
        form.hidden = true;
        signOut.hidden = true;
    }
}

initialize();
