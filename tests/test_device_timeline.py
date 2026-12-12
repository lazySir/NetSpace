"""Single-device history is a local, scoped, read-only view of retained facts."""

import copy
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.parse
import urllib.request

import app
import network_store
from network_store import NetworkStore


def peer(ip='192.0.2.30', mac='02:CC:00:00:00:01', **changes):
    device = {'id': ip, 'ip': ip, 'mac': mac, 'hostname': '示例电脑（虚构）',
              'kind': 'device', 'status': 'resolved', 'evidence': ['arp']}
    device.update(changes)
    return device


def scan(*devices, **options):
    gateway = peer('192.0.2.1', options.get('gateway_mac', '02:AA:00:00:00:01'),
                   kind='gateway', hostname='示例网关（虚构）')
    return {'interface': {'id': '7', 'alias': '虚构测试网络', 'ip': '192.0.2.20',
                          'cidr': '192.0.2.0/24', 'gateway': '192.0.2.1',
                          'mac': '02:BB:00:00:00:01'},
            'devices': [gateway] + list(devices), 'links': [], 'warnings': [],
            'durationMs': 1, 'scannedAt': options.get('at', '2026-12-12T01:00:00Z')}


class DeviceTimelineStoreTests(unittest.TestCase):
    def setUp(self):
        self.store = NetworkStore()
        self.addCleanup(self.store.close)

    def identity(self, result, index=1):
        return result['networkId'], result['devices'][index]['deviceKey']

    def test_baseline_summary_has_no_invented_events_and_uses_current_profile(self):
        first = self.store.record_scan(scan(peer()))
        identity = self.identity(first)
        self.store.update_profile(*identity, changes={'alias': '我的测试电脑', 'notes': '本机备注'})
        timeline = self.store.get_device_timeline(*identity)
        self.assertEqual(timeline['events'], [])
        self.assertIsNone(timeline['nextBefore'])
        self.assertEqual(timeline['retention'], {'eventsPerNetwork': 2000, 'snapshotsPerNetwork': 500})
        saved = next(d for d in self.store.get_devices(identity[0]) if d['deviceKey'] == identity[1])
        self.assertEqual(timeline['device'], saved)
        self.assertEqual(timeline['device']['firstSeen'], first['scannedAt'])
        self.assertTrue(timeline['device']['present'])
        timeline['device']['profile']['notes'] = 'changed by caller'
        self.assertEqual(self.store.get_device_timeline(*identity)['device']['profile']['notes'], '本机备注')
        self.assertEqual(self.store.get_scan(first['scanId'])['devices'][1]['profile']['alias'], '')

    def test_all_changes_are_scoped_retained_facts_and_read_does_not_acknowledge(self):
        self.store.record_scan(scan())
        added = self.store.record_scan(scan(peer(), at='2026-12-12T01:01:00Z'))
        identity = self.identity(added)
        self.store.record_scan(scan(at='2026-12-12T01:02:00Z'))
        self.store.record_scan(scan(peer('192.0.2.80'), at='2026-12-12T01:03:00Z'))
        before = copy.deepcopy(self.store.list_events(identity[0]))
        unread = self.store.unread_count(identity[0])
        timeline = self.store.get_device_timeline(*identity)
        self.assertEqual([e['kind'] for e in timeline['events']],
                         ['ip_changed', 'returned', 'not_seen', 'new'])
        self.assertEqual(timeline['events'], before)
        self.assertEqual(timeline['events'][0]['previousIp'], '192.0.2.30')
        self.assertEqual(timeline['events'][0]['ip'], '192.0.2.80')
        self.assertEqual(timeline['device']['firstSeen'], added['scannedAt'])
        self.assertEqual(timeline['device']['lastSeen'], '2026-12-12T01:03:00Z')
        self.assertEqual(self.store.list_events(identity[0]), before)
        self.assertEqual(self.store.unread_count(identity[0]), unread)
        self.assertEqual(len(self.store.list_scans(identity[0])), 4)

    def test_network_and_stable_device_key_isolate_reused_ip_addresses(self):
        first = self.store.record_scan(scan(peer()))
        replacement = self.store.record_scan(scan(peer(mac='02:CC:00:00:00:02')))
        old_id, replacement_id = self.identity(first), self.identity(replacement)
        other = self.store.record_scan(scan(peer(), gateway_mac='02:AA:00:00:00:02'))
        self.store.record_scan(scan(gateway_mac='02:AA:00:00:00:02'))
        self.assertEqual([e['kind'] for e in self.store.get_device_timeline(*old_id)['events']], ['not_seen'])
        self.assertFalse(self.store.get_device_timeline(*old_id)['device']['present'])
        self.assertEqual([e['kind'] for e in self.store.get_device_timeline(*replacement_id)['events']], ['new'])
        other_id = self.identity(other)
        self.assertEqual([e['kind'] for e in self.store.get_device_timeline(*other_id)['events']], ['not_seen'])
        with self.assertRaises(KeyError):
            self.store.get_device_timeline(old_id[0], other_id[1])

    def test_cursor_pages_stay_stable_when_new_changes_arrive(self):
        self.store.record_scan(scan())
        first = self.store.record_scan(scan(peer()))
        identity = self.identity(first)
        for index in range(6):
            self.store.record_scan(scan(peer('192.0.2.' + str(40 + index))))
        expected = self.store.get_device_timeline(*identity)['events']
        page = self.store.get_device_timeline(*identity, limit=2)
        self.assertEqual(page['events'], expected[:2])
        self.assertEqual(page['nextBefore'], expected[1]['id'])
        self.store.record_scan(scan(peer('192.0.2.90')))
        collected = page['events'][:]
        while page['nextBefore'] is not None:
            page = self.store.get_device_timeline(*identity, limit=2, before=page['nextBefore'])
            collected.extend(page['events'])
        self.assertEqual(collected, expected)
        self.assertEqual(len({e['id'] for e in collected}), len(collected))
        self.assertEqual(self.store.get_device_timeline(*identity, before=1)['events'], [])

    def test_trimmed_events_do_not_erase_summary_and_restart_cleanup_is_consistent(self):
        with tempfile.TemporaryDirectory() as folder:
            path = str(Path(folder) / 'timeline.db')
            store = NetworkStore(path)
            try:
                store.record_scan(scan())
                first = store.record_scan(scan(peer()))
                identity = self.identity(first)
                store.update_profile(*identity, changes={'alias': '长期保留'})
                # Exercise the same retention path with a small bound, without generating thousands of peers.
                with mock.patch.multiple(network_store, EVENT_RETENTION=3, SNAPSHOT_RETENTION=2):
                    for index in range(5):
                        store.record_scan(scan(peer(), peer('192.0.2.' + str(50 + index),
                            '02:EE:00:00:00:{:02X}'.format(index + 1))))
                self.assertIsNone(store.get_scan(first['scanId']))
                self.assertEqual(store.get_device_timeline(*identity)['events'], [])
                store.close()
                store = NetworkStore(path)
                timeline = store.get_device_timeline(*identity)
                self.assertEqual(timeline['device']['firstSeen'], first['scannedAt'])
                self.assertEqual(timeline['device']['profile']['alias'], '长期保留')
                self.assertEqual(timeline['events'], [])
                self.assertIsNone(timeline['nextBefore'])
                store.delete_network(identity[0])
                with self.assertRaises(KeyError):
                    store.get_device_timeline(*identity)
            finally:
                store.close()

    def test_store_rejects_invalid_identity_limit_and_cursor_without_sql_coercion(self):
        first = self.store.record_scan(scan(peer()))
        network_id, key = self.identity(first)
        for invalid in (None, '', 'A' * 32, 'g' * 32, 'a' * 31, 1, True):
            with self.subTest(identity=invalid):
                with self.assertRaises(ValueError):
                    self.store.get_device_timeline(invalid, key)
                with self.assertRaises(ValueError):
                    self.store.get_device_timeline(network_id, invalid)
        for invalid in (True, 0, -1, 201, 1.5, '2'):
            with self.subTest(limit=invalid), self.assertRaises(ValueError):
                self.store.get_device_timeline(network_id, key, limit=invalid)
        for invalid in (True, 0, -1, 2 ** 63, 1.5, '2'):
            with self.subTest(before=invalid), self.assertRaises(ValueError):
                self.store.get_device_timeline(network_id, key, before=invalid)
        with self.assertRaises(KeyError):
            self.store.get_device_timeline(network_id, '0' * 32)


class DeviceTimelineApiTests(unittest.TestCase):
    def setUp(self):
        self.store = NetworkStore()
        self.store.record_scan(scan())
        result = self.store.record_scan(scan(peer()))
        self.network_id = result['networkId']
        self.key = result['devices'][1]['deviceKey']
        self.scanner = mock.Mock(side_effect=AssertionError('A timeline read must not discover devices'))
        self.probe = mock.Mock(side_effect=AssertionError('A timeline read must not connect to peers'))
        self.server = app.create_server(port=0, interfaces_provider=lambda: [], scanner=self.scanner,
            store=self.store, port_probe=self.probe, web_header_checker=self.probe, camera_checker=self.probe)
        self.thread = threading.Thread(target=lambda: self.server.serve_forever(poll_interval=0.01), daemon=True)
        self.thread.start()
        self.base = 'http://127.0.0.1:{}'.format(self.server.server_port)
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def request(self, query, headers=None):
        request = urllib.request.Request(self.base + '/api/device-timeline?' + query, headers=headers or {})
        try:
            response = self.opener.open(request, timeout=3)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return response.status, json.loads(response.read().decode('utf-8'))

    def query(self, **changes):
        data = {'networkId': self.network_id, 'deviceKey': self.key}
        data.update(changes)
        return urllib.parse.urlencode(data)

    def test_api_returns_only_requested_device_without_scan_probe_or_read_mutation(self):
        unread = self.store.unread_count()
        status, body = self.request(self.query())
        self.assertEqual(status, 200, body)
        self.assertEqual(body, self.store.get_device_timeline(self.network_id, self.key))
        self.assertEqual(len(body['events']), 1)
        self.assertEqual(self.request(self.query(limit=1))[0], 200)
        self.assertEqual(self.request(self.query(before=1))[1]['events'], [])
        self.assertEqual(self.store.unread_count(), unread)
        self.scanner.assert_not_called()
        self.probe.assert_not_called()

    def test_api_rejects_missing_duplicate_unknown_empty_and_out_of_range_parameters(self):
        invalid_queries = ['', 'networkId=' + self.network_id, 'deviceKey=' + self.key,
            self.query(networkId=''), self.query(deviceKey=''), self.query(networkId='A' * 32),
            self.query(deviceKey='z' * 32), self.query() + '&networkId=' + self.network_id,
            self.query() + '&before=1&before=2', self.query() + '&unused=1',
            self.query(limit=''), self.query(limit=0), self.query(limit=201), self.query(limit='1.0'),
            self.query(limit='١'), self.query(before=''), self.query(before=0), self.query(before=-1),
            self.query(before=2 ** 63), self.query(before='1.5'), self.query(before='1' * 5000)]
        for query in invalid_queries:
            with self.subTest(query=query[:120]):
                self.assertEqual(self.request(query)[0], 400)

    def test_api_default_page_and_cursor_reach_older_changes_without_loading_all_records(self):
        for index in range(54):
            self.store.record_scan(scan(peer('192.0.2.' + str(40 + index))))
        status, first = self.request(self.query())
        self.assertEqual(status, 200)
        self.assertEqual(len(first['events']), 50)
        self.assertEqual(first['nextBefore'], first['events'][-1]['id'])
        status, second = self.request(self.query(before=first['nextBefore']))
        self.assertEqual(status, 200)
        self.assertEqual(len(second['events']), 5)
        self.assertIsNone(second['nextBefore'])
        self.assertEqual(first['events'] + second['events'],
                         self.store.get_device_timeline(self.network_id, self.key, limit=200)['events'])
        self.assertEqual(self.request(self.query(before=2 ** 63 - 1))[0], 200)

    def test_unknown_and_cleaned_device_return_404(self):
        self.assertEqual(self.request(self.query(deviceKey='0' * 32))[0], 404)
        self.assertEqual(self.request(self.query(networkId='0' * 32))[0], 404)
        self.store.delete_network(self.network_id)
        self.assertEqual(self.request(self.query())[0], 404)

    def test_cross_origin_and_cross_site_requests_are_rejected(self):
        for headers in ({'Origin': 'https://example.invalid'}, {'Sec-Fetch-Site': 'cross-site'},
                        {'Host': 'example.invalid'}):
            with self.subTest(headers=headers):
                self.assertEqual(self.request(self.query(), headers=headers)[0], 403)
        self.assertEqual(self.request(self.query(), headers={'Origin': self.base})[0], 200)

    def test_storage_failure_returns_actionable_error_without_exception_details(self):
        with mock.patch.object(self.store, 'get_device_timeline', side_effect=RuntimeError('private database path')):
            with self.assertLogs('netspace', level='ERROR'):
                status, body = self.request(self.query())
        self.assertEqual(status, 503)
        self.assertIn('读取本地记录失败', body['error'])
        self.assertNotIn('private database path', body['error'])


if __name__ == '__main__':
    unittest.main()
