import os
import tempfile
import unittest

import importlib


class SmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        os.environ['CLIPCUT_DATA_DIR'] = cls.tmp.name
        os.environ['CLIPCUT_LAN'] = '1'
        import app as A
        importlib.reload(A)
        cls.A = A

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_app_imports(self):
        self.assertTrue(hasattr(self.A, 'app'))

    def test_live_session_imports(self):
        import live_session as L
        self.assertTrue(hasattr(L, 'LiveSession'))
        self.assertTrue(hasattr(L, 'is_spike'))

    def test_autopost_imports(self):
        import autopost
        self.assertTrue(hasattr(autopost, 'AutoPostManager'))

    def test_health_route(self):
        from fastapi.testclient import TestClient
        c = TestClient(self.A.app)
        r = c.get('/')
        self.assertIn(r.status_code, (200, 307, 403, 404))

    def test_webmaster_and_trimmer_routes(self):
        from unittest import mock
        from fastapi.testclient import TestClient
        with mock.patch.dict(os.environ, {'CLIPCUT_CLOUD': '1', 'CLIPCUT_LAN': '0'}):
            c = TestClient(self.A.app)
            for path in ('/robots.txt', '/sitemap.xml', '/ads.txt', '/llms.txt', '/site.webmanifest', '/humans.txt', '/.well-known/security.txt', '/link-downloader', '/video-trimmer'):
                resp = c.get(path)
                self.assertEqual(resp.status_code, 200, f'Expected 200 for {path}, got {resp.status_code}')
            bad = c.post('/downloader/start', json={'url': '', 'start': 10, 'end': 5})
            self.assertEqual(bad.status_code, 400)

    def test_media_head_and_cloud_fast_info(self):
        from pathlib import Path
        from unittest import mock
        from fastapi.testclient import TestClient
        with mock.patch.dict(os.environ, {'CLIPCUT_CLOUD': '1', 'CLIPCUT_LAN': '0'}):
            c = TestClient(self.A.app)
            sample = Path(os.environ['CLIPCUT_DATA_DIR']) / 'headtest123.mp4'
            sample.write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'0' * 128)
            self.assertEqual(c.head('/media/headtest123').status_code, 200)
            self.assertEqual(c.head('/media/missing999').status_code, 404)
            sample.unlink(missing_ok=True)
            with mock.patch.object(self.A, '_youtube_fast_info', return_value={'ok': True, 'title': 'Fast YT', 'url': 'https://youtu.be/8KcV96G4kOA'}):
                resp = c.post('/downloader/info', json={'url': 'https://youtu.be/8KcV96G4kOA'})
                self.assertEqual(resp.status_code, 200)
                self.assertEqual(resp.json()['title'], 'Fast YT')

    def test_trimmer_uses_fast_stream_copy(self):
        import time
        from pathlib import Path
        from unittest import mock
        from fastapi.testclient import TestClient
        data_dir = Path(os.environ['CLIPCUT_DATA_DIR'])
        src = data_dir / 'trimsrc1.mp4'
        src.write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'1' * 2048)
        cmds = []

        def fake_run(cmd, **kw):
            cmds.append(cmd)
            out_path = Path(cmd[-1])
            out_path.write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'2' * 2048)
            return mock.Mock(returncode=0, stderr='')

        with mock.patch.dict(os.environ, {'CLIPCUT_CLOUD': '1', 'CLIPCUT_LAN': '0'}), \
             mock.patch.object(self.A.subprocess, 'run', side_effect=fake_run):
            c = TestClient(self.A.app)
            r = c.post('/downloader/start', json={'source_id': 'trimsrc1', 'mode': 'video', 'start': 2, 'end': 12})
            self.assertEqual(r.status_code, 200)
            job = r.json()['job']
            for _ in range(30):
                st = c.get(f'/status/{job}').json()
                if st.get('status') in ('done', 'error'):
                    break
                time.sleep(0.05)
        src.unlink(missing_ok=True)
        self.assertEqual(st['status'], 'done')
        self.assertIn('-c', cmds[0])
        self.assertIn('copy', cmds[0])
        self.assertIn('-t', cmds[0])


if __name__ == '__main__':
    unittest.main()
