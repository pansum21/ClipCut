/* ClipCut Studio — Beginner-Friendly 1-Click Auto-Poster & Quick Share */
(() => {
  const $ = (id) => document.getElementById(id);
  const PLAT_LABELS = {
    youtube: '▶ YouTube Shorts',
    instagram: '📸 Instagram Reels',
    facebook: '📘 Facebook Reels',
    threads: '🧵 Threads',
    pinterest: '📌 Pinterest Video',
  };

  let oauthAppsReady = {};
  let latestAccounts = {};
  let activeWhenMode = 'now';

  const SOCIAL_FALLBACK_ORIGIN = 'https://clipcut-engine.onrender.com';
  let useSocialFallback = false;

  function apiUrl(p) {
    if (useSocialFallback && p && p.startsWith('/social')) {
      return SOCIAL_FALLBACK_ORIGIN + p;
    }
    return typeof window.apiUrl === 'function' ? window.apiUrl(p) : p;
  }

  async function req(path, body, method) {
    const opts = { method: method || (body !== undefined ? 'POST' : 'GET'), headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let r = await fetch(apiUrl(path), opts);
    if (r.status === 404 && path && path.startsWith('/social') && !/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)) {
      useSocialFallback = true;
      r = await fetch(SOCIAL_FALLBACK_ORIGIN + path, opts);
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data.detail || data.error || `HTTP ${r.status}`);
      err.status = r.status;
      throw err;
    }
    return data;
  }

  function showMsg(msg, isErr) {
    const box = $('ap-status-msg');
    if (!box) return;
    box.hidden = false;
    box.textContent = msg;
    box.style.background = isErr ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)';
    box.style.color = isErr ? '#dc2626' : '#059669';
    box.style.border = `1px solid ${isErr ? 'rgba(239,68,68,0.35)' : 'rgba(16,185,129,0.35)'}`;
  }

  function fmtCountdown(sec) {
    const s = Math.max(0, Number(sec || 0));
    if (s <= 0) return 'Due now';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `In ${h}h ${m}m`;
    if (m > 0) return `In ${m}m ${rem}s`;
    return `In ${rem}s`;
  }

  function selectedPlatforms() {
    return Array.from(document.querySelectorAll('.ap-plat-chk:checked')).map((el) => el.value);
  }

  function selectedClipIds() {
    return Array.from(document.querySelectorAll('.ap-clip-chk:checked')).map((el) => el.value);
  }

  async function quickShareClip(clipId, title, btn) {
    const oldTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Preparing...';
    const url = apiUrl('/media/' + clipId);
    try {
      if (navigator.share) {
        const resp = await fetch(url);
        const blob = await resp.blob();
        const file = new File([blob], `${clipId}.mp4`, { type: 'video/mp4' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: title || 'ClipCut Short', text: $('ap-caption')?.value || '', files: [file] });
          showMsg(`✓ Opened share sheet for ${title || clipId}!`);
          return;
        }
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = `clipcut-${clipId}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showMsg(`⬇ Downloaded ${title || clipId}.mp4 — upload straight to Reels / Shorts!`);
    } catch (e) {
      if (e && e.name !== 'AbortError') showMsg('Quick Share fallback: ' + e.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = oldTxt;
    }
  }

  async function refreshClips() {
    const box = $('ap-clip-picker');
    if (!box) return;
    try {
      const res = await req('/library');
      const items = Array.isArray(res) ? res : (res.clips || []);
      if (!items.length) {
        box.innerHTML = '<div class="muted" style="padding:14px;text-align:center;">No clips in library yet. Generate or download a clip first!</div>';
        return;
      }
      box.replaceChildren();
      items.slice(0, 30).forEach((c, idx) => {
        const id = c.file || c.id || '';
        if (!id) return;
        const row = document.createElement('div');
        row.className = 'ap-clip-item';
        const left = document.createElement('label');
        left.className = 'ap-clip-left';
        left.style.margin = '0';
        left.style.cursor = 'pointer';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'ap-clip-chk';
        chk.value = id;
        if (idx === 0) chk.checked = true;
        const txt = document.createElement('span');
        const dur = c.meta?.duration ? ` · ${Math.round(c.meta.duration)}s` : '';
        txt.innerHTML = `<b>${(c.title || id).replace(/</g, '&lt;')}</b><small class="muted">${id}${dur}</small>`;
        left.append(chk, txt);

        const shareBtn = document.createElement('button');
        shareBtn.type = 'button';
        shareBtn.className = 'secondary ap-share-btn';
        shareBtn.textContent = '📤 Share';
        shareBtn.title = 'Share directly to Reels / Shorts / Phone without API login';
        shareBtn.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          quickShareClip(id, c.title || id, shareBtn);
        };

        row.append(left, shareBtn);
        box.append(row);
      });
    } catch (e) {
      box.innerHTML = `<div class="muted" style="padding:12px;">Could not load clips: ${e.message}</div>`;
    }
  }

  async function startOAuthConnect(plat, btn) {
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Opening...';
    try {
      const origin = useSocialFallback
        ? SOCIAL_FALLBACK_ORIGIN
        : ((typeof window.apiUrl === 'function' ? window.apiUrl('') : '').replace(/\/+$/, '') || window.location.origin);
      const data = await req(`/social/oauth/${plat}/start?base_url=${encodeURIComponent(origin)}`);
      if (data.url) {
        const popup = window.open(data.url, `clipcut_oauth_${plat}`, 'width=560,height=680');
        if (!popup) showMsg('Allow popups in your browser to finish signing in!', true);
      }
    } catch (e) {
      if (e.status === 404) {
        showMsg('Cloud Render backend needs one redeploy to enable 1-Click Auto-Post — meanwhile use 📤 Share beside any clip or run ClipCut locally on PC!', true);
      } else {
        showMsg(e.message + ' (Tip: Use 📤 Share beside any clip right now, zero login needed!)', true);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  }

  async function disconnectPlatform(plat) {
    try {
      const res = await req(`/social/accounts/${plat}`, undefined, 'DELETE');
      latestAccounts = res.accounts || {};
      renderConnectCards(latestAccounts);
      renderAccounts(latestAccounts);
      showMsg(`Disconnected ${PLAT_LABELS[plat] || plat}.`);
    } catch (e) {
      showMsg(e.message, true);
    }
  }

  function renderConnectCards(accounts) {
    const grid = $('ap-connect-grid');
    if (!grid) return;
    grid.replaceChildren();
    Object.keys(PLAT_LABELS).forEach((p) => {
      const acc = (accounts || {})[p] || {};
      const ok = !!acc.configured;
      const card = document.createElement('div');
      card.className = 'ap-conn-card' + (ok ? ' is-connected' : '');
      const label = acc.account_name || (ok ? 'Ready to publish' : (oauthAppsReady[p] ? '1-click login ready' : 'Needs OAuth key / Token'));
      card.innerHTML = `
        <div>
          <div class="ap-conn-title">${PLAT_LABELS[p]}</div>
          <div class="ap-conn-sub">${ok ? '✓ ' + label.replace(/</g, '&lt;') : label}</div>
        </div>
      `;
      const acts = document.createElement('div');
      acts.className = 'ap-conn-actions';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = (ok ? 'secondary' : 'primary') + ' ap-conn-btn';
      btn.textContent = ok ? '↻ Reconnect' : '🔗 Connect';
      btn.onclick = () => startOAuthConnect(p, btn);
      acts.append(btn);
      if (ok) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'secondary ap-del-btn';
        del.textContent = '✕';
        del.title = 'Disconnect';
        del.onclick = () => disconnectPlatform(p);
        acts.append(del);
      }
      card.append(acts);
      grid.append(card);
    });
  }

  function renderAccounts(accounts) {
    const badges = $('ap-account-badges');
    if (!badges) return;
    badges.replaceChildren();
    Object.keys(PLAT_LABELS).forEach((p) => {
      const acc = (accounts || {})[p] || {};
      const ok = !!acc.configured;
      const chip = document.createElement('span');
      chip.className = 'ap-acc-chip ' + (ok ? 'is-ok' : 'is-off');
      chip.textContent = `${PLAT_LABELS[p]}: ${ok ? (acc.account_name || 'Connected') : 'Not linked'}`;
      badges.append(chip);
    });
  }

  function renderSchedules(items) {
    const list = $('ap-schedule-list');
    if (!list) return;
    list.replaceChildren();
    if (!items || !items.length) {
      list.innerHTML = '<div class="muted" style="padding:16px;text-align:center;">No scheduled posts yet. Pick a clip on the left and click Publish!</div>';
      return;
    }
    items.forEach((job) => {
      const row = document.createElement('div');
      row.className = 'ap-sched-row';
      const when = job.scheduled_at ? new Date(job.scheduled_at * 1000).toLocaleString() : '—';
      const plats = (job.platforms || []).map((p) => PLAT_LABELS[p] || p).join(' · ');
      const statusBadge = `<span class="ap-st ap-st-${job.status}">${job.status.toUpperCase()}</span>`;
      const resultHtml = Object.entries(job.results || {}).map(([k, v]) => {
        if (v && v.ok) return `<div class="ap-res-ok">✓ ${k}: ${v.url ? `<a href="${v.url}" target="_blank" rel="noopener">${v.post_id || 'View'}</a>` : (v.post_id || 'Published')}</div>`;
        return `<div class="ap-res-err">⚠ ${k}: ${(v && v.error) || 'Failed'}</div>`;
      }).join('');
      row.innerHTML = `
        <div class="ap-sched-main">
          <div class="ap-sched-top">${statusBadge} <b>${(job.title || job.clip_id).replace(/</g, '&lt;')}</b></div>
          <div class="ap-sched-meta">${plats}</div>
          <div class="ap-sched-time">⏰ ${when} · <b>${job.status === 'queued' ? fmtCountdown(job.due_in_seconds) : job.status}</b></div>
          ${resultHtml}
        </div>
        <div class="ap-sched-acts">
          <button type="button" class="ap-run-btn" data-id="${job.id}">▶ Post Now</button>
          <button type="button" class="ap-del-btn" data-id="${job.id}">✕</button>
        </div>`;
      list.append(row);
    });

    list.querySelectorAll('.ap-run-btn').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = 'Posting...';
        try {
          const res = await req(`/social/schedule/${btn.dataset.id}/run`, {});
          renderSchedules(res.schedules);
          showMsg(`Executed post ${btn.dataset.id.slice(0, 8)}: status ${res.schedule?.status}`, res.schedule?.status === 'error');
        } catch (e) {
          showMsg(e.message, true);
        }
      };
    });
    list.querySelectorAll('.ap-del-btn').forEach((btn) => {
      btn.onclick = async () => {
        try {
          const res = await req(`/social/schedule/${btn.dataset.id}`, undefined, 'DELETE');
          renderSchedules(res.schedules);
        } catch (e) {
          showMsg(e.message, true);
        }
      };
    });
  }

  async function refreshAll() {
    renderConnectCards(latestAccounts);
    try {
      const [oauthRes, schRes] = await Promise.all([
        req('/social/oauth/status').catch(() => req('/social/accounts')),
        req('/social/schedule'),
      ]);
      oauthAppsReady = oauthRes.apps || {};
      latestAccounts = oauthRes.accounts || {};
      renderConnectCards(latestAccounts);
      renderAccounts(latestAccounts);
      renderSchedules(schRes.schedules);
    } catch (e) {
      renderConnectCards({});
      renderAccounts({});
      if (e.status === 404) {
        showMsg('Cloud Auto-Post endpoints are awaiting Render redeploy — Quick 📤 Share & Download above work right now, or run ClipCut locally on PC for full Auto-Post!', true);
      } else {
        showMsg('Auto-Post backend note: ' + e.message, true);
      }
    }
  }

  function applyWhenPreset(when) {
    activeWhenMode = when;
    document.querySelectorAll('#ap-when-pills .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.when === when);
    });
    const customBox = $('ap-custom-timing');
    if (customBox) customBox.hidden = when !== 'custom';
    const setVal = (id, v) => { const el = $(id); if (el) el.value = String(v); };
    if (when === 'now') {
      setVal('ap-delay-hr', 0); setVal('ap-delay-min', 0); setVal('ap-repeat-hr', 0); setVal('ap-repeat-min', 0);
      if ($('ap-exact-time')) $('ap-exact-time').value = '';
    } else if (when === '1h') {
      setVal('ap-delay-hr', 1); setVal('ap-delay-min', 0); setVal('ap-repeat-hr', 0); setVal('ap-repeat-min', 0);
      if ($('ap-exact-time')) $('ap-exact-time').value = '';
    } else if (when === '6h') {
      setVal('ap-delay-hr', 0); setVal('ap-delay-min', 2); setVal('ap-repeat-hr', 6); setVal('ap-repeat-min', 0);
      if ($('ap-exact-time')) $('ap-exact-time').value = '';
    } else if (when === '24h') {
      setVal('ap-delay-hr', 0); setVal('ap-delay-min', 2); setVal('ap-repeat-hr', 24); setVal('ap-repeat-min', 0);
      if ($('ap-exact-time')) $('ap-exact-time').value = '';
    }
  }

  function init() {
    window.addEventListener('message', (ev) => {
      if (ev.data && ev.data.type === 'clipcut_oauth_done') {
        showMsg(ev.data.detail || `${ev.data.platform} updated`, !ev.data.ok);
        refreshAll();
      }
    });

    document.querySelectorAll('#ap-when-pills .chip').forEach((btn) => {
      btn.addEventListener('click', () => applyWhenPreset(btn.dataset.when || 'now'));
    });
    applyWhenPreset('now');

    document.querySelectorAll('[data-view="autopost"]').forEach((navBtn) => {
      navBtn.addEventListener('click', () => {
        refreshClips();
        refreshAll();
      });
    });

    const schedBtn = $('ap-schedule-btn');
    if (schedBtn) {
      schedBtn.onclick = async () => {
        const clipIds = selectedClipIds();
        const plats = selectedPlatforms();
        if (!clipIds.length) return showMsg('Select at least one clip first.', true);
        if (!plats.length) return showMsg('Tick at least one social platform.', true);
        const pubBase = apiUrl('').replace(/\/+$/, '') || window.location.origin;
        const exactVal = $('ap-exact-time')?.value;
        schedBtn.disabled = true;
        try {
          const payload = {
            clip_ids: clipIds,
            platforms: plats,
            title: $('ap-title')?.value || '',
            caption: $('ap-caption')?.value || '',
            delay_hours: Number($('ap-delay-hr')?.value || 0),
            delay_minutes: Number($('ap-delay-min')?.value || 0),
            stagger_hours: Number($('ap-stagger-hr')?.value || 0),
            stagger_minutes: Number($('ap-stagger-min')?.value || 0),
            repeat_hours: Number($('ap-repeat-hr')?.value || 0),
            repeat_minutes: Number($('ap-repeat-min')?.value || 0),
            scheduled_at: exactVal ? new Date(exactVal).getTime() / 1000 : null,
            public_base: ($('ap-public-base')?.value || pubBase || '').trim(),
          };
          const res = await req('/social/schedule', payload);
          renderSchedules(res.schedules);
          if (activeWhenMode === 'now' && (res.created || []).length === 1 && res.created[0].id) {
            const runRes = await req(`/social/schedule/${res.created[0].id}/run`, {});
            renderSchedules(runRes.schedules);
            showMsg(`Published check complete (${runRes.schedule?.status})`, runRes.schedule?.status === 'error');
          } else {
            showMsg(`✓ Scheduled ${(res.created || []).length} clip(s) across ${plats.join(', ')}!`);
          }
        } catch (e) {
          showMsg(e.message, true);
        } finally {
          schedBtn.disabled = false;
        }
      };
    }

    const tokenForm = $('ap-token-save-btn');
    if (tokenForm) {
      tokenForm.onclick = async () => {
        const plat = $('ap-token-platform')?.value || 'youtube';
        const creds = {
          access_token: $('ap-tok-access')?.value || '',
          refresh_token: $('ap-tok-refresh')?.value || '',
          client_id: $('ap-tok-cid')?.value || '',
          client_secret: $('ap-tok-csec')?.value || '',
          ig_user_id: $('ap-tok-ig-id')?.value || '',
          page_id: $('ap-tok-page-id')?.value || '',
          threads_user_id: $('ap-tok-threads-id')?.value || '',
          board_id: $('ap-tok-board-id')?.value || '',
        };
        try {
          const res = await req('/social/accounts', { platform: plat, creds });
          latestAccounts = res.accounts || {};
          renderConnectCards(latestAccounts);
          renderAccounts(latestAccounts);
          showMsg(`✓ Saved ${PLAT_LABELS[plat] || plat} credentials!`);
        } catch (e) {
          showMsg(e.message, true);
        }
      };
    }

    const tokPlat = $('ap-token-platform');
    const toggleFields = () => {
      const p = tokPlat?.value || 'youtube';
      document.querySelectorAll('[data-plat-only]').forEach((el) => {
        const allow = el.dataset.platOnly.split(',');
        el.hidden = !allow.includes(p);
      });
    };
    if (tokPlat) {
      tokPlat.onchange = toggleFields;
      toggleFields();
    }

    const pubInput = $('ap-public-base');
    if (pubInput && !pubInput.value) {
      pubInput.value = apiUrl('').replace(/\/+$/, '') || 'https://clipcut-engine2.onrender.com';
    }

    $('ap-refresh-clips')?.addEventListener('click', refreshClips);
    $('ap-refresh-sched')?.addEventListener('click', refreshAll);

    if (document.querySelector('#autopost-view:not([hidden])')) {
      refreshClips();
      refreshAll();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
