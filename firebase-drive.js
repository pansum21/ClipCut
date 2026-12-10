import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCOYNqpCsP77R7rlOQNd_UUyRNje_73WEc',
  authDomain: 'fifth-incentive-515407-t6.firebaseapp.com',
  projectId: 'fifth-incentive-515407-t6',
  storageBucket: 'fifth-incentive-515407-t6.firebasestorage.app',
  messagingSenderId: '839639681918',
  appId: '1:839639681918:web:4b1c487d190db49e24012f',
};

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'ClipCut Studio';
const TOKEN_STORE_KEY = 'clipcut_gdrive_session_v1';
const AUTOSAVE_KEY = 'clipcut_gdrive_autosave_v1';
const FREE_SERVER_KEY = 'clipcut_gdrive_free_server_v1';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

let currentUser = null;
let driveToken = '';
let driveTokenExpiresAt = 0;
let cachedFolderId = '';
let cachedQuota = null;
let cachedDriveFiles = [];
let driveBusy = false;

const uploadedIds = new Set();
const blobUrlCache = new Map();
let uploadQueue = Promise.resolve();

function makeProvider(forceConsent = false) {
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  provider.setCustomParameters(
    forceConsent ? { prompt: 'consent select_account' } : { prompt: 'select_account' }
  );
  return provider;
}

function loadStoredToken(uid) {
  try {
    const raw = localStorage.getItem(TOKEN_STORE_KEY) || sessionStorage.getItem(TOKEN_STORE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed.uid === uid && parsed.token && Number(parsed.expiresAt) > Date.now() + 60_000) {
      driveToken = parsed.token;
      driveTokenExpiresAt = Number(parsed.expiresAt);
    }
  } catch (_) {}
}

function storeToken(uid, token) {
  driveToken = token || '';
  driveTokenExpiresAt = token ? Date.now() + 50 * 60 * 1000 : 0;
  try {
    if (token && uid) {
      const payload = JSON.stringify({ uid, token, expiresAt: driveTokenExpiresAt });
      localStorage.setItem(TOKEN_STORE_KEY, payload);
      sessionStorage.setItem(TOKEN_STORE_KEY, payload);
    } else {
      localStorage.removeItem(TOKEN_STORE_KEY);
      sessionStorage.removeItem(TOKEN_STORE_KEY);
    }
  } catch (_) {}
}

function hasValidToken() {
  return Boolean(currentUser && driveToken && Date.now() < driveTokenExpiresAt);
}

function isAutoSaveOn() {
  try {
    const v = localStorage.getItem(AUTOSAVE_KEY);
    return v === null ? true : v === '1';
  } catch (_) {
    return true;
  }
}

function isFreeServerOn() {
  try {
    return localStorage.getItem(FREE_SERVER_KEY) === '1';
  } catch (_) {
    return false;
  }
}

function setStatusMsg(text) {
  const el = document.getElementById('status');
  if (el) el.textContent = text;
  const note = document.getElementById('drive-status-note');
  if (note) note.textContent = text;
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 ** 4) return (n / 1024 ** 4).toFixed(2) + ' TB';
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB';
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

function parseClipProps(file) {
  const props = file.appProperties || {};
  const m = String(file.name || '').match(/__([a-z0-9]{6,32})\.mp4$/i);
  return {
    clipcutId: props.clipcutId || (m ? m[1] : ''),
    duration: props.duration ? Number(props.duration) : 0,
    layout: props.layout || '',
    aspect: props.aspect || '',
  };
}

async function driveFetch(url, opts = {}, retryOnAuth = true) {
  if (!hasValidToken()) throw Error('Connect your Google Drive first.');
  const headers = { ...(opts.headers || {}), Authorization: 'Bearer ' + driveToken };
  const res = await fetch(url, { ...opts, headers });
  if (res.status === 401 && retryOnAuth) {
    storeToken(currentUser?.uid, '');
    renderAuthUI();
    throw Error('Google Drive session expired. Click "Reconnect Drive" to continue.');
  }
  if (!res.ok) {
    let msg = 'Google Drive request failed (' + res.status + ')';
    try {
      const err = await res.json();
      msg = err?.error?.message || msg;
    } catch (_) {}
    throw Error(msg);
  }
  return res;
}

async function signIn() {
  let result;
  if (auth.currentUser && auth.currentUser.providerData?.every((p) => p.providerId !== 'google.com')) {
    result = await linkWithPopup(auth.currentUser, makeProvider(false));
  } else {
    result = await signInWithPopup(auth, makeProvider(false));
  }
  const cred = GoogleAuthProvider.credentialFromResult(result);
  currentUser = result.user;
  if (cred?.accessToken) {
    storeToken(currentUser.uid, cred.accessToken);
  } else {
    throw Error('Google Drive permission was not granted. Please allow Google Drive access.');
  }
  cachedFolderId = '';
  closeAuthModal();
  renderAuthUI();
  await refreshDriveGallery(true);
  return currentUser;
}

let proMode = 'signin';
function setProMsg(msg = '', isErr = false) {
  const el = document.getElementById('pro-auth-msg');
  if (!el) return;
  el.hidden = !msg;
  el.className = 'pro-auth-msg' + (isErr ? ' err' : '');
  el.textContent = msg;
}
function syncProModeUI() {
  const isUp = proMode === 'signup';
  const title = document.getElementById('pro-auth-title');
  const sub = document.getElementById('pro-auth-sub');
  const joinLbl = document.getElementById('pro-join-label');
  const swBtn = document.getElementById('pro-mode-switch');
  const subLbl = document.getElementById('pro-submit-label');
  const forgotBtn = document.getElementById('pro-forgot-btn');
  if (title) title.textContent = isUp ? 'Create account.' : 'Welcome back.';
  if (sub) sub.textContent = isUp ? 'Start clipping & save exports straight to your Drive.' : 'Your clips live safely in your own Google Drive.';
  if (joinLbl) joinLbl.textContent = isUp ? 'Already have an account?' : 'New to ClipCut Studio?';
  if (swBtn) swBtn.textContent = isUp ? 'Sign in →' : 'Create account →';
  if (subLbl) subLbl.textContent = isUp ? 'Create account' : 'Sign in';
  if (forgotBtn) forgotBtn.hidden = isUp;
  setProMsg('');
}
function openAuthModal(mode = 'signin') {
  proMode = mode === 'signup' ? 'signup' : 'signin';
  syncProModeUI();
  const ov = document.getElementById('pro-auth-overlay');
  if (ov) {
    ov.hidden = false;
    setTimeout(() => document.getElementById('pro-email')?.focus(), 80);
  }
}
function closeAuthModal() {
  const ov = document.getElementById('pro-auth-overlay');
  if (ov) ov.hidden = true;
  setProMsg('');
}

async function reconnectDrive() {
  if (!auth.currentUser || auth.currentUser.providerData?.every((p) => p.providerId !== 'google.com')) {
    return signIn();
  }
  const result = await reauthenticateWithPopup(auth.currentUser, makeProvider(true));
  const cred = GoogleAuthProvider.credentialFromResult(result);
  currentUser = result.user;
  if (cred?.accessToken) {
    storeToken(currentUser.uid, cred.accessToken);
  } else {
    throw Error('Could not obtain a fresh Drive access token.');
  }
  renderAuthUI();
  await refreshDriveGallery(true);
}

async function signOutUser() {
  storeToken(currentUser?.uid, '');
  cachedFolderId = '';
  cachedQuota = null;
  cachedDriveFiles = [];
  uploadedIds.clear();
  for (const url of blobUrlCache.values()) {
    try { URL.revokeObjectURL(url); } catch (_) {}
  }
  blobUrlCache.clear();
  await signOut(auth);
  renderAuthUI();
  renderDriveGallery();
}

async function fetchStorageQuota() {
  const res = await driveFetch(
    'https://www.googleapis.com/drive/v3/about?fields=storageQuota,user(displayName,emailAddress)'
  );
  const data = await res.json();
  cachedQuota = data.storageQuota || null;
  return cachedQuota;
}

async function ensureFolder() {
  if (cachedFolderId) return cachedFolderId;
  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`
  );
  const data = await res.json();
  if (data.files && data.files.length) {
    cachedFolderId = data.files[0].id;
    return cachedFolderId;
  }
  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: { clipcutRoot: '1' },
    }),
  });
  const folder = await createRes.json();
  cachedFolderId = folder.id;
  return cachedFolderId;
}

async function listDriveClips() {
  if (!hasValidToken()) return [];
  const folderId = await ensureFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const fields = encodeURIComponent(
    'files(id,name,size,createdTime,thumbnailLink,webViewLink,mimeType,appProperties)'
  );
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=createdTime%20desc&pageSize=60`
  );
  const data = await res.json();
  cachedDriveFiles = (data.files || []).filter((f) =>
    String(f.mimeType || '').startsWith('video/') || /\.mp4$/i.test(f.name || '')
  );
  for (const f of cachedDriveFiles) {
    const p = parseClipProps(f);
    if (p.clipcutId) uploadedIds.add(p.clipcutId);
  }
  return cachedDriveFiles;
}

async function uploadClipInternal({ id, title, downloadUrl, duration, layout, aspect }) {
  if (!hasValidToken()) throw Error('Sign in with Google to save clips to your Drive.');
  if (!id || !downloadUrl) throw Error('Missing clip details for Google Drive upload.');

  const folderId = await ensureFolder();
  const safeTitle = String(title || 'ClipCut clip')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'ClipCut clip';
  const fileName = `${safeTitle}__${String(id).slice(0, 12)}.mp4`;

  // Check if this clip already exists in user's Drive folder
  const existingQ = encodeURIComponent(
    `'${folderId}' in parents and trashed=false and appProperties has { key='clipcutId' and value='${String(id)}' }`
  );
  const chkRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${existingQ}&fields=files(id,name)&pageSize=1`
  );
  const chk = await chkRes.json();
  if (chk.files && chk.files.length) {
    uploadedIds.add(String(id));
    return { skipped: true, file: chk.files[0] };
  }

  setStatusMsg(`☁ Fetching clip "${safeTitle}" for your Google Drive...`);
  const mediaRes = await fetch(downloadUrl);
  if (!mediaRes.ok) throw Error('Could not read finished clip from engine for Drive upload.');
  const blob = await mediaRes.blob();

  setStatusMsg(`☁ Uploading "${safeTitle}" (${fmtBytes(blob.size)}) to your Google Drive...`);
  const meta = {
    name: fileName,
    parents: [folderId],
    mimeType: blob.type || 'video/mp4',
    appProperties: {
      clipcutId: String(id),
      duration: duration ? String(duration) : '',
      layout: layout ? String(layout) : '',
      aspect: aspect ? String(aspect) : '',
    },
  };

  const initRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,createdTime,webViewLink',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': meta.mimeType,
        'X-Upload-Content-Length': String(blob.size),
      },
      body: JSON.stringify(meta),
    }
  );
  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) throw Error('Google Drive did not return a resumable upload session.');

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': meta.mimeType },
    body: blob,
  });
  if (!putRes.ok) throw Error('Google Drive upload failed (' + putRes.status + ').');
  const uploadedFile = await putRes.json();
  uploadedIds.add(String(id));

  if (isFreeServerOn() && typeof window._clipcutApiUrl === 'function') {
    try {
      await fetch(window._clipcutApiUrl('/library/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: String(id) }),
      });
      if (typeof window._clipcutRefreshLibrary === 'function') {
        window._clipcutRefreshLibrary().catch(() => {});
      }
    } catch (_) {}
  }

  setStatusMsg(`✓ Saved "${safeTitle}" directly to your Google Drive!`);
  await refreshDriveGallery(true);
  return { skipped: false, file: uploadedFile };
}

function saveClipToDrive(spec) {
  uploadQueue = uploadQueue.then(() => uploadClipInternal(spec));
  return uploadQueue;
}

function maybeAutoUpload(spec) {
  if (!hasValidToken() || !isAutoSaveOn()) return;
  if (!spec?.id || uploadedIds.has(String(spec.id))) return;
  saveClipToDrive(spec).catch((e) => {
    setStatusMsg('⚠ Drive auto-save paused: ' + e.message);
  });
}

async function getPlayableBlobUrl(fileId) {
  if (blobUrlCache.has(fileId)) return blobUrlCache.get(fileId);
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  blobUrlCache.set(fileId, url);
  return url;
}

async function deleteDriveClip(fileId) {
  await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  if (blobUrlCache.has(fileId)) {
    try { URL.revokeObjectURL(blobUrlCache.get(fileId)); } catch (_) {}
    blobUrlCache.delete(fileId);
  }
  await refreshDriveGallery(true);
}

function updateQuotaBadge() {
  const el = document.getElementById('drive-quota-badge');
  if (!el) return;
  if (!currentUser) {
    el.hidden = true;
    return;
  }
  if (!hasValidToken()) {
    el.hidden = false;
    el.textContent = '⚠ Drive token expired — click Reconnect Drive to load your space & gallery';
    return;
  }
  if (!cachedQuota) {
    el.hidden = false;
    el.textContent = '☁ Connected to your Google Drive (' + (currentUser.email || '') + ')';
    return;
  }
  const usage = Number(cachedQuota.usageInDrive || cachedQuota.usage || 0);
  const limit = Number(cachedQuota.limit || 0);
  const totalTxt = limit > 0 ? fmtBytes(limit) : 'Unlimited';
  const freeTxt = limit > 0 ? fmtBytes(Math.max(0, limit - usage)) + ' free' : 'Unlimited';
  el.hidden = false;
  el.textContent = `☁ Your Google Drive: ${fmtBytes(usage)} used of ${totalTxt} (${freeTxt}) · ${cachedDriveFiles.length} saved clip(s)`;
}

function renderDriveGallery() {
  const section = document.getElementById('drive-section');
  const grid = document.getElementById('drive-gallery');
  const emptyPrompt = document.getElementById('drive-connect-prompt');
  const refreshBtn = document.getElementById('drive-refresh-btn');
  const reconnectBtn = document.getElementById('drive-reconnect-btn');
  if (!section || !grid) return;

  updateQuotaBadge();

  if (!currentUser) {
    if (emptyPrompt) emptyPrompt.hidden = false;
    grid.hidden = true;
    grid.replaceChildren();
    if (refreshBtn) refreshBtn.hidden = true;
    if (reconnectBtn) reconnectBtn.hidden = true;
    return;
  }

  if (emptyPrompt) emptyPrompt.hidden = true;
  if (refreshBtn) refreshBtn.hidden = !hasValidToken();
  if (reconnectBtn) reconnectBtn.hidden = hasValidToken();
  grid.hidden = false;
  grid.replaceChildren();

  if (!hasValidToken()) {
    const warn = document.createElement('div');
    warn.className = 'empty-library';
    warn.textContent = 'Google Drive session needs refresh. Click "Reconnect Drive" above to view your saved clips.';
    grid.append(warn);
    return;
  }

  if (!cachedDriveFiles.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-library';
    empty.textContent = 'Your Google Drive ("ClipCut Studio" folder) is connected and ready. New exports auto-save here!';
    grid.append(empty);
    return;
  }

  for (const f of cachedDriveFiles) {
    const card = document.createElement('article');
    card.className = 'clip-card drive-clip-card';

    const props = parseClipProps(f);
    const previewWrap = document.createElement('div');
    previewWrap.className = 'drive-preview-box';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'drive-play-btn';
    playBtn.textContent = '▶ Load & Play from Drive';
    if (f.thumbnailLink) {
      const thumb = document.createElement('img');
      thumb.src = f.thumbnailLink;
      thumb.alt = f.name || 'Drive clip';
      thumb.referrerPolicy = 'no-referrer';
      thumb.className = 'drive-thumb-img';
      previewWrap.append(thumb);
    }
    previewWrap.append(playBtn);

    playBtn.onclick = async () => {
      playBtn.disabled = true;
      playBtn.textContent = 'Loading from your Drive…';
      try {
        const objUrl = await getPlayableBlobUrl(f.id);
        const video = document.createElement('video');
        video.src = objUrl;
        video.controls = true;
        video.autoplay = true;
        video.playsInline = true;
        previewWrap.replaceChildren(video);
      } catch (e) {
        playBtn.disabled = false;
        playBtn.textContent = '▶ Retry Play';
        setStatusMsg(e.message);
      }
    };

    const title = document.createElement('h3');
    title.textContent = String(f.name || 'ClipCut clip').replace(/__[a-z0-9]{6,32}\.mp4$/i, '');

    const meta = document.createElement('p');
    const bits = [
      f.size ? fmtBytes(f.size) : '',
      props.duration ? props.duration.toFixed(1) + 's' : '',
      props.layout || props.aspect || '',
      f.createdTime ? new Date(f.createdTime).toLocaleDateString() : '',
    ].filter(Boolean);
    meta.textContent = bits.join(' · ');

    const badge = document.createElement('small');
    badge.className = 'clip-backup-ok';
    badge.textContent = '☁ Saved in Your Google Drive';

    const links = document.createElement('div');
    links.className = 'card-links';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'capsule-link dl-btn';
    dlBtn.textContent = '⬇ Download';
    dlBtn.onclick = async () => {
      dlBtn.disabled = true;
      const old = dlBtn.textContent;
      dlBtn.textContent = 'Fetching…';
      try {
        const objUrl = await getPlayableBlobUrl(f.id);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = f.name || 'clipcut-drive.mp4';
        document.body.append(a);
        a.click();
        a.remove();
      } catch (e) {
        setStatusMsg(e.message);
      } finally {
        dlBtn.disabled = false;
        dlBtn.textContent = old;
      }
    };
    links.append(dlBtn);

    if (f.webViewLink) {
      const openA = document.createElement('a');
      openA.className = 'capsule-link cover-btn';
      openA.href = f.webViewLink;
      openA.target = '_blank';
      openA.rel = 'noopener';
      openA.textContent = '↗ Drive';
      links.append(openA);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'capsule-link edit-btn';
    delBtn.textContent = '🗑 Delete';
    delBtn.onclick = async () => {
      if (!confirm('Delete this clip from your Google Drive ("ClipCut Studio")?')) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting…';
      try {
        await deleteDriveClip(f.id);
      } catch (e) {
        delBtn.disabled = false;
        delBtn.textContent = '🗑 Delete';
        setStatusMsg(e.message);
      }
    };
    links.append(delBtn);

    card.append(previewWrap, title, meta, badge, links);
    grid.append(card);
  }
}

async function refreshDriveGallery(silent = false) {
  if (!hasValidToken()) {
    renderDriveGallery();
    return;
  }
  if (driveBusy) return;
  driveBusy = true;
  try {
    await Promise.all([fetchStorageQuota(), listDriveClips()]);
    renderDriveGallery();
  } catch (e) {
    if (!silent) setStatusMsg(e.message);
    renderDriveGallery();
  } finally {
    driveBusy = false;
  }
}

function renderAuthUI() {
  const sideCard = document.getElementById('auth-sidebar-card');
  const connected = hasValidToken();

  if (sideCard) {
    sideCard.replaceChildren();
    if (!currentUser) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'side-google-btn';
      btn.innerHTML = '<span class="g-dot">G</span> <span><b>Sign in</b></span>';
      btn.title = 'Sign in with Google or Email · Save clips to your own Google Drive';
      btn.onclick = () => openAuthModal('signin');
      sideCard.append(btn);
    } else {
      const row = document.createElement('div');
      row.className = 'side-auth-logged';
      const top = document.createElement('div');
      top.className = 'side-auth-top';
      if (currentUser.photoURL) {
        const img = document.createElement('img');
        img.src = currentUser.photoURL;
        img.alt = 'Avatar';
        img.referrerPolicy = 'no-referrer';
        top.append(img);
      }
      const info = document.createElement('div');
      const nm = document.createElement('b');
      nm.textContent = (currentUser.displayName || currentUser.email || 'Account').split(' ')[0];
      const st = document.createElement('small');
      st.className = connected ? 'side-drive-ok' : 'side-drive-warn';
      st.textContent = connected ? '☁ Drive On' : '⚠ Link Drive';
      info.append(nm, st);
      top.append(info);

      const acts = document.createElement('div');
      acts.className = 'side-auth-actions';
      if (!connected) {
        const rec = document.createElement('button');
        rec.type = 'button';
        rec.textContent = 'Connect';
        rec.onclick = () => reconnectDrive().catch((e) => setStatusMsg(e.message));
        acts.append(rec);
      }
      const viewDrv = document.createElement('button');
      viewDrv.type = 'button';
      viewDrv.textContent = 'Drive';
      viewDrv.onclick = () => {
        document.querySelector('[data-view="library"]')?.click();
        refreshDriveGallery(true);
      };
      const out = document.createElement('button');
      out.type = 'button';
      out.textContent = 'Out';
      out.title = 'Sign out';
      out.onclick = () => signOutUser().catch((e) => setStatusMsg(e.message));
      acts.append(viewDrv, out);

      row.append(top, acts);
      sideCard.append(row);
    }
  }
}

function wireControls() {
  const autoChk = document.getElementById('drive-autosave-toggle');
  if (autoChk) {
    autoChk.checked = isAutoSaveOn();
    autoChk.onchange = () => {
      try { localStorage.setItem(AUTOSAVE_KEY, autoChk.checked ? '1' : '0'); } catch (_) {}
    };
  }
  const freeChk = document.getElementById('drive-free-server-toggle');
  if (freeChk) {
    freeChk.checked = isFreeServerOn();
    freeChk.onchange = () => {
      try { localStorage.setItem(FREE_SERVER_KEY, freeChk.checked ? '1' : '0'); } catch (_) {}
    };
  }
  const connBtn = document.getElementById('drive-connect-btn');
  if (connBtn) {
    connBtn.onclick = () => openAuthModal('signin');
  }
  const refBtn = document.getElementById('drive-refresh-btn');
  if (refBtn) {
    refBtn.onclick = () => refreshDriveGallery(false);
  }
  const recBtn = document.getElementById('drive-reconnect-btn');
  if (recBtn) {
    recBtn.onclick = () => reconnectDrive().catch((e) => setStatusMsg(e.message));
  }

  // Pro Sign In Animation modal events
  const ov = document.getElementById('pro-auth-overlay');
  const closeBtn = document.getElementById('pro-auth-close');
  const backBtn = document.getElementById('pro-back-studio');
  const modeBtn = document.getElementById('pro-mode-switch');
  const eyeBtn = document.getElementById('pro-eye-btn');
  const forgotBtn = document.getElementById('pro-forgot-btn');
  const googleBtn = document.getElementById('pro-google-btn');
  const submitBtn = document.getElementById('pro-submit-btn');
  const form = document.getElementById('pro-auth-form');

  if (closeBtn) closeBtn.onclick = closeAuthModal;
  if (backBtn) backBtn.onclick = closeAuthModal;
  if (modeBtn) modeBtn.onclick = () => { proMode = proMode === 'signin' ? 'signup' : 'signin'; syncProModeUI(); };
  if (eyeBtn) {
    eyeBtn.onclick = () => {
      const p = document.getElementById('pro-pass');
      if (p) p.type = p.type === 'password' ? 'text' : 'password';
    };
  }
  if (forgotBtn) {
    forgotBtn.onclick = async () => {
      const email = document.getElementById('pro-email')?.value?.trim();
      if (!email) { setProMsg('Enter your email address first to reset password.', true); return; }
      try {
        await sendPasswordResetEmail(auth, email);
        setProMsg('✓ Password reset email sent to ' + email);
      } catch (e) { setProMsg(e.message, true); }
    };
  }
  if (googleBtn) {
    googleBtn.onclick = async () => {
      googleBtn.disabled = true;
      setProMsg('Opening Google Sign-In & Drive permission…');
      try { await signIn(); } catch (e) { setProMsg(e.message, true); } finally { googleBtn.disabled = false; }
    };
  }
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const email = document.getElementById('pro-email')?.value?.trim() || '';
      const pass = document.getElementById('pro-pass')?.value || '';
      if (!email || pass.length < 6) { setProMsg('Enter a valid email and 6+ character password.', true); return; }
      if (submitBtn) submitBtn.disabled = true;
      try {
        if (proMode === 'signup') {
          await createUserWithEmailAndPassword(auth, email, pass);
          setProMsg('✓ Account created! Click "Continue with Google" in My Clips whenever you want to link Drive.');
        } else {
          await signInWithEmailAndPassword(auth, email, pass);
          setProMsg('✓ Signed in!');
        }
        setTimeout(closeAuthModal, 550);
      } catch (err) {
        setProMsg(err.message, true);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    };
  }
  if (ov) {
    const rings = ov.querySelector('.pro-rings');
    ov.addEventListener('pointermove', (ev) => {
      if (!rings) return;
      const dx = (ev.clientX / window.innerWidth - 0.5) * -28;
      const dy = (ev.clientY / window.innerHeight - 0.5) * -28;
      rings.style.setProperty('--tx', dx.toFixed(1) + 'px');
      rings.style.setProperty('--ty', dy.toFixed(1) + 'px');
    });
    if (submitBtn) {
      submitBtn.addEventListener('mouseenter', () => ov.classList.add('is-hovering'));
      submitBtn.addEventListener('mouseleave', () => ov.classList.remove('is-hovering'));
    }
    window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !ov.hidden) closeAuthModal(); });
  }
}

onAuthStateChanged(auth, (user) => {
  currentUser = user || null;
  if (currentUser) {
    loadStoredToken(currentUser.uid);
  } else {
    storeToken('', '');
  }
  renderAuthUI();
  if (hasValidToken()) {
    refreshDriveGallery(true);
  } else {
    renderDriveGallery();
  }
});

wireControls();
renderAuthUI();
renderDriveGallery();

window.ClipCutDrive = {
  openAuthModal,
  closeAuthModal,
  signIn,
  reconnectDrive,
  signOut: signOutUser,
  isConnected: () => hasValidToken(),
  isSignedIn: () => Boolean(currentUser),
  hasClip: (id) => uploadedIds.has(String(id)),
  saveClipToDrive,
  maybeAutoUpload,
  refreshGallery: () => refreshDriveGallery(false),
  getUser: () => currentUser,
};
