"""Smoke tests for the off-site backup path (standard library only, no network).

Run with: python -m pytest -q tests
"""
import json
import pathlib
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import cloudbackup  # noqa: E402


class Store:
    def __init__(self):
        self.objects = {}
        self.deny = False


@pytest.fixture()
def bucket(monkeypatch):
    store = Store()

    class Handler(BaseHTTPRequestHandler):
        def do_PUT(self):
            size = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(size)
            if store.deny:
                self.send_response(403)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            store.objects[self.path] = body
            self.send_response(200)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            body = store.objects.get(self.path)
            if body is None:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_DELETE(self):
            if store.deny:
                self.send_response(403)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            existed = store.objects.pop(self.path, None) is not None
            self.send_response(204 if existed else 404)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for key, value in {
        "BACKUP_S3_ENDPOINT": "http://127.0.0.1:%d" % server.server_address[1],
        "BACKUP_S3_REGION": "us-east-005",
        "BACKUP_S3_BUCKET": "bucket",
        "BACKUP_S3_KEY_ID": "key",
        "BACKUP_S3_SECRET": "secret",
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("BACKUP_S3_QUOTA_GB", raising=False)
    yield store
    server.shutdown()


def make_clip(folder, job="clip1", payload=b"VIDEO"):
    (folder / (job + ".mp4")).write_bytes(payload)
    (folder / (job + ".srt")).write_text("1\n00:00:00,000 --> 00:00:01,000\nhi\n", encoding="utf-8")
    (folder / (job + ".json")).write_text(json.dumps({
        "settings": {"title": "Clip " + job, "layout": "blur"},
        "result": {"status": "done", "meta": {"duration": 3.0}}}), encoding="utf-8")


def test_backup_uploads_clip_srt_json_and_index(tmp_path, bucket):
    make_clip(tmp_path)
    assert cloudbackup.backup_clip(tmp_path, "clip1") is True
    assert set(bucket.objects) == {"/bucket/clipcut/clip1.mp4", "/bucket/clipcut/clip1.srt",
                                   "/bucket/clipcut/clip1.json", "/bucket/clipcut/_index.json"}
    index = json.loads(bucket.objects["/bucket/clipcut/_index.json"])
    assert index["clip1"]["title"] == "Clip clip1"
    assert cloudbackup.status(tmp_path)["uploaded"] == 1
    # a second call must not upload again
    before = len(bucket.objects)
    assert cloudbackup.backup_clip(tmp_path, "clip1") is True
    assert len(bucket.objects) == before


def test_quota_guard_stops_the_upload(tmp_path, bucket, monkeypatch):
    monkeypatch.setenv("BACKUP_S3_QUOTA_GB", "0.1")   # ~107 MB
    make_clip(tmp_path, "big", payload=b"x" * 4096)
    # fill the bucket index up to the quota first
    rows = {"old": {"title": "old", "bytes": 107 * 1024 * 1024}}
    bucket.objects["/bucket/clipcut/_index.json"] = json.dumps(rows).encode()
    assert cloudbackup.backup_clip(tmp_path, "big") is False
    assert "/bucket/clipcut/big.mp4" not in bucket.objects
    status = cloudbackup.status(tmp_path)
    assert status["failed"] == 1
    assert "quota" in (status["last_error"] or "").lower()
    assert status["quota_full"] is True


def test_failure_is_recorded_and_retry_sends_again(tmp_path, bucket, monkeypatch):
    make_clip(tmp_path, "a")
    make_clip(tmp_path, "b")
    bucket.deny = True
    assert cloudbackup.backup_clip(tmp_path, "a") is False
    status = cloudbackup.status(tmp_path)
    assert status["failed"] == 1 and "403" in status["last_error"]
    bucket.deny = False
    queued = cloudbackup.retry_failed(tmp_path)
    assert queued["ok"] is True and queued["queued"] == 2
    for _ in range(100):
        if cloudbackup.status(tmp_path)["uploaded"] >= 2:
            break
        time.sleep(0.05)
    assert cloudbackup.status(tmp_path)["uploaded"] == 2
    assert cloudbackup.retry_failed(tmp_path)["queued"] == 0


def test_restore_brings_the_clip_back(tmp_path, bucket):
    make_clip(tmp_path, "clip9", payload=b"REAL-BYTES" * 100)
    assert cloudbackup.backup_clip(tmp_path, "clip9") is True
    for ext in ("mp4", "srt", "json"):
        (tmp_path / ("clip9." + ext)).unlink()
    assert cloudbackup.cloud_list(tmp_path)["items"][0]["local"] is False
    result = cloudbackup.restore(tmp_path, "clip9")
    assert result["ok"] is True and result["restored"] == ["mp4", "srt", "json"]
    assert (tmp_path / "clip9.mp4").read_bytes() == b"REAL-BYTES" * 100
    assert cloudbackup.cloud_list(tmp_path)["items"][0]["local"] is True


def test_restore_of_a_missing_clip_is_a_clear_error(tmp_path, bucket):
    with pytest.raises(ValueError):
        cloudbackup.restore(tmp_path, "nope")
    bucket.objects["/bucket/clipcut/empty.mp4"] = b""
    with pytest.raises(ValueError):
        cloudbackup.restore(tmp_path, "empty")
    assert not (tmp_path / "empty.mp4").exists()


def test_prune_removes_copies_past_the_keep_window(tmp_path, bucket, monkeypatch):
    monkeypatch.setenv("BACKUP_S3_KEEP_DAYS", "10")
    now = time.time()
    old, fresh = now - 40 * 86400, now - 60
    make_clip(tmp_path, "old")
    make_clip(tmp_path, "fresh")
    bucket.objects["/bucket/clipcut/_index.json"] = json.dumps({
        "old": {"title": "old", "bytes": 10, "at": old},
        "fresh": {"title": "fresh", "bytes": 10, "at": fresh}}).encode()
    for name in ("old.mp4", "old.srt", "old.json", "fresh.mp4", "fresh.srt", "fresh.json"):
        bucket.objects["/bucket/clipcut/" + name] = b"x"
    result = cloudbackup.prune(tmp_path)
    assert result["ok"] is True and result["ids"] == ["old"]
    assert not [k for k in bucket.objects if k.startswith("/bucket/clipcut/old.")]
    assert "/bucket/clipcut/fresh.mp4" in bucket.objects
    assert (tmp_path / "old.mp4").exists()      # the local clip is never deleted
    assert list(json.loads(bucket.objects["/bucket/clipcut/_index.json"])) == ["fresh"]


def test_prune_only_runs_when_the_bucket_is_nearly_full(tmp_path, bucket, monkeypatch):
    now = time.time()
    monkeypatch.setenv("BACKUP_S3_KEEP_DAYS", "30")
    rows = {"a": {"bytes": int(0.5 * 1024 ** 3), "at": now - 3000},
            "b": {"bytes": int(0.5 * 1024 ** 3), "at": now - 2000}}
    bucket.objects["/bucket/clipcut/_index.json"] = json.dumps(rows).encode()
    for job in rows:
        bucket.objects["/bucket/clipcut/%s.mp4" % job] = b"x"
    assert cloudbackup.prune(tmp_path)["removed"] == 0        # ~11% of a 9 GB bucket
    assert cloudbackup.prune(tmp_path, target=0.05)["ids"] == ["a"]   # only the oldest goes
    assert "/bucket/clipcut/b.mp4" in bucket.objects


def test_prune_keeps_a_row_whose_delete_failed(tmp_path, bucket):
    now = time.time()
    bucket.objects["/bucket/clipcut/_index.json"] = json.dumps(
        {"a": {"bytes": 10, "at": now - 90 * 86400}}).encode()
    bucket.objects["/bucket/clipcut/a.mp4"] = b"x"
    bucket.deny = True
    assert cloudbackup.prune(tmp_path)["removed"] == 0
    assert "a" in json.loads(bucket.objects["/bucket/clipcut/_index.json"])


def test_prune_without_config_says_so(tmp_path, monkeypatch):
    for key in ("BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_KEY_ID", "BACKUP_S3_SECRET"):
        monkeypatch.delenv(key, raising=False)
    assert cloudbackup.prune(tmp_path) == {"ok": False, "removed": 0, "reason": "cloud backup is off"}


def test_everything_is_a_no_op_without_config(tmp_path, monkeypatch):
    for key in ("BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_KEY_ID", "BACKUP_S3_SECRET"):
        monkeypatch.delenv(key, raising=False)
    make_clip(tmp_path)
    assert cloudbackup.enabled() is False
    assert cloudbackup.backup_clip(tmp_path, "clip1") is False
    assert cloudbackup.status(tmp_path)["enabled"] is False
    assert cloudbackup.cloud_list(tmp_path) == {"enabled": False, "items": []}
    assert cloudbackup.retry_failed(tmp_path)["ok"] is False
