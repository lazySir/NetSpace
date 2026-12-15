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

    def test_adjacent_periods_preserve_missing_days_zero_changes_and_latest_local_snapshot(self):
        # Naive timestamps mean wall-clock time on the host, in every test timezone.
        self.store.record_scan(scan(peer(), at='2026-11-30T23:59:59'))
        self.store.record_scan(scan(peer(), at='2026-12-01T00:00:00'))
        self.store.record_scan(scan(at='2026-12-07T23:59:59'))
        self.store.record_scan(scan(peer(), at='2026-12-07T08:30:00'))
        self.store.record_scan(scan(at='2026-12-07T12:00:00', adapter_mac='02:11:22:33:44:55',
                                    gateway_mac='02:11:22:33:44:56'))
        self.store.record_scan(scan(at='2026-12-15T00:00:00'))
        data = self.store.activity(self.key, 7, date(2026, 12, 14))
        self.assertIn('previousDays', data)
        prev = data['previousDays']
        self.assertEqual(len(prev), 7)
        self.assertEqual(prev[0], dict(date='2026-12-01', devices=2, changes=0, scans=1))
        self.assertEqual(prev[1], dict(date='2026-12-02', devices=None, changes=0, scans=0))
        self.assertEqual(prev[-1], dict(date='2026-12-07', devices=1, changes=2, scans=2))
        self.assertEqual(sum(d['scans'] for d in data['days']), 1)
        self.assertEqual(data['days'][0]['date'], '2026-12-08')
        self.assertEqual(data['days'][-1]['date'], '2026-12-14')

    def test_previous_month_window_crosses_leap_day_without_inventing_records(self):
        data = self.store.activity(self.key, 30, date(2024, 3, 30))
        self.assertIn('previousDays', data)
        previous = data['previousDays']
        self.assertEqual(len(previous), 30)
        self.assertEqual((previous[0]['date'], previous[-1]['date']), ('2024-01-31', '2024-02-29'))
        self.assertEqual(data['days'][0]['date'], '2024-03-01')
        self.assertTrue(all(day['devices'] is None and not day['scans'] for day in previous + data['days']))

    def test_change_types_are_scoped_to_retained_snapshots_and_explain_pruned_events(self):
        from unittest.mock import patch
        end = date(2026, 12, 14)
        # Removal, then the same device returning at a new address, plus a new device.
        self.store.record_scan(scan(at='2026-12-10T11:00:00'))
        self.store.record_scan(scan(peer(ip='192.168.50.31'),
                                    peer(ip='192.168.50.41', mac='02:CC:00:00:00:03'), at='2026-12-11T10:00:00'))
        self.store.record_scan(scan(at='2026-12-01T11:00:00'))
        types = self.store.activity(self.key, 7, end).get('changeKinds')
        self.assertEqual(types, dict(new=1, returned=1, ip_changed=1, not_seen=1, other=0))
        with patch('network_store.EVENT_RETENTION', 1):
            self.store.record_scan(scan(peer(), at='2026-12-12T10:00:00'))
        partial = self.store.activity(self.key, 7, end)
        self.assertEqual(sum(d['changes'] for d in partial['days']), 6)
        self.assertEqual(partial['changeKinds'], dict(new=0, returned=0, ip_changed=1, not_seen=0, other=5))
        with patch('network_store.SNAPSHOT_RETENTION', 1):
            self.store.record_scan(scan(peer(), at='2026-12-13T10:00:00'))
        self.assertEqual(sum(self.store.activity(self.key, 7, end)['changeKinds'].values()), 0)

    def test_day_detail_scopes_all_retained_scans_and_preserves_notifications(self):
        self.store.record_scan(scan(at='2026-12-10T23:59:59'))
        first = self.store.record_scan(scan(peer(ip='192.168.50.31'), at='2026-12-11T00:00:00'))
        last = self.store.record_scan(scan(peer(ip='192.168.50.31'),
            peer(ip='192.168.50.42', mac='02:CC:00:00:00:03'), at='2026-12-11T23:59:59'))
        self.store.record_scan(scan(at='2026-12-12T00:00:00'))
        other = dict(adapter_mac='02:11:22:33:44:55', gateway_mac='02:11:22:33:44:56', at='2026-12-11T17:00:00')
        self.store.record_scan(scan(**other))
        self.store.record_scan(scan(peer(hostname='OTHER NETWORK'), **other))
        unread = self.store.unread_count(self.key)
        self.assertGreater(unread, 0)
        page = self.store.activity_day(self.key, '2026-12-11', limit=2)
        self.assertEqual((page['scans'], page['changes'], page['missing']), (2, 3, 0))
        self.assertEqual(page['kinds'], dict(returned=1, ip_changed=1, new=1, not_seen=0))
        self.assertEqual([e['scanId'] for e in page['events']], [last['scanId'], first['scanId']])
        self.assertEqual(page['nextBefore'], page['events'][-1]['id'])
        rest = self.store.activity_day(self.key, '2026-12-11', limit=2, before=page['nextBefore'])
        self.assertIsNone(rest['nextBefore'])
        self.assertEqual([e['kind'] for e in rest['events']], ['returned'])
        changed = self.store.activity_day(self.key, '2026-12-11', kind='ip_changed')
        self.assertEqual([e['previousIp'] for e in changed['events']], ['192.168.50.30'])
        self.assertEqual(changed['kinds'], page['kinds'])
        self.assertNotIn('OTHER NETWORK', str(page))
        self.assertEqual(unread, self.store.unread_count(self.key))

    def test_day_search_covers_old_addresses_and_names_beyond_the_first_page(self):
        day = '2026-12-11'
        self.store.record_scan(scan(peer(ip='192.168.50.45', hostname='TestTablet 100%'), at=day+'T08:00:00'))
        self.store.record_scan(scan(peer(ip='192.168.50.45'), *[
            peer('192.168.50.'+str(i), mac='02:AB:00:00:00:%02X' % i) for i in range(50,110)
        ], at=day+'T09:00:00'))
        first = self.store.activity_day(self.key, day)
        self.assertEqual(len(first['events']), 50)
        self.assertNotIn('ip_changed', [e['kind'] for e in first['events']])
        for query in ['192.168.50.30', '192.168.50.45', 'testtablet', '100%']:
            data = self.store.activity_day(self.key, day, search=query)
            self.assertEqual((data['matches'],data['changes'],data['missing']), (1,61,0))
            self.assertEqual(data['events'][0]['kind'], 'ip_changed')
        self.assertEqual(self.store.activity_day(self.key, day, kind='new', search='TestTablet')['matches'], 0)
        self.assertEqual(self.store.activity_day(self.key, day, search='_')['events'], [])
        for value in ['a'*121, 'a\x00b', None]:
            with self.assertRaises(ValueError):
                self.store.activity_day(self.key, day, search=value)

    def test_day_revision_changes_even_when_retention_keeps_identical_counts(self):
        from unittest.mock import patch
        day = '2026-12-11'
        def address(value):
            return scan(peer(ip='192.168.50.' + str(value)), at=day + 'T12:00:00')
        with patch('network_store.SNAPSHOT_RETENTION', 2):
            self.store.record_scan(address(40))
            first = self.store.record_scan(address(41))
            page = self.store.activity_day(self.key, day, limit=1)
            self.assertEqual(page['lastScanId'], first['scanId'])
            second = self.store.record_scan(address(42))
            older = self.store.activity_day(self.key, day, before=page['nextBefore'])
            self.assertEqual(older['lastScanId'], second['scanId'])
            self.assertEqual(older['matches'], page['matches'])
            self.assertEqual(older['scans'], page['scans'])
            self.assertNotEqual(older['lastScanId'], page['lastScanId'])
        self.assertIsNone(self.store.activity_day(self.key, '2026-12-10')['lastScanId'])

    def test_day_detail_handles_pruned_events_or_scans_and_quiet_days(self):
        from unittest.mock import patch
        self.store.record_scan(scan(peer(), at='2026-12-10T10:00:00'))
        quiet = self.store.activity_day(self.key, '2026-12-10')
        self.assertEqual((quiet['scans'],quiet['changes'],quiet['events']), (1,0,[]))
        self.assertEqual(self.store.activity_day(self.key, '2026-12-01')['scans'], 0)
        self.store.record_scan(scan(at='2026-12-11T08:00:00'))
        with patch('network_store.EVENT_RETENTION', 1):
            self.store.record_scan(scan(peer(ip='192.168.50.33'), at='2026-12-11T09:00:00'))
        detail = self.store.activity_day(self.key, '2026-12-11')
        self.assertEqual((detail['changes'], detail['missing'], len(detail['events'])), (3,2,1))
        with patch('network_store.SNAPSHOT_RETENTION', 1):
            self.store.record_scan(scan(at='2026-12-12T12:00:00'))
        detail = self.store.activity_day(self.key, '2026-12-11')
        self.assertEqual((detail['scans'], detail['events'], detail['missing']), (0,[],0))
        self.assertGreater(len(self.store.list_events(self.key)), 1)

    def test_day_detail_validates_every_argument_and_reuses_local_time_rules(self):
        from datetime import datetime, timedelta
        stamp = '2026-12-10T17:00:00+00:00'
        self.store.record_scan(scan(at=stamp))
        local_day = datetime.fromisoformat(stamp).astimezone().date().isoformat()
        self.assertEqual(self.store.activity_day(self.key, local_day)['changes'], 1)
        for day in ('', '2026-02-29', '20261211', '2026-1-01', None, (date.today()+timedelta(days=1)).isoformat()):
            with self.assertRaises(ValueError):
                self.store.activity_day(self.key, day)
        for args in [dict(limit=0),dict(limit=True),dict(limit=201),dict(before=-1),dict(before=2**63),
                     dict(before=False),dict(kind='unknown'),dict(kind='')]:
            with self.assertRaises(ValueError):
                self.store.activity_day(self.key, local_day, **args)
        with self.assertRaises(KeyError):
            self.store.activity_day('b'*32, local_day)
        with self.assertRaises(ValueError):
            self.store.activity_day(None, local_day)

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
