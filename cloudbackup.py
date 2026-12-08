"""Automatic off-site copies of finished clips to any S3-compatible bucket.

Backblaze B2 (10 GB free), Cloudflare R2, MinIO and AWS S3 all speak the same API, so the
engine only needs environment variables -- nothing is uploaded unless all of them are set:

  BACKUP_S3_ENDPOINT  https://s3.us-west-004.backblazeb2.com        (B2)
                      https://<account-id>.r2.cloudflarestorage.com (R2)
  BACKUP_S3_REGION    us-west-004 for B2, auto for R2
  BACKUP_S3_BUCKET    bucket name
  BACKUP_S3_KEY_ID    key id / access key id
  BACKUP_S3_SECRET    application key / secret access key
  BACKUP_S3_PREFIX    optional folder inside the bucket (default 'clipcut')
  BACKUP_S3_STYLE     'path' (default) or 'virtual' host style
  BACKUP_S3_QUOTA_GB  stop uploading past this size (default 9, under B2's free 10 GB)

A clip is stored as <prefix>/<id>.mp4 plus <id>.srt when captions exist, and the copy is
recorded in the clip's own json (result.backup) so /library and /cloud/status can report it.
Uploads never block rendering: they run in a daemon thread and only record failures.
"""
from __future__ import annotations

import datetime
import hashlib
import hmac
import json
import os
import shutil
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

TIMEOUT = 120
ERRORS = {}          # job id -> last failure detail, surfaced by /cloud/status
_SKIP = ('.state.json', '.request.json', '.words.json')
_INDEX_LOCK = threading.Lock()   # export hook, sweeper and retry can all touch the index


def _cfg():
    env = os.environ.get
    endpoint = (env('BACKUP_S3_ENDPOINT') or '').strip().rstrip('/')
    bucket = (env('BACKUP_S3_BUCKET') or '').strip()
    key_id = (env('BACKUP_S3_KEY_ID') or '').strip()
    secret = (env('BACKUP_S3_SECRET') or '').strip()
    if not (endpoint and bucket and key_id and secret):
        return None
    if not endpoint.startswith(('http://', 'https://')):
        return None
    try:
        quota_gb = float(env('BACKUP_S3_QUOTA_GB') or 9)
    except ValueError:
        quota_gb = 9.0
    return {'endpoint': endpoint, 'bucket': bucket, 'key_id': key_id, 'secret': secret,
            'region': (env('BACKUP_S3_REGION') or 'auto').strip() or 'auto',
            'prefix': (env('BACKUP_S3_PREFIX') or 'clipcut').strip().strip('/'),
            'style': (env('BACKUP_S3_STYLE') or 'path').strip().lower(),
            'quota': max(0.1, quota_gb) * 1024 ** 3}


def enabled():
    return _cfg() is not None


def provider():
    cfg = _cfg()
    if not cfg:
        return None
    host = urllib.parse.urlparse(cfg['endpoint']).netloc
    for name, needle in (('Backblaze B2', 'backblazeb2'), ('Cloudflare R2', 'r2.cloudflarestorage'), ('AWS S3', 'amazonaws.com')):
        if needle in host:
            return name
    return host


_MEDIA = {'mp4': 'video/mp4', 'srt': 'text/plain; charset=utf-8', 'json': 'application/json'}


def _media_type(name):
    return _MEDIA.get(name.rsplit('.', 1)[-1], 'application/octet-stream')


def _signed(cfg, method, key, data=b'', content_type=None):
    """AWS Signature V4 for one request (PUT or GET), so no boto3 is needed."""
    parsed = urllib.parse.urlparse(cfg['endpoint'])
    host = parsed.netloc
    if cfg['style'] == 'virtual':
        host = cfg['bucket'] + '.' + host
        path = '/' + key
    else:
        path = '/' + cfg['bucket'] + '/' + key
    url = parsed.scheme + '://' + host + path
    now = datetime.datetime.now(datetime.timezone.utc)
    stamp = now.strftime('%Y%m%dT%H%M%SZ')
    day = now.strftime('%Y%m%d')
    payload = hashlib.sha256(data).hexdigest()
    extra = {'Content-Type': content_type} if content_type else {}
    if content_type:
        canonical_headers = ('content-type:' + content_type + '\nhost:' + host + '\n'
                             'x-amz-content-sha256:' + payload + '\nx-amz-date:' + stamp + '\n')
        signed = 'content-type;host;x-amz-content-sha256;x-amz-date'
    else:
        canonical_headers = ('host:' + host + '\nx-amz-content-sha256:' + payload
                             + '\nx-amz-date:' + stamp + '\n')
        signed = 'host;x-amz-content-sha256;x-amz-date'
    canonical_request = method + '\n' + path + '\n\n' + canonical_headers + '\n' + signed + '\n' + payload
    scope = day + '/' + cfg['region'] + '/s3/aws4_request'
    to_sign = ('AWS4-HMAC-SHA256\n' + stamp + '\n' + scope + '\n'
               + hashlib.sha256(canonical_request.encode('utf-8')).hexdigest())

    def h(key_bytes, message):
        return hmac.new(key_bytes, message.encode('utf-8'), hashlib.sha256).digest()

    key_bytes = h(('AWS4' + cfg['secret']).encode('utf-8'), day)
    for part in (cfg['region'], 's3', 'aws4_request'):
        key_bytes = h(key_bytes, part)
    signature = hmac.new(key_bytes, to_sign.encode('utf-8'), hashlib.sha256).hexdigest()
    headers = {**extra, 'x-amz-content-sha256': payload, 'x-amz-date': stamp,
               'Authorization': 'AWS4-HMAC-SHA256 Credential=' + cfg['key_id'] + '/' + scope
                                + ', SignedHeaders=' + signed + ', Signature=' + signature}
    return url, headers


def _get(cfg, key):
    url, headers = _signed(cfg, 'GET', key)
    request = urllib.request.Request(url, method='GET', headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return response.read(), None
    except urllib.error.HTTPError as e:
        return None, ('missing' if e.code == 404 else 'HTTP ' + str(e.code))
    except Exception as e:
        return None, str(e)[:200]


def _download(cfg, key, dest):
    """Stream one object straight to disk, so a 1 GB clip never has to sit in memory."""
    url, headers = _signed(cfg, 'GET', key)
    request = urllib.request.Request(url, method='GET', headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response, open(dest, 'wb') as out:
            shutil.copyfileobj(response, out, 1024 * 1024)
        return True, None
    except urllib.error.HTTPError as e:
        return False, ('missing' if e.code == 404 else 'HTTP ' + str(e.code))
    except Exception as e:
        return False, str(e)[:200]


def _delete(cfg, key):
    url, headers = _signed(cfg, 'DELETE', key)
    request = urllib.request.Request(url, method='DELETE', headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return 200 <= getattr(response, 'status', 200) < 300, None
    except urllib.error.HTTPError as e:
        return e.code == 404, ('missing' if e.code == 404 else 'HTTP ' + str(e.code))
    except Exception as e:
        return False, str(e)[:200]


INDEX_NAME = '_index.json'


def _index_key(cfg):
    return (cfg['prefix'] + '/' if cfg['prefix'] else '') + INDEX_NAME


def _read_index(cfg):
    raw, _ = _get(cfg, _index_key(cfg))
    if not raw:
        return {}
    try:
        rows = json.loads(raw)
        return rows if isinstance(rows, dict) else {}
    except ValueError:
        return {}


def _write_index(cfg, rows):
    try:
        _put(cfg, _index_key(cfg), json.dumps(rows, indent=1).encode('utf-8'), 'application/json')
    except Exception:
        pass


def _put(cfg, key, data, content_type):
    url, headers = _signed(cfg, 'PUT', key, data, content_type)
    request = urllib.request.Request(url, data=data, method='PUT', headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return True, response.status, None
    except urllib.error.HTTPError as e:
        detail = ''
        try:
            detail = e.read()[:300].decode('utf-8', 'replace')
        except Exception:
            pass
        return False, e.code, detail or str(e.reason)
    except Exception as e:
        return False, 0, str(e)[:300]


def _record(js_path, extra):
    try:
        row = json.loads(js_path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return
    row.setdefault('result', {})['backup'] = extra
    try:
        tmp = js_path.with_name(js_path.name + '.tmp')
        tmp.write_text(json.dumps(row, indent=2), encoding='utf-8')
        tmp.replace(js_path)
    except OSError:
        pass


def _result(js_path):
    try:
        return (json.loads(js_path.read_text(encoding='utf-8')) or {}).get('result') or {}
    except (OSError, ValueError):
        return {}


def backup_clip(data_dir, job_id, force=False):
    """Copy one finished clip (mp4 + srt) to the bucket. Returns True when a copy exists."""
    cfg = _cfg()
    if not cfg:
        return False
    data = Path(data_dir)
    mp4, js = data / (job_id + '.mp4'), data / (job_id + '.json')
    if not mp4.exists() or not js.exists():
        return False
    result = _result(js)
    if result.get('status') != 'done':
        return False
    if not force and (result.get('backup') or {}).get('key'):
        return True
    base = (cfg['prefix'] + '/' if cfg['prefix'] else '') + job_id
    size = mp4.stat().st_size
    rows = _read_index(cfg)
    used = sum(int((row or {}).get('bytes') or 0) for row in rows.values())
    if used + size > cfg['quota']:
        ERRORS[job_id] = ('Backup quota reached: ' + _gb(used) + ' of ' + _gb(cfg['quota'])
                          + ' used. Delete old clips from the bucket or raise BACKUP_S3_QUOTA_GB.')
        _record(js, {'error': ERRORS[job_id], 'provider': provider(), 'at': time.time()})
        return False
    try:
        ok, status, detail = _put(cfg, base + '.mp4', mp4.read_bytes(), _media_type('mp4'))
        if not ok:
            ERRORS[job_id] = ('HTTP ' + str(status) + ': ' + str(detail)) if status else str(detail)
            _record(js, {'error': ERRORS[job_id], 'provider': provider(), 'at': time.time()})
            return False
        srt = data / (job_id + '.srt')
        srt_key = None
        if srt.exists():
            if _put(cfg, base + '.srt', srt.read_bytes(), _media_type('srt'))[0]:
                srt_key = base + '.srt'

    except Exception as e:
        ERRORS[job_id] = str(e)[:300]
        _record(js, {'error': ERRORS[job_id], 'provider': provider(), 'at': time.time()})
        return False
    ERRORS.pop(job_id, None)
    _record(js, {'key': base + '.mp4', 'srt': srt_key, 'bucket': cfg['bucket'],
                 'provider': provider(), 'bytes': mp4.stat().st_size, 'at': time.time()})
    # uploaded after the record, so a restored clip still knows it lives in the bucket
    _put(cfg, base + '.json', js.read_bytes(), _media_type('json'))
    try:
        with _INDEX_LOCK:
            rows = _read_index(cfg) or rows
            rows[job_id] = {'title': (json.loads(js.read_text(encoding='utf-8')).get('settings') or {}).get('title') or '',
                            'bytes': mp4.stat().st_size, 'srt': bool(srt_key),
                            'duration': (result.get('meta') or {}).get('duration'), 'at': time.time()}
            _write_index(cfg, rows)
    except Exception:
        pass
    return True


def backup_async(data_dir, job_id):
    """Fire-and-forget copy right after a render, so the user never waits for the upload."""
    if not enabled():
        return
    def run():
        try:
            backup_clip(data_dir, job_id)
        except Exception as e:
            ERRORS[job_id] = str(e)[:300]
    threading.Thread(target=run, daemon=True).start()


def sweeper(data_dir, interval=1800):
    """Every half hour copy anything still missing off-site (older clips or failed uploads)."""
    if not enabled():
        return
    data = Path(data_dir)
    while True:
        try:
            for js in data.glob('*.json'):
                if js.name.endswith(_SKIP):
                    continue
                job_id = js.stem
                if not (data / (job_id + '.mp4')).exists():
                    continue
                result = _result(js)
                if result.get('status') != 'done' or (result.get('backup') or {}).get('key'):
                    continue
                try:
                    if time.time() - js.stat().st_mtime < 120:
                        continue    # just rendered; the export hook is already on it
                except OSError:
                    continue
                backup_clip(data, job_id)
        except Exception:
            pass
        try:
            prune(data)     # keep the free bucket under its quota while nobody is looking
        except Exception:
            pass
        time.sleep(interval)


def cloud_list(data_dir=None):
    """Every clip the bucket knows about, newest first, flagged when it is already on this server."""
    cfg = _cfg()
    if not cfg:
        return {'enabled': False, 'items': []}
    local = set()
    if data_dir:
        local = {p.stem for p in Path(data_dir).glob('*.mp4')}
    items = []
    for job_id, row in (_read_index(cfg) or {}).items():
        row = row or {}
        items.append({'id': job_id, 'title': row.get('title') or 'ClipCut clip',
                      'bytes': row.get('bytes') or 0, 'at': row.get('at') or 0,
                      'srt': bool(row.get('srt')), 'duration': row.get('duration'),
                      'local': job_id in local})
    items.sort(key=lambda i: i['at'], reverse=True)
    return {'enabled': True, 'provider': provider(), 'bucket': cfg['bucket'], 'items': items}


def restore(data_dir, job_id):
    """Download one clip (mp4 + srt + json) from the bucket back into the data folder."""
    cfg = _cfg()
    if not cfg:
        raise ValueError('Cloud backup is not configured, so there is nothing to restore.')
    job_id = ''.join(c for c in str(job_id) if c.isalnum())
    if not job_id:
        raise ValueError('Unknown clip.')
    base = (cfg['prefix'] + '/' if cfg['prefix'] else '') + job_id
    data = Path(data_dir)
    data.mkdir(parents=True, exist_ok=True)
    tmp = data / (job_id + '.mp4.restore')
    ok, detail = _download(cfg, base + '.mp4', tmp)
    if not ok:
        tmp.unlink(missing_ok=True)
        raise ValueError('That clip is not in the bucket any more.' if detail == 'missing' else 'Restore failed: ' + str(detail))
    size = tmp.stat().st_size
    if not size:
        tmp.unlink(missing_ok=True)
        raise ValueError('The bucket copy is empty, try another clip.')
    tmp.replace(data / (job_id + '.mp4'))
    restored = ['mp4']
    for ext in ('srt', 'json'):
        raw, _ = _get(cfg, base + '.' + ext)
        if raw:
            (data / (job_id + '.' + ext)).write_bytes(raw)
            restored.append(ext)
    if 'json' not in restored:
        (data / (job_id + '.json')).write_text(json.dumps({
            'source': 'restored from ' + str(provider()), 'settings': {'title': 'Restored ' + job_id, 'layout': 'stack'},
            'result': {'status': 'done', 'meta': {}, 'restored': {'at': time.time(), 'key': base + '.mp4'}}}, indent=2), encoding='utf-8')
        restored.append('json')
    return {'ok': True, 'id': job_id, 'restored': restored, 'bytes': size}


def retry_failed(data_dir):
    """Send every finished clip whose copy is missing or failed again, in the background."""
    cfg = _cfg()
    if not cfg:
        return {'ok': False, 'queued': 0, 'reason': 'Cloud backup is not configured, so there is nowhere to retry to.'}
    data = Path(data_dir)
    job_ids = []
    for js in data.glob('*.json'):
        if js.name.endswith(_SKIP) or not (data / (js.stem + '.mp4')).exists():
            continue
        result = _result(js)
        if result.get('status') != 'done' or (result.get('backup') or {}).get('key'):
            continue
        job_ids.append(js.stem)
    if not job_ids:
        return {'ok': True, 'queued': 0, 'reason': 'Every clip already has a copy in the bucket.'}

    def run():
        for job_id in job_ids:
            try:
                backup_clip(data, job_id, force=True)
            except Exception as e:
                ERRORS[job_id] = str(e)[:300]

    threading.Thread(target=run, daemon=True).start()
    return {'ok': True, 'queued': len(job_ids)}


def _keep_days():
    try:
        return max(0.0, float(os.environ.get('BACKUP_S3_KEEP_DAYS') or 30))
    except ValueError:
        return 30.0


def prune(data_dir=None, days=None, target=0.85, dry_run=False):
    """Delete the oldest off-site copies so the free bucket never fills up.

    A copy goes when it is older than BACKUP_S3_KEEP_DAYS (default 30 days), or when the
    bucket is already past `target` of its quota (oldest first, never the last remaining
    clip). Local clips are untouched: only the bucket objects and their index rows.
    """
    cfg = _cfg()
    if not cfg:
        return {'ok': False, 'removed': 0, 'reason': 'cloud backup is off'}
    days = _keep_days() if days is None else max(0.0, float(days))
    removed = []
    with _INDEX_LOCK:
        rows = _read_index(cfg)
        used = sum(max(0, int((row or {}).get('bytes') or 0)) for row in rows.values())
        now = time.time()
        for job_id, row in sorted(rows.items(), key=lambda kv: float((kv[1] or {}).get('at') or 0)):
            row = row or {}
            at, size = float(row.get('at') or 0), max(0, int(row.get('bytes') or 0))
            too_old = bool(days) and bool(at) and (now - at) > days * 86400
            too_big = used > cfg['quota'] * target and len(rows) > 1
            if not (too_old or too_big):
                continue
            base = (cfg['prefix'] + '/' if cfg['prefix'] else '') + job_id
            if not dry_run:
                ok, error = _delete(cfg, base + '.mp4')
                if not ok:
                    ERRORS[job_id] = 'prune failed: ' + str(error)
                    continue        # keep the row, so the next sweep can try again
                _delete(cfg, base + '.srt')
                _delete(cfg, base + '.json')
            rows.pop(job_id, None)
            used = max(0, used - size)
            removed.append(job_id)
        if removed and not dry_run:
            _write_index(cfg, rows)
    return {'ok': True, 'removed': len(removed), 'ids': removed[:100], 'days': days,
            'used_bytes': used}


def _gb(size):
    return ('%.2f GB' % (size / 1024 ** 3)) if size >= 1024 ** 3 else ('%.0f MB' % (size / 1024 ** 2))


def quota(data_dir=None):
    """How much of the free bucket the current index accounts for."""
    cfg = _cfg()
    if not cfg:
        return {'enabled': False}
    rows = _read_index(cfg)
    used = sum(int((row or {}).get('bytes') or 0) for row in rows.values())
    return {'enabled': True, 'quota_bytes': int(cfg['quota']), 'used_bytes': used,
            'used_pct': round(100 * used / cfg['quota'], 1) if cfg['quota'] else 0,
            'full': used >= cfg['quota']}


def status(data_dir):
    cfg = _cfg()
    info = {'enabled': bool(cfg), 'provider': provider() if cfg else None,
            'uploaded': 0, 'pending': 0, 'failed': 0, 'last_error': None}
    if not cfg:
        return info
    try:
        q = quota()
        info.update({'quota_gb': round(cfg['quota'] / 1024 ** 3, 2),
                     'used_gb': round(q['used_bytes'] / 1024 ** 3, 2),
                     'used_pct': q['used_pct'], 'quota_full': q['full'],
                     'keep_days': _keep_days()})
    except Exception:
        pass
    data = Path(data_dir)
    for js in data.glob('*.json'):
        if js.name.endswith(_SKIP):
            continue
        result = _result(js)
        if result.get('status') != 'done':
            continue
        backup = result.get('backup') or {}
        if backup.get('key'):
            info['uploaded'] += 1
        elif backup.get('error'):
            info['failed'] += 1
            info['last_error'] = str(backup['error'])[:200]
        elif (data / (js.stem + '.mp4')).exists():
            info['pending'] += 1
    return info
