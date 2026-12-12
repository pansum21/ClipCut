const DEFAULT_CLOUD_API = /^(localhost|127\.0\.0\.1)$/i.test(location.hostname)
  ? ''
  : 'https://clipcut-engine.onrender.com';

const apiUrl = (p) => {
  if (!p || /^https?:\/\//i.test(p)) return p;
  const base = (window.CLIPCUT_API_BASE || localStorage.getItem('clipcut_api_base') || DEFAULT_CLOUD_API).replace(/\/+$/, '');
  return base ? base + p : p;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function apiReq(path, body) {
  const opts = body === undefined
    ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const started = Date.now();
  for (;;) {
    let res;
    try {
      res = await fetch(apiUrl(path), opts);
    } catch (e) {
      if (DEFAULT_CLOUD_API && Date.now() - started < 120000) {
        await sleep(3000);
        continue;
      }
      throw Error('Cannot reach ClipCut engine. Check your connection and retry.');
    }
    if (DEFAULT_CLOUD_API && (res.status === 502 || res.status === 503 || res.status === 504) && Date.now() - started < 120000) {
      await sleep(3000);
      continue;
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) throw Error('Cloud engine is waking up. Please retry in a few seconds.');
    const data = await res.json();
    if (!res.ok) throw Error(data.detail || 'Request failed');
    return data;
  }
}

// Theme selector sync
const themeSel = document.getElementById('bg-theme-select');
const savedTheme = localStorage.getItem('pansum_bg_theme') || 'dusk-day';
document.body.className = 'theme-' + savedTheme;
if (themeSel) {
  themeSel.value = savedTheme;
  themeSel.onchange = () => {
    document.body.className = 'theme-' + themeSel.value;
    localStorage.setItem('pansum_bg_theme', themeSel.value);
  };
}

let mode = 'video';
const tabSingle = document.getElementById('dl-tab-single');
const tabTrim = document.getElementById('dl-tab-trim');
const tabBatch = document.getElementById('dl-tab-batch');
const singleBox = document.getElementById('dl-single-container');
const batchBox = document.getElementById('dl-batch-container');
const trimWrap = document.getElementById('dl-trim-wrap');
const trimDurationEl = document.getElementById('dl-trim-duration');
const urlInput = document.getElementById('dl-url-input');
const fetchBtn = document.getElementById('dl-fetch-btn');
const statusBanner = document.getElementById('dl-status-banner');
const previewCard = document.getElementById('dl-preview-card');
const modeVidBtn = document.getElementById('dl-mode-video');
const modeAudBtn = document.getElementById('dl-mode-audio');
const vidWrap = document.getElementById('dl-video-quality-wrap');
const audWrap = document.getElementById('dl-audio-quality-wrap');
const startBtn = document.getElementById('dl-start-btn');
const progressBox = document.getElementById('dl-progress-box');
const progressBar = document.getElementById('dl-progress-bar');
const progressStatus = document.getElementById('dl-progress-status');
const progressPercent = document.getElementById('dl-progress-percent');
const readyBox = document.getElementById('dl-ready-box');
const directLink = document.getElementById('dl-direct-link');
const sendStudioBtn = document.getElementById('dl-send-studio-btn');
const fileSizeBadge = document.getElementById('dl-file-size');

function setStatus(msg, isErr = false) {
  if (!statusBanner) return;
  if (!msg) { statusBanner.style.display = 'none'; return; }
  statusBanner.style.display = 'block';
  statusBanner.textContent = msg;
  statusBanner.style.background = isErr ? '#fef2f2' : '#f0fdf4';
  statusBanner.style.color = isErr ? '#991b1b' : '#166534';
  statusBanner.style.border = isErr ? '1px solid #fecaca' : '1px solid #bbf7d0';
}

let trimSourceId = '';
function setTrimVisible(v) {
  if (trimWrap) trimWrap.style.display = v ? 'block' : 'none';
  if (v && previewCard) previewCard.style.display = 'block';
  updateTrimDuration();
}
if (tabTrim && tabSingle && tabBatch) {
  tabTrim.onclick = () => {
    tabTrim.classList.add('active');
    tabSingle.classList.remove('active');
    tabBatch.classList.remove('active');
    singleBox.style.display = 'block';
    batchBox.style.display = 'none';
    setTrimVisible(true);
    if (startBtn) startBtn.textContent = '✂️ Trim & Download Video';
  };
  tabSingle.onclick = () => {
    tabSingle.classList.add('active');
    tabTrim.classList.remove('active');
    tabBatch.classList.remove('active');
    singleBox.style.display = 'block';
    batchBox.style.display = 'none';
    setTrimVisible(false);
    if (startBtn) startBtn.textContent = '⬇ Download Media Now';
  };
  tabBatch.onclick = () => {
    tabBatch.classList.add('active');
    tabTrim.classList.remove('active');
    tabSingle.classList.remove('active');
    singleBox.style.display = 'none';
    batchBox.style.display = 'block';
    setTrimVisible(false);
  };
}

if (modeVidBtn && modeAudBtn) {
  modeVidBtn.onclick = () => {
    mode = 'video';
    modeVidBtn.classList.add('active');
    modeAudBtn.classList.remove('active');
    vidWrap.style.display = 'block';
    audWrap.style.display = 'none';
  };
  modeAudBtn.onclick = () => {
    mode = 'audio';
    modeAudBtn.classList.add('active');
    modeVidBtn.classList.remove('active');
    vidWrap.style.display = 'none';
    audWrap.style.display = 'block';
  };
}

if (urlInput) {
  let lastFetched = '';
  let dlAutoTimer = null;
  const runAutoFetch = async (force = false) => {
    const url = urlInput.value.trim();
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) return;
    if (!force && url === lastFetched) return;
    lastFetched = url;
    setStatus('⏳ Auto-fetching video metadata...');
    try {
      const info = await apiReq('/downloader/info', { url });
      setStatus('');
      previewCard.style.display = 'block';
      readyBox.style.display = 'none';
      progressBox.style.display = 'none';
      document.getElementById('dl-thumb').src = info.thumbnail || '/assets/clipcut_logo.png';
      document.getElementById('dl-duration-badge').textContent = info.is_live ? '🔴 LIVE' : (info.duration_formatted || '–');
      document.getElementById('dl-title').textContent = info.title || 'Untitled';
      document.getElementById('dl-uploader').textContent = info.uploader || 'Creator';
      document.getElementById('dl-views').textContent = info.view_count ? Number(info.view_count).toLocaleString() + ' views' : '';
      const vidQual = document.getElementById('dl-video-quality');
      if (vidQual && info.resolutions?.length) {
        vidQual.innerHTML = '<option value="best" selected>🌟 Best Available (4K / 1080p)</option>' +
          info.resolutions.map((h) => `<option value="${h}">${h}p ${h >= 1080 ? 'Full HD' : h >= 720 ? 'HD' : 'SD'}</option>`).join('');
      }
    } catch (e) {
      lastFetched = '';
      setStatus(e.message, true);
    }
  };
  urlInput.addEventListener('paste', () => { clearTimeout(dlAutoTimer); dlAutoTimer = setTimeout(() => runAutoFetch(false), 120); });
  urlInput.addEventListener('input', () => { clearTimeout(dlAutoTimer); dlAutoTimer = setTimeout(() => runAutoFetch(false), 450); });
  urlInput.addEventListener('change', () => runAutoFetch(false));
  urlInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); runAutoFetch(true); } });
  const qUrl = new URLSearchParams(location.search).get('url');
  if (qUrl) { urlInput.value = qUrl; runAutoFetch(true); }
}

if (startBtn) {
  
function trimToSeconds(h, m, sec) {
  const allEmpty = (String(h||'').trim() === '' && String(m||'').trim() === '' && String(sec||'').trim() === '');
  if (allEmpty) return null;
  const hh = Math.max(0, parseInt(h, 10) || 0);
  const mm = Math.min(59, Math.max(0, parseInt(m, 10) || 0));
  const ss = Math.min(59, Math.max(0, parseInt(sec, 10) || 0));
  return hh * 3600 + mm * 60 + ss;
}
['dl-trim-sh','dl-trim-sm','dl-trim-ss','dl-trim-eh','dl-trim-em','dl-trim-es'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', updateTrimDuration);
});
function getTrimStart() {
  if (!trimWrap || trimWrap.style.display === 'none') return null;
  const v = trimToSeconds(document.getElementById('dl-trim-sh')?.value, document.getElementById('dl-trim-sm')?.value, document.getElementById('dl-trim-ss')?.value);
  return (v === null) ? null : v;
}
function getTrimEnd() {
  if (!trimWrap || trimWrap.style.display === 'none') return null;
  const v = trimToSeconds(document.getElementById('dl-trim-eh')?.value, document.getElementById('dl-trim-em')?.value, document.getElementById('dl-trim-es')?.value);
  return (v === null) ? null : v;
}
function fmtDur(sec) {
  if (sec === null || sec === undefined) return '--';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return (h ? h + 'h ' : '') + (m ? m + 'm ' : '') + s + 's';
}
function fmtClock(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
function updateTrimDuration() {
  if (!trimDurationEl) return;
  if (!trimWrap || trimWrap.style.display === 'none') { trimDurationEl.style.display = 'none'; return; }
  const ts = getTrimStart();
  const te = getTrimEnd();
  trimDurationEl.style.display = 'inline-block';
  if (ts === null || te === null || te <= ts) {
    trimDurationEl.textContent = '⚠ Set End Time greater than Start Time';
    return;
  }
  trimDurationEl.textContent = `✂️ Trimmed duration: ${fmtDur(te - ts)} (${fmtClock(ts)} → ${fmtClock(te)})`;
}
const trimFileEl = document.getElementById('dl-trim-file');
const trimFileBadge = document.getElementById('dl-trim-file-badge');
const trimClearFile = document.getElementById('dl-trim-clear-file');
if (trimFileEl) {
  trimFileEl.onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setStatus('⏳ Uploading local video for trimming...');
    try {
      const fd = new FormData();
      fd.append('file', f);
      const r = await fetch(apiUrl('/upload'), { method: 'POST', body: fd });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.detail || 'Upload failed');
      trimSourceId = data.id || '';
      if (trimFileBadge) {
        trimFileBadge.style.display = 'block';
        trimFileBadge.textContent = `✓ Loaded "${f.name}" (${Math.round(data.duration || 0)}s · ${data.w}×${data.h}) ready to trim!`;
      }
      if (trimClearFile) trimClearFile.style.display = 'inline-block';
      if (previewCard) previewCard.style.display = 'block';
      setStatus('');
    } catch (err) {
      setStatus(err.message, true);
    }
  };
}
if (trimClearFile) {
  trimClearFile.onclick = () => {
    trimSourceId = '';
    if (trimFileEl) trimFileEl.value = '';
    if (trimFileBadge) trimFileBadge.style.display = 'none';
    trimClearFile.style.display = 'none';
  };
}
if (location.pathname.includes('video-trimmer') || new URLSearchParams(location.search).get('tab') === 'trim') {
  tabTrim?.click();
}
startBtn.onclick = async () => {
    const url = urlInput?.value.trim() || '';
    if (!url && !trimSourceId) { setStatus('Paste a video URL above OR upload a local video file to trim.', true); return; }
    const quality = (mode === 'video' ? document.getElementById('dl-video-quality') : document.getElementById('dl-audio-quality'))?.value || 'best';
    const ts = getTrimStart();
    const te = getTrimEnd();
    if (trimWrap && trimWrap.style.display !== 'none') {
      if (ts === null || te === null) { setStatus('Enter both start and end time (Hr:Min:Sec).', true); return; }
      if (te <= ts) { setStatus('End time must be greater than start time.', true); return; }
    }
    startBtn.disabled = true;
    startBtn.textContent = trimSourceId ? '⏳ Trimming Video...' : '⏳ Preparing Download...';
    progressBox.style.display = 'block';
    readyBox.style.display = 'none';
    progressBar.style.width = '8%';
    progressStatus.textContent = trimSourceId ? 'Trimming selected range...' : 'Fetching media stream...';
    progressPercent.textContent = '8%';
    try {
      const payload = { mode, quality, start: getTrimStart(), end: getTrimEnd() };
      if (trimSourceId) payload.source_id = trimSourceId;
      else payload.url = url;
      const { job } = await apiReq('/downloader/start', payload);
      for (;;) {
        const s = await apiReq('/status/' + job);
        const pct = Math.round((s.progress || 0) * 100);
        progressStatus.textContent = s.stage || s.status;
        progressBar.style.width = Math.max(8, pct) + '%';
        progressPercent.textContent = pct + '%';
        if (s.status === 'error') throw Error(s.error || 'Download failed.');
        if (s.status === 'done') {
          readyBox.style.display = 'block';
          fileSizeBadge.textContent = (s.size_mb || 0) + ' MB · ' + String(s.ext || '').toUpperCase();
          directLink.href = apiUrl(s.download_url || ('/download/' + s.file));
          directLink.download = s.file;
          directLink.textContent = '⬇ Download ' + String(s.ext || 'MP4').toUpperCase() + ' (' + s.size_mb + ' MB)';
          if (sendStudioBtn) {
            sendStudioBtn.onclick = () => {
              if (s.ext === 'mp4' && (s.source_id || trimSourceId)) {
                location.href = '/?view=editor&source_id=' + encodeURIComponent(s.source_id || trimSourceId) + '&dur=' + encodeURIComponent(s.duration || '');
              } else {
                location.href = '/?view=editor&url=' + encodeURIComponent(url);
              }
            };
          }
          startBtn.textContent = '✓ Download Ready Below!';
          setStatus('Ready! Click Download below to save straight to your device.');
          break;
        }
        await sleep(1000);
      }
    } catch (e) {
      setStatus(e.message, true);
      startBtn.textContent = '⬇ Download Media Now';
    } finally {
      startBtn.disabled = false;
    }
  };
}

const batchBtn = document.getElementById('dl-batch-start-btn');
if (batchBtn) {
  batchBtn.onclick = async () => {
    const raw = document.getElementById('dl-batch-textarea')?.value || '';
    const urls = raw.split(/\r?\n/).map((u) => u.trim()).filter(Boolean).slice(0, 20);
    if (!urls.length) { setStatus('Paste at least 1 URL per line.', true); return; }
    const bMode = document.getElementById('dl-batch-mode')?.value || 'video';
    const bQual = document.getElementById('dl-batch-quality')?.value || 'best';
    const qWrap = document.getElementById('dl-batch-queue-wrap');
    const qCount = document.getElementById('dl-batch-count');
    const qList = document.getElementById('dl-batch-items-list');
    batchBtn.disabled = true;
    batchBtn.textContent = '⏳ Starting Batch...';
    try {
      const { batch_id } = await apiReq('/downloader/batch-start', { urls, mode: bMode, quality: bQual });
      qWrap.style.display = 'block';
      qCount.textContent = urls.length;
      for (;;) {
        const b = await apiReq('/downloader/batch-status/' + batch_id);
        const items = b.items || [];
        qList.innerHTML = items.map((it) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;gap:10px;flex-wrap:wrap;">
            <span style="font-size:13px;font-weight:700;word-break:break-all;flex:1;">${it.title || it.url}</span>
            ${it.status === 'done'
              ? `<a class="capsule-link dl-btn" href="${apiUrl(it.download_url)}" download="${it.file || ''}">⬇ Save (${it.size_mb || 0} MB)</a>`
              : `<small style="font-weight:700;color:${it.status === 'error' ? '#dc2626' : '#4f46e5'};">${it.error || it.stage || it.status}</small>`}
          </div>`).join('');
        if (b.done || items.every((i) => i.status === 'done' || i.status === 'error')) break;
        await sleep(1500);
      }
    } catch (e) {
      setStatus(e.message, true);
    } finally {
      batchBtn.disabled = false;
      batchBtn.textContent = '⬇ Start Batch Download';
    }
  };
}

// YouTube settings (proxy / cookies)
(async function ytSettings() {
  const proxyEl = document.getElementById('dl-yt-proxy');
  const browserEl = document.getElementById('dl-yt-browser');
  const cookiesEl = document.getElementById('dl-yt-cookies');
  const saveBtn = document.getElementById('dl-yt-save');
  const statusEl = document.getElementById('dl-yt-status');
  if (!saveBtn) return;
  try {
    const r = await fetch(apiUrl('/ytdl/settings'));
    const d = await r.json();
    if (browserEl) browserEl.value = d.cookies_browser || '';
    if (proxyEl) proxyEl.value = d.proxy || '';
  } catch (e) {}
  saveBtn.onclick = async () => {
    try {
      await fetch(apiUrl('/ytdl/settings'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cookies_browser: browserEl?.value || '', proxy: proxyEl?.value?.trim() || '', po_token: '' }) });
      const c = cookiesEl?.value?.trim();
      if (c) await fetch(apiUrl('/ytdl/cookies'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cookies: c }) });
      if (statusEl) { statusEl.textContent = 'Saved.'; statusEl.style.color = '#166534'; }
    } catch (e) {
      if (statusEl) { statusEl.textContent = 'Save failed: ' + (e.message || e); statusEl.style.color = '#991b1b'; }
    }
  };
})();
