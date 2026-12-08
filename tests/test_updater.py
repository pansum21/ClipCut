"""This build is managed locally: the update check reports the running version and the
in-app update never downloads or replaces files. These tests pin that contract down, so a
stray 'update available' banner or a surprise file write cannot come back unnoticed.
"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import updater


class UpdaterTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / 'app.py').write_text('old', encoding='utf-8')
        (self.root / 'data').mkdir()
        (self.root / 'data' / 'keep.txt').write_text('mine', encoding='utf-8')

    def tearDown(self):
        self.tmp.cleanup()

    def test_status_is_stable_and_never_offers_an_update(self):
        first = updater.status(self.root)
        second = updater.status(self.root, busy=True)
        self.assertEqual(first, second)
        self.assertFalse(first['available'])
        self.assertEqual(first['current'], first['latest'])
        self.assertEqual(first['stage'], '')

    def test_apply_touches_nothing(self):
        before = {p.name: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        for busy in (lambda: False, lambda: True):
            result = updater.apply(self.root, busy)
            self.assertTrue(result['ok'])
            self.assertIn('latest', result['message'].lower())
        after = {p.name: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        self.assertEqual(before, after)
        self.assertFalse((self.root / '.update-backup').exists())

    def test_restart_is_a_no_op(self):
        before = {p.name: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        updater.restart(self.root)
        after = {p.name: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        self.assertEqual(before, after)
        self.assertFalse((self.root / '.update-backup').exists())

    def test_a_fresh_install_reports_the_running_version(self):
        s = updater.status(self.root)
        self.assertEqual(s['current'], 'clipcut-v1.0.0')
        self.assertEqual(s['latest'], s['current'])
        self.assertFalse(s['available'])


if __name__ == '__main__':
    unittest.main()
