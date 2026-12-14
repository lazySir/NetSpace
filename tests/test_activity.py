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
