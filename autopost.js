/* ClipCut Studio — Multi-Platform Social Auto-Poster & Scheduler UI */
(() => {
  const $ = (id) => document.getElementById(id);
  const PLAT_LABELS = {
    youtube: '▶ YouTube Shorts',
    instagram: '📸 Instagram Reels',
    facebook: '📘 Facebook Reels',
    threads: '🧵 Threads',
    pinterest: '📌 Pinterest Video Pin',
  };

  function apiUrl(p) {
    return typeof window.apiUrl === 'function' ? window.apiUrl(p) : p;
  }

  async function req(path, body, method) {
    const opts = { method: method || (body !== undefined ? 'POST' : 'GET'), headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const r = await fetch(apiUrl(path), opts);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail || data.error || `HTTP ${r.status}`);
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
        const lbl = document.createElement('label');
        lbl.className = 'ap-clip-item';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'ap-clip-chk';
        chk.value = id;
        if (idx === 0) chk.checked = true;
        const txt = document.createElement('span');
        const dur = c.meta?.duration ? ` · ${Math.round(c.meta.duration)}s` : '';
        txt.innerHTML = `<b>${(c.title || id).replace(/</g, '&lt;')}</b><small class="muted">${id}${dur}</small>`;
        lbl.append(chk, txt);
        box.append(lbl);
      });
    } catch (e) {
      box.innerHTML = `<div class="muted" style="padding:12px;">Could not load clips: ${e.message}</div>`;
    }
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
      chip.textContent = `${PLAT_LABELS[p]}: ${ok ? 'Connected' : 'Add Token'}`;
      badges.append(chip);
    });
  }

  function renderSchedules(items) {
    const list = $('ap-schedule-list');
    if (!list) return;
    list.replaceChildren();
    if (!items || !items.length) {
      list.innerHTML = '<div class="muted" style="padding:16px;text-align:center;">No scheduled posts yet. Pick clips &amp; platforms on the left and click Schedule!</div>';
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
          <div class="ap-sched-top">${statusBadge} <b>${(job.title || job.clip_id).replace(/</g, '&lt;')}</b> <small class="muted">(${job.clip_id})</small></div>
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
    try {
      const [accRes, schRes] = await Promise.all([req('/social/accounts'), req('/social/schedule')]);
      renderAccounts(accRes.accounts);
      renderSchedules(schRes.schedules);
    } catch (e) {
      showMsg('Auto-Post backend offline: ' + e.message, true);
    }
  }

  function init() {
    const navBtn = document.querySelector('[data-view="autopost"]');
    if (navBtn) {
      navBtn.addEventListener('click', () => {
        refreshClips();
        refreshAll();
      });
    }

    const schedBtn = $('ap-schedule-btn');
    if (schedBtn) {
      schedBtn.onclick = async () => {
        const clipIds = selectedClipIds();
        const plats = selectedPlatforms();
        if (!clipIds.length) return showMsg('Select at least one clip first.', true);
        if (!plats.length) return showMsg('Tick at least one social platform.', true);
        const pubBase = window.CLIPCUT_API_BASE || (location.origin.startsWith('http') && !location.hostname.includes('127.0.0.1') ? '' : '');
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
          showMsg(`✓ Scheduled ${(res.created || []).length} clip(s) across ${plats.join(', ')}!`);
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
          renderAccounts(res.accounts);
          showMsg(`✓ Saved ${PLAT_LABELS[plat] || plat} API credentials!`);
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
    if (pubInput && !pubInput.value && typeof window.CLIPCUT_API_BASE === 'string') {
      pubInput.value = window.CLIPCUT_API_BASE;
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
