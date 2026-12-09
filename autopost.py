"""Multi-platform social media auto-publisher & scheduler for ClipCut Studio.

Supports official APIs for:
- YouTube Shorts (YouTube Data API v3 resumable upload + OAuth refresh)
- Instagram Reels (Meta Graph API v21.0 3-step container/poll/publish)
- Facebook Reels (Meta Graph API v21.0 Page video_reels start/binary-upload/finish)
- Threads (Threads API v1.0 video container/poll/publish)
- Pinterest Video Pins (Pinterest API v5 media register/S3 upload/poll/pin create)

Schedules persist in SQLite (`DATA/autopost.db`) with exact timestamps,
hours/minutes offsets, and multi-clip stagger intervals.
"""
from __future__ import annotations

import json
import mimetypes
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Callable
from fastapi import HTTPException

PLATFORMS = ('youtube', 'instagram', 'facebook', 'threads', 'pinterest')


def _http(
    url: str,
    method: str = 'GET',
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
    timeout: int = 60,
) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, hdrs, resp.read()
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        msg = raw.decode('utf-8', errors='replace')[:500]
        raise RuntimeError(f'HTTP {exc.code} on {url.split("?")[0]}: {msg}') from exc


def _http_json(
    url: str,
    method: str = 'GET',
    headers: dict[str, str] | None = None,
    payload: dict[str, Any] | None = None,
    timeout: int = 60,
) -> dict[str, Any]:
    hdrs = dict(headers or {})
    data = None
    if payload is not None:
        hdrs.setdefault('Content-Type', 'application/json')
        data = json.dumps(payload).encode('utf-8')
    _, _, raw = _http(url, method=method, headers=hdrs, body=data, timeout=timeout)
    if not raw:
        return {}
    return json.loads(raw.decode('utf-8'))


def _encode_multipart(fields: dict[str, Any], file_field: str, file_path: Path) -> tuple[bytes, str]:
    boundary = f'----ClipCutBoundary{uuid.uuid4().hex}'
    parts: list[bytes] = []
    for k, v in fields.items():
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode('utf-8')
        )
    ctype = mimetypes.guess_type(file_path.name)[0] or 'video/mp4'
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'
        f'Content-Type: {ctype}\r\n\r\n'.encode('utf-8')
    )
    parts.append(file_path.read_bytes())
    parts.append(f'\r\n--{boundary}--\r\n'.encode('utf-8'))
    return b''.join(parts), f'multipart/form-data; boundary={boundary}'


def _ensure_youtube_token(creds: dict[str, Any], http_json=_http_json) -> str:
    token = str(creds.get('access_token') or '').strip()
    refresh = str(creds.get('refresh_token') or '').strip()
    cid = str(creds.get('client_id') or '').strip()
    csec = str(creds.get('client_secret') or '').strip()
    if refresh and cid and csec:
        form = urllib.parse.urlencode({
            'client_id': cid,
            'client_secret': csec,
            'refresh_token': refresh,
            'grant_type': 'refresh_token',
        }).encode('utf-8')
        _, _, raw = _http(
            'https://oauth2.googleapis.com/token',
            method='POST',
            headers={'Content-Type': 'application/x-www-form-urlencoded'},
            body=form,
        )
        data = json.loads(raw.decode('utf-8'))
        if data.get('access_token'):
            return str(data['access_token'])
    if not token:
        raise RuntimeError('YouTube OAuth access_token (or refresh_token + client_id + client_secret) is required.')
    return token


def publish_youtube(
    clip_path: Path,
    title: str,
    caption: str,
    creds: dict[str, Any],
    opts: dict[str, Any] | None = None,
    http_fn=_http,
    http_json=_http_json,
) -> dict[str, Any]:
    """Upload MP4 as YouTube Short via YouTube Data API v3 resumable upload."""
    token = _ensure_youtube_token(creds, http_json=http_json)
    privacy = str((opts or {}).get('privacy') or creds.get('privacy') or 'public').lower()
    if privacy not in ('public', 'unlisted', 'private'):
        privacy = 'public'
    short_title = (title or 'ClipCut Short').strip()
    if '#shorts' not in short_title.lower() and len(short_title) <= 92:
        short_title = f'{short_title} #Shorts'
    desc = (caption or short_title).strip()
    if '#shorts' not in desc.lower():
        desc = f'{desc}\n\n#Shorts #Gaming #ClipCut'

    meta = {
        'snippet': {
            'title': short_title[:100],
            'description': desc[:5000],
            'categoryId': str(creds.get('category_id') or '20'),
        },
        'status': {
            'privacyStatus': privacy,
            'selfDeclaredMadeForKids': False,
        },
    }
    publish_at = (opts or {}).get('publish_at')
    if publish_at and privacy == 'private':
        meta['status']['publishAt'] = str(publish_at)

    size = clip_path.stat().st_size
    init_headers = {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': str(size),
        'X-Upload-Content-Type': 'video/mp4',
    }
    _, resp_hdrs, _ = http_fn(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        method='POST',
        headers=init_headers,
        body=json.dumps(meta).encode('utf-8'),
    )
    upload_url = resp_hdrs.get('location')
    if not upload_url:
        raise RuntimeError('YouTube resumable init did not return an upload Location URL.')

    _, _, up_raw = http_fn(
        upload_url,
        method='PUT',
        headers={'Content-Type': 'video/mp4', 'Content-Length': str(size)},
        body=clip_path.read_bytes(),
        timeout=300,
    )
    res = json.loads(up_raw.decode('utf-8'))
    vid = res.get('id') or ''
    return {'ok': True, 'platform': 'youtube', 'post_id': vid, 'url': f'https://youtube.com/shorts/{vid}' if vid else ''}


def _require_public_video_url(public_video_url: str, platform_name: str) -> str:
    u = str(public_video_url or '').strip()
    if not u.startswith('https://') or '127.0.0.1' in u or 'localhost' in u:
        raise RuntimeError(
            f'{platform_name} Graph API requires a public HTTPS video URL (cannot pull from localhost). '
            'Set Public Backend URL (e.g. your Render URL) or paste a public MP4 link.'
        )
    return u


def _poll_until(check_fn: Callable[[], tuple[str, str]], timeout_s: int = 180, sleep_fn=time.sleep) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        status, err = check_fn()
        up = status.upper()
        if up in ('FINISHED', 'PUBLISHED', 'SUCCEEDED'):
            return
        if up in ('ERROR', 'FAILED', 'EXPIRED'):
            raise RuntimeError(f'Platform processing failed: {err or up}')
        sleep_fn(4)
    raise RuntimeError('Timed out waiting for platform container processing.')


def publish_instagram(
    clip_path: Path,
    title: str,
    caption: str,
    creds: dict[str, Any],
    public_video_url: str = '',
    http_json=_http_json,
    sleep_fn=time.sleep,
) -> dict[str, Any]:
    """Publish Reel via Instagram Graph API v21.0 3-stage pipeline."""
    ig_id = str(creds.get('ig_user_id') or '').strip()
    token = str(creds.get('access_token') or '').strip()
    if not ig_id or not token:
        raise RuntimeError('Instagram Business Account ID (ig_user_id) and access_token are required.')
    vurl = _require_public_video_url(public_video_url, 'Instagram Reels')
    full_cap = (caption or title or 'ClipCut Studio Reel').strip()[:2200]

    created = http_json(
        f'https://graph.facebook.com/v21.0/{ig_id}/media',
        method='POST',
        payload={
            'media_type': 'REELS',
            'video_url': vurl,
            'caption': full_cap,
            'share_to_feed': True,
            'access_token': token,
        },
    )
    cid = created.get('id')
    if not cid:
        raise RuntimeError('Instagram container creation returned no id.')

    def check():
        st = http_json(
            f'https://graph.facebook.com/v21.0/{cid}?fields=status_code,status&access_token={urllib.parse.quote(token)}'
        )
        return str(st.get('status_code') or ''), str(st.get('status') or '')

    _poll_until(check, sleep_fn=sleep_fn)

    pub = http_json(
        f'https://graph.facebook.com/v21.0/{ig_id}/media_publish',
        method='POST',
        payload={'creation_id': cid, 'access_token': token},
    )
    pid = str(pub.get('id') or '')
    return {'ok': True, 'platform': 'instagram', 'post_id': pid, 'container_id': cid}


def publish_facebook(
    clip_path: Path,
    title: str,
    caption: str,
    creds: dict[str, Any],
    http_fn=_http,
    http_json=_http_json,
) -> dict[str, Any]:
    """Publish Page Reel via Facebook Graph API v21.0 video_reels binary upload."""
    page_id = str(creds.get('page_id') or '').strip()
    token = str(creds.get('access_token') or '').strip()
    if not page_id or not token:
        raise RuntimeError('Facebook Page ID (page_id) and Page access_token are required.')

    start_res = http_json(
        f'https://graph.facebook.com/v21.0/{page_id}/video_reels',
        method='POST',
        payload={'upload_phase': 'start', 'access_token': token},
    )
    vid = str(start_res.get('video_id') or '')
    up_url = str(start_res.get('upload_url') or f'https://rupload.facebook.com/video-upload/v21.0/{vid}')
    if not vid:
        raise RuntimeError('Facebook video_reels start did not return video_id.')

    data = clip_path.read_bytes()
    http_fn(
        up_url,
        method='POST',
        headers={
            'Authorization': f'OAuth {token}',
            'offset': '0',
            'file_size': str(len(data)),
            'Content-Type': 'application/octet-stream',
        },
        body=data,
        timeout=300,
    )

    fin = http_json(
        f'https://graph.facebook.com/v21.0/{page_id}/video_reels',
        method='POST',
        payload={
            'upload_phase': 'finish',
            'video_id': vid,
            'video_state': 'PUBLISHED',
            'description': (caption or title or '').strip()[:2200],
            'access_token': token,
        },
    )
    return {'ok': True, 'platform': 'facebook', 'post_id': vid, 'success': bool(fin.get('success', True))}


def publish_threads(
    clip_path: Path,
    title: str,
    caption: str,
    creds: dict[str, Any],
    public_video_url: str = '',
    http_json=_http_json,
    sleep_fn=time.sleep,
) -> dict[str, Any]:
    """Publish Video post via Threads API v1.0 container/poll/publish."""
    uid = str(creds.get('threads_user_id') or '').strip()
    token = str(creds.get('access_token') or '').strip()
    if not uid or not token:
        raise RuntimeError('Threads User ID (threads_user_id) and access_token are required.')
    vurl = _require_public_video_url(public_video_url, 'Threads')
    text = (caption or title or 'ClipCut Studio clip').strip()[:500]

    qs = urllib.parse.urlencode({
        'media_type': 'VIDEO',
        'video_url': vurl,
        'text': text,
        'access_token': token,
    })
    created = http_json(f'https://graph.threads.net/v1.0/{uid}/threads?{qs}', method='POST')
    cid = str(created.get('id') or '')
    if not cid:
        raise RuntimeError('Threads container creation returned no id.')

    def check():
        st = http_json(
            f'https://graph.threads.net/v1.0/{cid}?fields=status,error_message&access_token={urllib.parse.quote(token)}'
        )
        return str(st.get('status') or ''), str(st.get('error_message') or '')

    _poll_until(check, sleep_fn=sleep_fn)

    pub_qs = urllib.parse.urlencode({'creation_id': cid, 'access_token': token})
    pub = http_json(f'https://graph.threads.net/v1.0/{uid}/threads_publish?{pub_qs}', method='POST')
    return {'ok': True, 'platform': 'threads', 'post_id': str(pub.get('id') or ''), 'container_id': cid}


def publish_pinterest(
    clip_path: Path,
    title: str,
    caption: str,
    creds: dict[str, Any],
    http_fn=_http,
    http_json=_http_json,
    sleep_fn=time.sleep,
) -> dict[str, Any]:
    """Upload Video Pin via Pinterest API v5 (register -> S3 upload -> poll -> create pin)."""
    board_id = str(creds.get('board_id') or '').strip()
    token = str(creds.get('access_token') or '').strip()
    if not board_id or not token:
        raise RuntimeError('Pinterest Board ID (board_id) and OAuth access_token are required.')

    hdrs = {'Authorization': f'Bearer {token}'}
    reg = http_json(
        'https://api.pinterest.com/v5/media',
        method='POST',
        headers=hdrs,
        payload={'media_type': 'video'},
    )
    media_id = str(reg.get('media_id') or '')
    up_url = str(reg.get('upload_url') or '')
    up_params = dict(reg.get('upload_parameters') or {})
    if not media_id or not up_url:
        raise RuntimeError('Pinterest media registration failed.')

    body, ctype = _encode_multipart(up_params, 'file', clip_path)
    http_fn(up_url, method='POST', headers={'Content-Type': ctype}, body=body, timeout=300)

    def check():
        st = http_json(f'https://api.pinterest.com/v5/media/{media_id}', headers=hdrs)
        return str(st.get('status') or ''), str(st.get('failure_code') or '')

    _poll_until(check, sleep_fn=sleep_fn)

    pin_payload = {
        'board_id': board_id,
        'title': (title or 'ClipCut Video Pin').strip()[:100],
        'description': (caption or title or '').strip()[:500],
        'media_source': {
            'source_type': 'video_id',
            'media_id': media_id,
            'cover_image_key_frame_time': 1,
        },
    }
    if creds.get('link'):
        pin_payload['link'] = str(creds['link']).strip()
    pin = http_json('https://api.pinterest.com/v5/pins', method='POST', headers=hdrs, payload=pin_payload)
    return {'ok': True, 'platform': 'pinterest', 'post_id': str(pin.get('id') or ''), 'media_id': media_id}


class AutoPostManager:
    """SQLite-backed social scheduler and dispatcher."""

    def __init__(self, data_dir: Path, autostart: bool = True):
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / 'autopost.db'
        self.stopped = threading.Event()
        self.wake = threading.Event()
        with self._connect() as db:
            db.execute(
                'CREATE TABLE IF NOT EXISTS social_accounts ('
                'platform TEXT PRIMARY KEY, creds TEXT NOT NULL, updated REAL NOT NULL)'
            )
            db.execute(
                'CREATE TABLE IF NOT EXISTS social_schedules ('
                'id TEXT PRIMARY KEY, clip_id TEXT, title TEXT, caption TEXT, '
                'platforms TEXT, scheduled_at REAL, repeat_seconds REAL, public_base TEXT, '
                'status TEXT, results TEXT, created REAL, updated REAL)'
            )
            db.execute(
                "UPDATE social_schedules SET status='queued', updated=? WHERE status='running'",
                (time.time(),),
            )
        if autostart:
            self.worker = threading.Thread(target=self._loop, daemon=True)
            self.worker.start()

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.db_path, timeout=10)
        db.row_factory = sqlite3.Row
        return db

    def get_accounts_raw(self) -> dict[str, dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute('SELECT platform, creds, updated FROM social_accounts').fetchall()
        out: dict[str, dict[str, Any]] = {}
        for r in rows:
            out[r['platform']] = {**json.loads(r['creds']), '_updated': r['updated']}
        return out

    def get_accounts_masked(self) -> dict[str, dict[str, Any]]:
        raw = self.get_accounts_raw()
        out: dict[str, dict[str, Any]] = {}
        secret_keys = {'access_token', 'refresh_token', 'client_secret'}
        for p in PLATFORMS:
            c = raw.get(p)
            if not c:
                out[p] = {'configured': False}
                continue
            masked: dict[str, Any] = {'configured': bool(c.get('access_token') or c.get('refresh_token'))}
            for k, v in c.items():
                if k.startswith('_'):
                    continue
                sv = str(v or '')
                if k in secret_keys and sv:
                    masked[k] = f'***{sv[-4:]}' if len(sv) > 6 else '***'
                else:
                    masked[k] = sv
            out[p] = masked
        return out

    def save_account(self, platform: str, creds: dict[str, Any]) -> dict[str, Any]:
        p = platform.strip().lower()
        if p not in PLATFORMS:
            raise HTTPException(400, f'Unsupported platform: {p}')
        existing = self.get_accounts_raw().get(p, {})
        existing.pop('_updated', None)
        merged = dict(existing)
        for k, v in creds.items():
            sv = str(v or '').strip()
            if sv.startswith('***'):
                continue
            if sv:
                merged[k] = sv
            elif k in merged and v == '':
                merged.pop(k, None)
        with self._connect() as db:
            db.execute(
                'INSERT OR REPLACE INTO social_accounts VALUES(?,?,?)',
                (p, json.dumps(merged), time.time()),
            )
        return self.get_accounts_masked()[p]

    def delete_account(self, platform: str) -> None:
        p = platform.strip().lower()
        with self._connect() as db:
            db.execute('DELETE FROM social_accounts WHERE platform=?', (p,))

    @staticmethod
    def _decode_job(row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        d['platforms'] = json.loads(d['platforms'] or '[]')
        d['results'] = json.loads(d['results'] or '{}')
        d['due_in_seconds'] = max(0, round(float(d['scheduled_at'] or 0) - time.time()))
        return d

    def list_schedules(self) -> list[dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute('SELECT * FROM social_schedules ORDER BY scheduled_at DESC').fetchall()
        return [self._decode_job(r) for r in rows]

    def get_schedule(self, job_id: str) -> dict[str, Any]:
        with self._connect() as db:
            row = db.execute('SELECT * FROM social_schedules WHERE id=?', (job_id,)).fetchone()
        if not row:
            raise HTTPException(404, 'Scheduled social post not found.')
        return self._decode_job(row)

    def create_schedule(
        self,
        clip_ids: list[str],
        platforms: list[str],
        title: str = '',
        caption: str = '',
        delay_hours: float = 0.0,
        delay_minutes: float = 0.0,
        stagger_hours: float = 0.0,
        stagger_minutes: float = 0.0,
        scheduled_at: float | None = None,
        repeat_seconds: float = 0.0,
        public_base: str = '',
    ) -> list[dict[str, Any]]:
        clean_plats = [p.strip().lower() for p in platforms if p and p.strip().lower() in PLATFORMS]
        if not clean_plats:
            raise HTTPException(400, 'Select at least one platform (YouTube, Instagram, Facebook, Threads, Pinterest).')
        clean_clips = [str(c).strip().replace('.mp4', '') for c in clip_ids if str(c).strip()]
        if not clean_clips:
            raise HTTPException(400, 'Select at least one clip from My clips.')
        for cid in clean_clips:
            if not (self.data_dir / f'{cid}.mp4').exists():
                raise HTTPException(404, f'Clip {cid}.mp4 not found in server library.')

        now = time.time()
        base_ts = float(scheduled_at) if scheduled_at and scheduled_at > 0 else (
            now + max(0.0, float(delay_hours)) * 3600.0 + max(0.0, float(delay_minutes)) * 60.0
        )
        stagger_s = max(0.0, float(stagger_hours)) * 3600.0 + max(0.0, float(stagger_minutes)) * 60.0

        created_jobs: list[dict[str, Any]] = []
        with self._connect() as db:
            for idx, cid in enumerate(clean_clips):
                jid = uuid.uuid4().hex
                run_at = base_ts + idx * stagger_s
                clip_title = title.strip() if title.strip() else f'Clip {idx + 1}'
                if len(clean_clips) > 1 and title.strip():
                    clip_title = f'{title.strip()} · Part {idx + 1}'
                db.execute(
                    'INSERT INTO social_schedules VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                    (
                        jid, cid, clip_title, caption.strip(),
                        json.dumps(clean_plats), run_at, max(0.0, float(repeat_seconds)),
                        public_base.strip().rstrip('/'), 'queued', '{}', now, now,
                    ),
                )
                created_jobs.append(jid)
        self.wake.set()
        return [self.get_schedule(jid) for jid in created_jobs]

    def delete_schedule(self, job_id: str) -> None:
        with self._connect() as db:
            db.execute('DELETE FROM social_schedules WHERE id=?', (job_id,))

    def execute_job(self, job_id: str) -> dict[str, Any]:
        job = self.get_schedule(job_id)
        with self._connect() as db:
            db.execute("UPDATE social_schedules SET status='running', updated=? WHERE id=?", (time.time(), job_id))

        clip_path = self.data_dir / f"{job['clip_id']}.mp4"
        accounts = self.get_accounts_raw()
        results: dict[str, Any] = {}
        public_video = f"{job['public_base']}/media/{job['clip_id']}" if job.get('public_base') else ''

        if not clip_path.exists():
            results['_error'] = {'ok': False, 'error': f"Clip {job['clip_id']}.mp4 no longer exists on server."}
            status = 'error'
        else:
            ok_count = 0
            for plat in job['platforms']:
                creds = accounts.get(plat) or {}
                try:
                    if not (creds.get('access_token') or creds.get('refresh_token')):
                        raise RuntimeError(f'{plat.title()} credentials not configured. Open API Tokens setup above.')
                    if plat == 'youtube':
                        res = publish_youtube(clip_path, job['title'], job['caption'], creds)
                    elif plat == 'instagram':
                        res = publish_instagram(clip_path, job['title'], job['caption'], creds, public_video_url=public_video)
                    elif plat == 'facebook':
                        res = publish_facebook(clip_path, job['title'], job['caption'], creds)
                    elif plat == 'threads':
                        res = publish_threads(clip_path, job['title'], job['caption'], creds, public_video_url=public_video)
                    elif plat == 'pinterest':
                        res = publish_pinterest(clip_path, job['title'], job['caption'], creds)
                    else:
                        raise RuntimeError(f'Unknown platform {plat}')
                    results[plat] = res
                    ok_count += 1
                except Exception as exc:
                    results[plat] = {'ok': False, 'error': str(exc)[:300]}
            if ok_count == len(job['platforms']):
                status = 'done'
            elif ok_count > 0:
                status = 'partial'
            else:
                status = 'error'

        now = time.time()
        with self._connect() as db:
            db.execute(
                'UPDATE social_schedules SET status=?, results=?, updated=? WHERE id=?',
                (status, json.dumps(results), now, job_id),
            )
            if job.get('repeat_seconds', 0) > 0 and status in ('done', 'partial'):
                next_id = uuid.uuid4().hex
                db.execute(
                    'INSERT INTO social_schedules VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                    (
                        next_id, job['clip_id'], job['title'], job['caption'],
                        json.dumps(job['platforms']), now + float(job['repeat_seconds']),
                        float(job['repeat_seconds']), job.get('public_base', ''),
                        'queued', '{}', now, now,
                    ),
                )
        return self.get_schedule(job_id)

    def _claim_due(self) -> str | None:
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute(
                "SELECT id FROM social_schedules WHERE status='queued' AND scheduled_at<=? ORDER BY scheduled_at LIMIT 1",
                (time.time(),),
            ).fetchone()
            if not row:
                return None
            db.execute("UPDATE social_schedules SET status='running', updated=? WHERE id=?", (time.time(), row['id']))
            return str(row['id'])

    def _loop(self) -> None:
        while not self.stopped.is_set():
            jid = None
            try:
                jid = self._claim_due()
            except Exception:
                pass
            if jid:
                try:
                    self.execute_job(jid)
                except Exception:
                    pass
            else:
                self.wake.wait(4.0)
                self.wake.clear()

    def close(self) -> None:
        self.stopped.set()
        self.wake.set()
        if hasattr(self, 'worker'):
            self.worker.join(timeout=2)


def attach(app, data_dir: Path) -> AutoPostManager:
    mgr = AutoPostManager(data_dir)
    @app.on_event('shutdown')
    def _close_autopost() -> None:
        mgr.close()

    @app.get('/social/accounts')
    def social_accounts_list():
        return {'accounts': mgr.get_accounts_masked()}

    @app.post('/social/accounts')
    def social_accounts_save(b: dict):
        plat = str(b.get('platform') or '')
        creds = b.get('creds') if isinstance(b.get('creds'), dict) else {k: v for k, v in b.items() if k != 'platform'}
        saved = mgr.save_account(plat, creds)
        return {'ok': True, 'platform': plat, 'account': saved, 'accounts': mgr.get_accounts_masked()}

    @app.delete('/social/accounts/{platform}')
    def social_accounts_delete(platform: str):
        mgr.delete_account(platform)
        return {'ok': True, 'accounts': mgr.get_accounts_masked()}

    @app.get('/social/schedule')
    def social_schedule_list():
        return {'schedules': mgr.list_schedules()}

    @app.post('/social/schedule')
    def social_schedule_create(b: dict):
        clip_ids = b.get('clip_ids') if isinstance(b.get('clip_ids'), list) else [b.get('clip_id') or '']
        platforms = b.get('platforms') if isinstance(b.get('platforms'), list) else []
        items = mgr.create_schedule(
            clip_ids=clip_ids,
            platforms=platforms,
            title=str(b.get('title') or ''),
            caption=str(b.get('caption') or ''),
            delay_hours=float(b.get('delay_hours') or 0),
            delay_minutes=float(b.get('delay_minutes') or 0),
            stagger_hours=float(b.get('stagger_hours') or 0),
            stagger_minutes=float(b.get('stagger_minutes') or 0),
            scheduled_at=float(b['scheduled_at']) if b.get('scheduled_at') else None,
            repeat_seconds=float(b.get('repeat_hours') or 0) * 3600.0 + float(b.get('repeat_minutes') or 0) * 60.0,
            public_base=str(b.get('public_base') or ''),
        )
        return {'ok': True, 'created': items, 'schedules': mgr.list_schedules()}

    @app.post('/social/schedule/{job_id}/run')
    def social_schedule_run(job_id: str):
        item = mgr.execute_job(job_id)
        return {'ok': True, 'schedule': item, 'schedules': mgr.list_schedules()}

    @app.delete('/social/schedule/{job_id}')
    def social_schedule_delete(job_id: str):
        mgr.delete_schedule(job_id)
        return {'ok': True, 'schedules': mgr.list_schedules()}

    return mgr
