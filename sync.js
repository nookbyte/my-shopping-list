'use strict';

(() => {
  const project = 'nookbyte-shopping';
  const projectNumber = '279414072566';
  // Firebase web configuration identifies the project. Firestore Rules enforce access.
  const apiKey = 'AIzaSyDc_QkiXHrF6GCbAp30zRucFjUDNAVjbPs';
  const owner = 'WYh8lUurr1eoOjvH5X8UuwRUn1W2';
  const documentUrl = 'https://firestore.googleapis.com/v1/projects/' + project +
    '/databases/(default)/documents/shoppingSync/' + owner + '/records/state';
  const sessionKey = 'shopping-sync-session-v1';
  const baseKey = 'shopping-sync-base-v1';
  const input = id => document.getElementById(id);
  let session, base, busy = false, choice = null, timer, stale = false;
  try {
    session = JSON.parse(localStorage.getItem(sessionKey));
    base = JSON.parse(localStorage.getItem(baseKey));
  } catch {
    session = null;
    base = null;
  }

  function status(message) {
    input('sync-status').textContent = message;
    if (!session) input('login-status').textContent = message;
  }

  function controls() {
    const signedIn = Boolean(session);
    input('login-page').hidden = signedIn;
    input('shopping-app').hidden = !signedIn;
    if (!signedIn) {
      for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    }
    input('sync-logout').hidden = !session;
    input('sync-now').hidden = !session;
    input('sync-keep-device').hidden = !choice;
    input('sync-use-cloud').hidden = !choice?.remote;
    input('sync-signin').disabled = busy;
    input('sync-logout').disabled = busy;
    input('sync-now').disabled = busy;
    input('sync-keep-device').disabled = busy;
    input('sync-use-cloud').disabled = busy;
  }

  async function request(url, options, allowMissing = false) {
    const response = await fetch(url, {
      ...options, cache: 'no-store', signal: AbortSignal.timeout(12000)
    });
    if (allowMissing && response.status === 404) return null;
    const data = await response.json();
    if (!response.ok) {
      const error = new Error('Firebase request failed');
      error.code = data.error?.status || data.error?.message;
      error.http = response.status;
      throw error;
    }
    return data;
  }

  function rememberSession(next) {
    localStorage.setItem(sessionKey, JSON.stringify(next));
    session = next;
  }

  async function token() {
    if (Date.now() < session.expires - 60000) return session.token;
    const data = await request('https://securetoken.googleapis.com/v1/token?key=' + apiKey, {
      method: 'POST',
      body: new URLSearchParams({grant_type: 'refresh_token', refresh_token: session.refresh})
    });
    if (!session || !localStorage.getItem(sessionKey)) throw Error('Signed out.');
    if (data.user_id !== owner || ![project, projectNumber].includes(String(data.project_id))) {
      const error = new Error('Unexpected Firebase account or project.');
      error.code = 'UNEXPECTED_AUTH';
      throw error;
    }
    if (!data.id_token || !data.refresh_token || !(Number(data.expires_in) > 0)) {
      const error = new Error('Incomplete Firebase session.');
      error.code = 'INVALID_REFRESH_TOKEN';
      throw error;
    }
    rememberSession({token: data.id_token, refresh: data.refresh_token, expires: Date.now() + Number(data.expires_in) * 1000});
    return session.token;
  }

  async function digest(raw) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
  }

  function recordBase(revision, hash) {
    const next = {revision, hash};
    localStorage.setItem(baseKey, JSON.stringify(next));
    base = next;
  }

  async function readRemote(headers) {
    const remote = await request(documentUrl, {headers}, true);
    if (!remote) return null;
    const raw = remote.fields?.snapshot?.stringValue;
    if (typeof raw !== 'string' || !remote.updateTime) throw Error('Invalid cloud copy.');
    return {raw: JSON.stringify(Shopping.validate(JSON.parse(raw))), revision: remote.updateTime};
  }

  async function upload(headers, remote, raw) {
    if (new TextEncoder().encode(raw).length > 850000) {
      status('Cloud copy is too large. Your data remains on this device. Download a backup.');
      return;
    }
    const condition = remote
      ? 'currentDocument.updateTime=' + encodeURIComponent(remote.revision)
      : 'currentDocument.exists=false';
    const result = await request(documentUrl + '?' + condition, {
      method: 'PATCH', headers: {...headers, 'Content-Type': 'application/json'},
      body: JSON.stringify({fields: {snapshot: {stringValue: raw}}})
    });
    recordBase(result.updateTime, await digest(raw));
    choice = null;
    status('Synced at ' + new Date().toLocaleTimeString());
  }

  async function sync(action) {
    if (!session || busy) return;
    if (stale) {status('Another window changed this list. Reload before syncing.'); return;}
    if (!navigator.onLine) {status('Offline. Changes are saved on this device.'); return;}
    if (document.querySelector('dialog[open]') || document.activeElement === input('budget')) return;
    busy = true;
    controls();
    try {
      if (!appCanSync()) {status('Download a backup or repair device storage before syncing.'); return;}
      const headers = {Authorization: 'Bearer ' + await token()};
      const remote = await readRemote(headers);
      const raw = appSnapshot();
      const hash = await digest(raw);
      if (stale || !appCanSync()) return;
      if (appSnapshot() !== raw || document.querySelector('dialog[open]') || document.activeElement === input('budget')) return;
      if (action && (!choice || choice.remote?.revision !== remote?.revision || choice.hash !== hash)) action = null;
      if (remote?.raw === raw) {
        recordBase(remote.revision, hash);
        choice = null;
        status('Synced at ' + new Date().toLocaleTimeString());
      } else if (action === 'device' || (remote && base?.revision === remote.revision && !choice)) {
        await upload(headers, remote, raw);
      } else if (remote && (action === 'cloud' || (!choice && base?.hash === hash))) {
        const remoteHash = await digest(remote.raw);
        if (stale || appSnapshot() !== raw || !appCanSync() || document.querySelector('dialog[open]') || document.activeElement === input('budget')) return;
        applyCloudSnapshot(remote.raw);
        recordBase(remote.revision, remoteHash);
        choice = null;
        status('Synced at ' + new Date().toLocaleTimeString());
      } else {
        choice = {remote, hash};
        status(remote
          ? 'This device and the cloud have different lists. Download a backup before choosing which to keep.'
          : 'No cloud copy yet. Choose Use this device on the device with the list you want to sync.');
      }
    } catch (error) {
      if (['INVALID_REFRESH_TOKEN', 'TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND', 'MISSING_REFRESH_TOKEN', 'UNEXPECTED_AUTH', 'PROJECT_NUMBER_MISMATCH'].includes(error.code) || error.http === 401) {
        localStorage.removeItem(sessionKey);
        session = null;
        choice = null;
        status('Sign in again to resume sync.');
      } else if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(error.code)) {
        choice = null;
        status('The cloud changed while syncing. Checking again…');
        queueSync();
      } else if (error.http === 403) {
        status('Sync blocked by Firebase. Check the published Firestore Rules.');
      } else {
        status(error.http
          ? 'Sync unavailable (Firebase error ' + error.http + '). Your list remains on this device.'
          : 'Sync unavailable. Check the connection and try Sync now. Your list remains on this device.');
      }
    } finally {
      busy = false;
      controls();
    }
  }

  function queueSync() {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!choice) void sync(); }, 750);
  }

  input('sync-login').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const password = input('sync-password');
    const credentials = {email: input('sync-email').value.trim(), password: password.value, returnSecureToken: true};
    password.value = '';
    busy = true;
    controls();
    try {
      const data = await request('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + apiKey, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(credentials)
      });
      if (data.localId !== owner) {status('This account is not authorized for shopping sync.'); return;}
      rememberSession({token: data.idToken, refresh: data.refreshToken, expires: Date.now() + Number(data.expiresIn) * 1000});
      status('Signed in. Checking your cloud copy…');
      queueSync();
    } catch {
      status('Could not sign in. Check your internet connection, email and shopping app password.');
    } finally {
      busy = false;
      controls();
    }
  });
  input('sync-logout').onclick = () => {
    localStorage.removeItem(sessionKey);
    session = null;
    choice = null;
    status('Signed out. Sign in to open your shopping list.');
    controls();
  };
  input('sync-now').onclick = () => void sync();
  input('sync-keep-device').onclick = () => {
    if (!choice?.remote || confirm('Replace the cloud copy with this device’s current list?')) void sync('device');
  };
  input('sync-use-cloud').onclick = () => {
    if (confirm('Replace this device’s current list with the cloud copy?')) void sync('cloud');
  };
  window.addEventListener('storage', event => {
    if (event.key === sessionKey && event.newValue === null) {
      session = null;
      choice = null;
      status('Signed out. Sign in to open your shopping list.');
      controls();
      return;
    }
    if (event.key === sessionKey || event.key === 'my-shopping-list-v1' || event.key === baseKey || event.key === null) {
      stale = true;
      if (session) status('Another window changed this list. Reload before syncing.');
    }
  });
  window.addEventListener('online', queueSync);
  window.addEventListener('offline', () => {if (session) status('Offline. Changes are saved on this device.');});
  document.addEventListener('visibilitychange', () => {if (!document.hidden) queueSync();});
  setInterval(() => {if (!document.hidden && !choice) void sync();}, 15000);
  window.addEventListener('shopping-local-save', queueSync);
  controls();
  if (session) queueSync();
  else status('Sign in to open your shopping list.');
})();
