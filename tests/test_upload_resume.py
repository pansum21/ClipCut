"""A dropped connection must not throw away an upload: the same id + offset continues it."""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from _compat import client_for  # noqa: E402


class UploadResume(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        os.environ['CLIPCUT_DATA_DIR'] = cls.tmp.name
        os.environ['CLIPCUT_RESUME'] = '0'
        import importlib
        import app as A
        importlib.reload(A)
        cls.A = A
        cls.c = client_for(A.app, ('127.0.0.1', 50100))

    @classmethod
    def tearDownClass(cls):
        for key in ('CLIPCUT_DATA_DIR', 'CLIPCUT_RESUME'):
            os.environ.pop(key, None)
        cls.tmp.cleanup()

    def test_state_of_an_unknown_upload_is_zero_bytes(self):
        self.assertEqual(self.c.get('/upload/state/nosuchupload').json()['bytes'], 0)

    def test_a_wrong_offset_is_refused_with_the_real_one(self):
        r = self.c.post('/upload/stream?id=resumeabc&offset=500', content=b'abc',
                        headers={'Content-Type': 'application/octet-stream'})
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()['detail']['offset'], 0)
        self.assertEqual(r.json()['detail']['id'], 'resumeabc')

    def test_the_second_half_appends_to_the_first(self):
        first = self.c.post('/upload/stream?id=resumexyz&offset=0&total=16', content=b'0123456789',
                            headers={'Content-Type': 'application/octet-stream'})
        self.assertEqual(first.status_code, 200)
        self.assertTrue(first.json()['partial'])       # only part of the file so far
        self.assertEqual(self.c.get('/upload/state/resumexyz').json()['bytes'], 10)
        second = self.c.post('/upload/stream?id=resumexyz&offset=10&total=16', content=b'abcdef',
                             headers={'Content-Type': 'application/octet-stream'})
        self.assertEqual(second.status_code, 400)       # the whole file arrived but is not a video
        self.assertEqual(self.c.get('/upload/state/resumexyz').json()['bytes'], 0)   # junk removed

    def test_ids_are_reduced_to_letters_and_digits(self):
        self.assertEqual(self.c.get('/upload/state/abc.def').json()['id'], 'abcdef')
        self.assertEqual(self.c.get('/upload/state/abc%20def').json()['id'], 'abcdef')


if __name__ == '__main__':
    unittest.main()
