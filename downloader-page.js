const DEFAULT_CLOUD_API = /^(localhost|127\.0\.0\.1)$/i.test(location.hostname)
  ? ''
  : 'https://clipcut-engine2.onrender.com';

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
const tabBatch = document.getElementById('dl-tab-batch');
const singleBox = document.getElementById('dl-single-container');
const batchBox = document.getElementById('dl-batch-container');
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

if (tabSingle && tabBatch) {
  tabSingle.onclick = () => {
    tabSingle.classList.add('active');
    tabBatch.classList.remove('active');
    singleBox.style.display = 'block';
    batchBox.style.display = 'none';
  };
  tabBatch.onclick = () => {
    tabBatch.classList.add('active');
    tabSingle.classList.remove('active');
    singleBox.style.display = 'none';
    batchBox.style.display = 'block';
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

if (fetchBtn && urlInput) {
  fetchBtn.onclick = async () => {
    const url = urlInput.value.trim();
    if (!url) { setStatus('Please paste a video or audio URL first.', true); return; }
    fetchBtn.disabled = true;
    fetchBtn.textContent = '⏳ Loading...';
    setStatus('Reading video metadata...');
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
      setStatus(e.message, true);
    } finally {
      fetchBtn.disabled = false;
      fetchBtn.textContent = '🔍 Fetch Video';
    }
  };
}

if (startBtn) {
  startBtn.onclick = async () => {
    const url = urlInput?.value.trim() || '';
    if (!url) { setStatus('Enter a link first.', true); return; }
    const quality = (mode === 'video' ? document.getElementById('dl-video-quality') : document.getElementById('dl-audio-quality'))?.value || 'best';
    startBtn.disabled = true;
    startBtn.textContent = '⏳ Preparing Download...';
    progressBox.style.display = 'block';
    readyBox.style.display = 'none';
    progressBar.style.width = '8%';
    progressStatus.textContent = 'Fetching media stream...';
    progressPercent.textContent = '8%';
    try {
      const { job } = await apiReq('/downloader/start', { url, mode, quality });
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
            sendStudioBtn.onclick = () => { location.href = '/?view=editor&url=' + encodeURIComponent(url); };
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
