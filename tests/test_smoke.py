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


if __name__ == '__main__':
    unittest.main()
