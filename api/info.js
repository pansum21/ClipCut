const https = require('https');

function httpGetText(url, timeoutMs = 3500, maxBytes = 900000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => {
      if (!settled) {
        settled = true;
        fn(val);
      }
    };
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return httpGetText(res.headers.location, timeoutMs, maxBytes).then(
            (v) => finish(resolve, v),
            (e) => finish(reject, e)
          );
        }
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
          if (data.length >= maxBytes) {
            finish(resolve, { status: res.statusCode, body: data });
            try { req.destroy(); } catch (_) {}
          }
        });
        res.on('end', () => finish(resolve, { status: res.statusCode, body: data }));
        res.on('close', () => finish(resolve, { status: res.statusCode, body: data }));
        res.on('error', (err) => finish(reject, err));
      }
    );
    req.setTimeout(timeoutMs, () => {
      finish(reject, new Error('Request timeout'));
      try { req.destroy(); } catch (_) {}
    });
    req.on('error', (err) => finish(reject, err));
  });
}

function extractYouTubeId(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      return u.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const parts = u.pathname.split('/').filter(Boolean);
      if (['live', 'shorts', 'embed', 'v'].includes(parts[0]) && parts[1]) {
        return parts[1];
      }
    }
  } catch (_) {}
  return null;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '–';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`;
}

function decodeHtml(str) {
  return String(str || '')
    .replace(/\\u0026/g, '&')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = {}; }
  }
  const url = String((body && body.url) || (req.query && req.query.url) || '').trim();
  if (!url) return res.status(400).json({ detail: 'Enter a video URL.' });

  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    return res.status(400).json({ detail: 'Invalid URL format.' });
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const ytId = extractYouTubeId(url);

  if (ytId) {
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`;
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
      const [oeRes, htmlRes] = await Promise.allSettled([
        httpGetText(oembedUrl, 4000, 100000),
        httpGetText(watchUrl, 3500, 900000),
      ]);

      let title = '';
      let uploader = '';
      let thumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      if (oeRes.status === 'fulfilled' && oeRes.value.status === 200) {
        try {
          const oe = JSON.parse(oeRes.value.body);
          title = oe.title || '';
          uploader = oe.author_name || '';
          thumb = oe.thumbnail_url || thumb;
        } catch (_) {}
      }

      let isLive = parsed.pathname.startsWith('/live/');
      let duration = 0;
      let viewCount = null;
      if (htmlRes.status === 'fulfilled' && htmlRes.value.status === 200) {
        const html = htmlRes.value.body;
        const liveMatch = html.match(/"isLive"\s*:\s*(true|false)/) || html.match(/"isLiveNow"\s*:\s*(true|false)/);
        if (liveMatch) isLive = liveMatch[1] === 'true';
        const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
        if (lenMatch) duration = Number(lenMatch[1]) || 0;
        const vcMatch = html.match(/"viewCount"\s*:\s*"(\d+)"/);
        if (vcMatch) viewCount = Number(vcMatch[1]) || null;
        if (!title) {
          const tMatch = html.match(/<meta\s+name="title"\s+content="([^"]+)"/i) || html.match(/<title>([^<]+)<\/title>/i);
          if (tMatch) title = decodeHtml(tMatch[1].replace(/\s*-\s*YouTube\s*$/i, ''));
        }
        if (!uploader) {
          const chMatch = html.match(/"ownerChannelName"\s*:\s*"([^"]+)"/);
          if (chMatch) uploader = decodeHtml(chMatch[1]);
        }
      }

      if (!title && !uploader) {
        return res.status(400).json({ detail: 'Could not read YouTube video or stream info.' });
      }

      return res.status(200).json({
        ok: true,
        title: title || 'YouTube Video',
        thumbnail: thumb,
        duration: isLive ? 0 : duration,
        duration_formatted: isLive ? '🔴 LIVE' : formatDuration(duration),
        is_live: isLive,
        uploader: uploader || 'YouTube Creator',
        view_count: viewCount,
        resolutions: isLive ? [720, 480, 360] : [1080, 720, 480, 360],
        embed_url: `https://www.youtube.com/embed/${ytId}?rel=0`,
        url,
      });
    } catch (e) {
      return res.status(400).json({ detail: 'Could not fetch video preview: ' + String(e.message || e) });
    }
  }

  if (host.includes('twitch.tv')) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const parentHost = (req.headers.host || 'clipcut-ochre.vercel.app').split(':')[0];
    if (parts[0] === 'videos' && parts[1]) {
      return res.status(200).json({
        ok: true,
        title: `Twitch VOD #${parts[1]}`,
        thumbnail: '',
        duration: 0,
        duration_formatted: 'VOD',
        is_live: false,
        uploader: 'Twitch',
        resolutions: [1080, 720, 480, 360],
        embed_url: `https://player.twitch.tv/?video=${encodeURIComponent(parts[1])}&parent=${encodeURIComponent(parentHost)}&autoplay=false`,
        url,
      });
    }
    const channel = parts[0] || 'twitch';
    return res.status(200).json({
      ok: true,
      title: `${channel} · Twitch Live Stream`,
      thumbnail: '',
      duration: 0,
      duration_formatted: '🔴 LIVE',
      is_live: true,
      uploader: channel,
      resolutions: [1080, 720, 480, 360],
      embed_url: `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parentHost)}&autoplay=false`,
      url,
    });
  }

  if (host.includes('kick.com')) {
    const channel = parsed.pathname.split('/').filter(Boolean)[0] || 'kick';
    return res.status(200).json({
      ok: true,
      title: `${channel} · Kick Stream`,
      thumbnail: '',
      duration: 0,
      duration_formatted: '🔴 LIVE',
      is_live: true,
      uploader: channel,
      resolutions: [1080, 720, 480, 360],
      embed_url: `https://player.kick.com/${encodeURIComponent(channel)}`,
      url,
    });
  }

  return res.status(400).json({ detail: 'Preview supports YouTube (Videos, Shorts & Live), Twitch, and Kick links.' });
};
