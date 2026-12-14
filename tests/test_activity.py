import unittest
from datetime import date
from network_store import NetworkStore
from test_network_store import scan, peer


class ActivityTests(unittest.TestCase):
    def setUp(self):
        self.store = NetworkStore()
        self.addCleanup(self.store.close)
        self.first = self.store.record_scan(scan(peer(), at='2026-12-08T16:00:00Z'))
        self.key = self.first['networkId']

    def test_range_missing_dates_and_last_observation(self):
        self.store.record_scan(scan(peer(), at='2026-12-14T01:00:00+00:00'))
        end = self.store.record_scan(scan(at='2026-12-14T02:00:00+00:00'))
        board = self.store.activity(self.key, 7, date(2026, 12, 14))
        self.assertEqual(len(board['days']), 7)
        self.assertEqual(board['days'][3]['devices'], None)
        self.assertEqual(board['days'][-1], {'date':'2026-12-14','devices':1,'scans':2,'changes':1,'scanId':end['scanId']})
        self.assertEqual(len(self.store.activity(self.key, 30)['days']), 30)
        with self.assertRaises(KeyError):
            self.store.activity('a'*32, 30)
        with self.assertRaises(ValueError):
            self.store.activity(self.key, 8)

    def test_preview_backup_integrity_shape_counts_and_input_bounds(self):
        import sqlite3, tempfile
        from pathlib import Path

        handle=tempfile.NamedTemporaryFile(suffix='.db',delete=False)
        handle.close(); target=Path(handle.name)
        try:
            copy=sqlite3.connect(str(target))
            self.store.backup_to(copy);copy.close()
            good=target.read_bytes()
        finally: target.unlink(missing_ok=True)
        checked=self.store.preview_backup(good)
        self.assertEqual(checked['integrity'],'ok')
        self.assertEqual(checked['networks'],1)
        for bad in [b'no database'+b' '*150,good[:100], good+b'x'*32]:
            with self.assertRaises(ValueError): self.store.preview_backup(bad)
        for bad in [b'tiny',b'x'*1024]:
            with self.assertRaises(ValueError): self.store.preview_backup(bad,256)
        with self.assertRaises(ValueError): self.store.preview_backup('x'*150)
        # The uploaded file always stays read-only and temporary material is removed.
        self.assertEqual(self.store.list_networks()[0]['id'],self.key)

    def test_page_has_stable_cursor_and_network_scope(self):
        first = self.store.device_page(self.key, 1)
        self.assertEqual(first['total'], 2)
        self.assertEqual(len(first['devices']), 1)
        last = self.store.device_page(self.key, 1, first['after'])
        self.assertIsNone(last['after'])
        self.assertNotEqual(first['devices'][0]['deviceKey'],last['devices'][0]['deviceKey'])
        self.assertEqual(self.store.device_page('b'*32, 10)['devices'], [])
        for limit in (0, 201, -1):
            with self.assertRaises(ValueError):
                self.store.device_page(self.key, limit)
