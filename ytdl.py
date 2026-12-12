"""One place for every YouTube / yt-dlp call, so a "Sign in to confirm you're not a bot" block does not stop people.

What it does
1. Keeps yt-dlp fresh (YouTube changes often; an old yt-dlp is the most common reason downloads fail). Checked at most once a day.
2. Wraps yt-dlp in YDL, a drop-in for yt_dlp.YoutubeDL. When YouTube answers with the bot check (or a 403/429), it retries with
   other settings instead of failing: your own cookies (only if you set them up), then other YouTube player clients.
3. If everything is blocked it raises ONE short, readable message that says what to do (upload the MP4, use your browser login).

Optional cookies (never read unless you ask for them):
  CLIPCUT_COOKIES_BROWSER=chrome|edge|firefox|brave   use the login of that browser on this computer
  CLIPCUT_COOKIES_FILE=path\\to\\cookies.txt          a Netscape cookies.txt exported from your browser
  data/youtube_cookies.txt                                 same file, picked up automatically if it exists
  data/ytdl.json                                           {"cookies_browser": "chrome"} instead of environment variables
Set CLIPCUT_NO_AUTOUPDATE=1 to turn off the daily yt-dlp update.
"""
from pathlib import Path
import json, os, subprocess, sys, time

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('CLIPCUT_DATA_DIR', str(ROOT / 'data')))
UPDATE_EVERY = 24 * 3600

def update_ytdlp(force=False):
    """pip-upgrade yt-dlp (with its YouTube helper extras) at most once a day. Silent and offline-safe."""
    if os.environ.get('CLIPCUT_NO_AUTOUPDATE') == '1' and not force:
        return False
    stamp = DATA / '.ytdlp_checked'
    try:
        if not force and time.time() - stamp.stat().st_mtime < UPDATE_EVERY:
            return False
    except OSError:
        pass
    ok = False
    try:
        r = subprocess.run([sys.executable, '-m', 'pip', 'install', '-U', 'yt-dlp[default]', '--quiet',
                            '--disable-pip-version-check', '--retries', '0', '--timeout', '8'],
                           capture_output=True, timeout=120)
        ok = r.returncode == 0
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        stamp.write_text(time.strftime('%Y-%m-%d %H:%M:%S') + (' ok' if ok else ' failed'), encoding='utf-8')
    except OSError:
        pass
    return ok

update_ytdlp()          # must run before yt_dlp is imported so the new version is the one that loads
import yt_dlp

BLOCK_MARKERS = ('not a bot', 'sign in to confirm', 'cookies-from-browser', 'http error 403', 'http error 429', 'too many requests')
RETRY_MARKERS = ('failed to extract any player response', 'unable to extract initial data', 'unable to extract player')

def is_blocked(error):
    text = str(error).lower()
    return any(m in text for m in BLOCK_MARKERS)

def _should_retry(error):
    text = str(error).lower()
    return any(m in text for m in BLOCK_MARKERS) or any(m in text for m in RETRY_MARKERS)

def _config():
    saved = {}
    try:
        saved = json.loads((DATA / 'ytdl.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        pass
    browser = (os.environ.get('CLIPCUT_COOKIES_BROWSER') or saved.get('cookies_browser') or '').strip().lower()
    cookie_file = os.environ.get('CLIPCUT_COOKIES_FILE') or saved.get('cookies_file') or str(DATA / 'youtube_cookies.txt')
    proxy = (os.environ.get('CLIPCUT_PROXY') or saved.get('proxy') or '').strip()
    po_token = (os.environ.get('CLIPCUT_PO_TOKEN') or saved.get('po_token') or '').strip()
    return browser, cookie_file, proxy, po_token

def js_runtimes():
    """YouTube needs a JavaScript runtime to unlock every video quality. yt-dlp only looks for Deno by default; also allow Node."""
    import shutil
    found = {}
    for name in ('deno', 'node'):
        if shutil.which(name):
            found[name] = {}
    return found


def normalize_cookies_to_netscape(raw):
    """Return Netscape cookies.txt text, auto-converting JSON browser cookie exports."""
    text = str(raw or '').strip()
    if not text:
        raise ValueError('No cookies provided.')
    if text[0] in ('[', '{'):
        try:
            data = json.loads(text)
        except ValueError as exc:
            raise ValueError('Invalid JSON cookies format.') from exc
        if isinstance(data, dict):
            data = data.get('cookies') or []
        if not isinstance(data, list) or not data:
            raise ValueError('JSON cookie export contained no cookies.')
        lines = ['# Netscape HTTP Cookie File']
        for c in data:
            if not isinstance(c, dict):
                continue
            domain = str(c.get('domain') or '').strip()
            name = str(c.get('name') or '').strip()
            val = str(c.get('value') or '').replace('\r', '').replace('\n', '')
            if not domain or not name:
                continue
            inc_sub = 'TRUE' if (domain.startswith('.') or c.get('includeSubdomains')) else 'FALSE'
            path = str(c.get('path') or '/')
            secure = 'TRUE' if c.get('secure') else 'FALSE'
            try:
                exp = str(max(0, int(float(c.get('expirationDate') or c.get('expires') or 0))))
            except (TypeError, ValueError):
                exp = '0'
            lines.append('\t'.join((domain, inc_sub, path, secure, exp, name, val)))
        if len(lines) <= 1:
            raise ValueError('JSON cookie export had no valid cookies.')
        return '\n'.join(lines) + '\n'
    out = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith('#'):
            out.append(s)
        elif len(line.split('\t')) >= 7:
            out.append(line.rstrip('\r\n'))
    if not out or all(l.startswith('#') for l in out):
        raise ValueError('Cookies file must be Netscape format (7 tab-separated columns) or JSON export.')
    if not out[0].startswith('# Netscape HTTP Cookie File') and not out[0].startswith('# HTTP Cookie File'):
        out.insert(0, '# Netscape HTTP Cookie File')
    return '\n'.join(out) + '\n'


def _valid_cookie_file(path_str):
    p = Path(path_str)
    if not p.is_file():
        return False
    try:
        raw = p.read_text(encoding='utf-8', errors='replace').strip()
    except OSError:
        return False
    if not raw:
        return False
    if raw[0] in ('[', '{') or not (raw.startswith('# Netscape') or raw.startswith('# HTTP Cookie File')):
        try:
            normalized = normalize_cookies_to_netscape(raw)
            p.write_text(normalized, encoding='utf-8')
            return True
        except ValueError:
            return False
    return True


def variants(base):
    """Option sets to try, best first. Each entry is (options, is_default)."""
    base = dict(base)
    fast_mode = bool(base.pop('cloud_fast', False))
    if fast_mode:
        base['retries'] = 0
        base['fragment_retries'] = 0
        base['extractor_retries'] = 0
        base['socket_timeout'] = min(int(base.get('socket_timeout') or 8), 8)
    runtimes = js_runtimes()
    if runtimes and 'js_runtimes' not in base:
        base = {**base, 'js_runtimes': runtimes}
    browser, cookie_file, proxy, po_token = _config()
    out = []
    if _valid_cookie_file(cookie_file):
        _o = {**base, 'cookiefile': cookie_file}
        if proxy: _o['proxy'] = proxy
        out.append((_o, False))
    if browser:
        _o = {**base, 'cookiesfrombrowser': (browser,)}
        if proxy: _o['proxy'] = proxy
        out.append((_o, False))
    _base = dict(base)
    if proxy: _base['proxy'] = proxy
    out.append((_base, True))
    client_list = (['tv', 'web_safari'],) if fast_mode else (['tv', 'web_safari'], ['android'], ['ios'], ['mweb'], ['android_vr'], ['web_embedded'])
    for clients in client_list:
        _o = {**base, 'extractor_args': {'youtube': {'player_client': clients}}}
        if proxy: _o['proxy'] = proxy
        if po_token: _o['extractor_args']['youtube']['po_token'] = po_token
        out.append((_o, False))
    return out

GUIDE = ("YouTube blocked this download (its bot check). This happens on shared, mobile-data or VPN internet. Fix, easiest first: "
         "1) Click Upload video and upload the MP4 instead (always works). "
         "2) Sign in to YouTube in Chrome, then set CLIPCUT_COOKIES_BROWSER=chrome (Edge or Firefox also work) and restart "
         "(see README: YouTube bot check). "
         "3) Try another network (home Wi-Fi, VPN off). "
         "The tool already updated its downloader and tried several other YouTube modes.")

class YDL:
    """Drop-in for yt_dlp.YoutubeDL: supports `with YDL(opts) as y: y.extract_info(...)` and `y.download([...])`."""
    def __init__(self, opts=None):
        self.opts = dict(opts or {})

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def _run(self, fn):
        blocked = False
        first = None
        for options, is_default in variants(self.opts):
            try:
                with yt_dlp.YoutubeDL(options) as y:
                    return fn(y)
            except Exception as e:      # noqa: BLE001 - yt-dlp raises several error types
                first = first or e
                if is_blocked(e):
                    blocked = True
                    continue
                if _should_retry(e):
                    continue
                if not is_default:      # cookies unreadable, client unsupported, ...: just try the next way
                    continue
                raise
        if blocked:
            raise RuntimeError(GUIDE) from first
        raise first

    def extract_info(self, url, download=True, **kw):
        return self._run(lambda y: y.extract_info(url, download=download, **kw))

    def download(self, urls):
        return self._run(lambda y: y.download(urls))
