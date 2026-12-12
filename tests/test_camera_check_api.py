import copy
import datetime
import importlib
import json
from pathlib import Path
import sqlite3
import tempfile
import threading
import time
import unittest
from unittest import mock
import urllib.error
import urllib.request


class CameraCheckApiTests(unittest.TestCase):
    def setUp(self):
        self.app = importlib.import_module('app')
        self.directory = tempfile.TemporaryDirectory(prefix='netspace-camera-api-')
        self.addCleanup(self.directory.cleanup)
        self.interfaces = [{'id': '7', 'alias': 'Test Ethernet', 'ip': '192.168.50.20',
                            'prefixLength': 24, 'gateway': '192.168.50.1',
                            'mac': '02:00:00:00:00:20'}]
        self.calls = []
        self.scan_calls = []
        self.started = threading.Event()
        self.gate = threading.Event()
        self.gate.set()
        self.failure = None
        self.checker_result = {'results': [
            {'port': 554, 'status': 'rtsp_detected', 'response': 'PRIVATE_RESPONSE'},
            {'port': 8554, 'status': 'open_unidentified'},
        ], 'sensitive': 'PRIVATE_RESPONSE'}

        def scanner(interface_id, _progress):
            self.scan_calls.append(interface_id)
            return self.fixture()

        def checker(target, source_ip, cancel_event, progress=None):
            self.calls.append((target, source_ip, cancel_event))
            self.started.set()
            if progress:
                progress(1, 2)
            self.gate.wait(3)
            if self.failure:
                raise self.failure
            if progress:
                progress(len(self.checker_result['results']), 2)
            return copy.deepcopy(self.checker_result)

        store = self.app.NetworkStore(str(Path(self.directory.name) / 'test.db'))
        try:
            self.server = self.app.create_server(
                port=0, interfaces_provider=lambda: copy.deepcopy(self.interfaces), scanner=scanner,
                store=store, port_probe=lambda _ip, _port: {'status': 'closed'},
                web_header_checker=lambda *_args, **_kwargs: {'results': []},
                camera_checker=checker)
        except BaseException:
            store.close()
            raise
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = 'http://127.0.0.1:{}'.format(self.server.server_port)
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self.saved = self.save_snapshot()
        self.body = self.body_for(self.saved)

    def tearDown(self):
        self.gate.set()
        if hasattr(self, 'server'):
            self.server.state.close()
            worker = getattr(self.server.state, 'camera_check_thread', None)
            if worker and worker.ident is not None:
                worker.join(2)
            self.server.shutdown()
            self.server.server_close()
            self.thread.join(2)

    def fixture(self, peer_ip='192.168.50.45', scanned_at=None):
        return {'interface': {**self.interfaces[0], 'cidr': '192.168.50.0/24'},
                'devices': [
                    {'id': self.interfaces[0]['ip'], 'ip': self.interfaces[0]['ip'], 'kind': 'self'},
                    {'id': peer_ip, 'ip': peer_ip, 'kind': 'device', 'hostname': None},
                ], 'links': [], 'warnings': [], 'scope': {'cidr': '192.168.50.0/24'},
                'scannedAt': scanned_at or datetime.datetime.now(datetime.timezone.utc).isoformat(),
                'durationMs': 1}

    def save_snapshot(self, **kwargs):
        saved = self.server.state.store.record_scan(self.fixture(**kwargs))
        with self.server.state.lock:
            self.server.state.result = saved
            self.server.state.status = 'complete'
        return saved

    @staticmethod
    def body_for(saved, kind='device'):
        peer = next(device for device in saved['devices'] if device['kind'] == kind)
        return {'networkId': saved['networkId'], 'deviceKey': peer['deviceKey'],
                'scanId': saved['scanId'], 'authorized': True}

    def request(self, path, data=None, origin=True, headers=None):
        payload = None if data is None else json.dumps(data).encode('utf-8')
        request_headers = {'Content-Type': 'application/json'}
        if origin:
            request_headers['Origin'] = self.base
        request_headers.update(headers or {})
        request = urllib.request.Request(self.base + path, data=payload, headers=request_headers)
        try:
            response = self.opener.open(request, timeout=3)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = response.read()
            result = json.loads(data.decode('utf-8')) if 'application/json' in response.headers.get('Content-Type', '') else data
            return response.status, result

    def wait_for_check(self):
        for _ in range(100):
            result = self.request('/api/camera-check')[1]
            if result['status'] != 'checking':
                return result
            time.sleep(.01)
        self.fail('camera check did not complete')

    def start_check(self):
        status, started = self.request('/api/camera-check', self.body)
        self.assertEqual(status, 202)
        self.assertTrue(self.started.wait(1))
        return started

    def test_idle_snapshot_and_injected_checker_returns_only_allowed_evidence(self):
        status, initial = self.request('/api/camera-check')
        self.assertEqual(status, 200)
        self.assertEqual(initial['status'], 'idle')
        self.assertEqual(initial['total'], 2)
        self.assertEqual(self.request('/api/state')[1]['cameraCheck'], initial)
        started = self.start_check()
        self.assertRegex(started['runId'], r'^[0-9a-f]{32}$')
        finished = self.wait_for_check()
        self.assertEqual(finished['status'], 'complete')
        self.assertEqual(finished['completed'], 2)
        self.assertEqual(finished['results'], [{'port': 554, 'status': 'rtsp_detected'},
                                               {'port': 8554, 'status': 'open_unidentified'}])
        self.assertEqual(self.calls[0][:2], ('192.168.50.45', '192.168.50.20'))
        self.assertNotIn('PRIVATE_RESPONSE', repr(finished))
        self.assertEqual(self.scan_calls, [])

    def test_post_requires_same_origin_and_cross_site_requests_are_rejected(self):
        for headers, origin in (({}, False), ({'Origin': 'https://untrusted.invalid'}, True),
                                ({'Sec-Fetch-Site': 'cross-site'}, True)):
            self.assertEqual(self.request('/api/camera-check', self.body, origin, headers)[0], 403)
        self.assertEqual(self.calls, [])

    def test_authorization_must_be_true_and_fields_cannot_supply_targets_or_ports(self):
        for invalid in (False, 1, 'true', None):
            self.assertEqual(self.request('/api/camera-check', {**self.body, 'authorized': invalid})[0], 400)
        for extra in ({'target': '192.168.50.1'}, {'ports': [554]}, {'ip': '192.168.50.45'}):
            self.assertEqual(self.request('/api/camera-check', {**self.body, **extra})[0], 400)
        self.assertEqual(self.calls, [])

    def test_invalid_scan_identifiers_and_old_scan_cannot_start_check(self):
        for invalid in (None, True, 0, -1, 1.0, '1'):
            self.assertEqual(self.request('/api/camera-check', {**self.body, 'scanId': invalid})[0], 400)
        self.save_snapshot()
        self.assertEqual(self.request('/api/camera-check', self.body)[0], 400)
        self.assertEqual(self.calls, [])

    def test_expired_or_future_scan_is_rejected(self):
        for offset in (-301, 60):
            stamp = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=offset)).isoformat()
            saved = self.save_snapshot(scanned_at=stamp)
            self.assertEqual(self.request('/api/camera-check', self.body_for(saved))[0], 400)
        self.assertEqual(self.calls, [])

    def test_self_public_or_other_subnet_devices_are_rejected(self):
        self.assertEqual(self.request('/api/camera-check', self.body_for(self.saved, 'self'))[0], 400)
        for target in ('8.8.8.8', '192.168.51.45', '127.0.0.1', '169.254.1.2'):
            saved = self.save_snapshot(peer_ip=target)
            self.assertEqual(self.request('/api/camera-check', self.body_for(saved))[0], 400)
        self.assertEqual(self.calls, [])

    def test_network_adapter_change_or_missing_live_snapshot_is_rejected(self):
        self.interfaces[0]['gateway'] = '192.168.50.2'
        self.assertEqual(self.request('/api/camera-check', self.body)[0], 400)
        self.interfaces[0]['gateway'] = '192.168.50.1'
        self.server.state.result = None
        self.assertEqual(self.request('/api/camera-check', self.body)[0], 400)
        self.assertEqual(self.calls, [])

    def test_active_camera_check_blocks_scan_cleanup_and_other_checks(self):
        self.gate.clear()
        self.start_check()
        self.assertTrue(self.server.state.is_scanning())
        self.assertEqual(self.request('/api/scan', {'interfaceId': '7'})[0], 409)
        for path in ('/api/device-check', '/api/web-header-check', '/api/camera-check'):
            self.assertEqual(self.request(path, self.body)[0], 409)
        self.assertEqual(self.request('/api/data-cleanup',
                                      {'networkId': self.saved['networkId'], 'confirmed': True})[0], 409)
        self.assertEqual(self.scan_calls, [])
        self.gate.set()
        self.assertEqual(self.wait_for_check()['status'], 'complete')
        self.assertFalse(self.server.state.is_scanning())

    def test_other_active_work_blocks_camera_check(self):
        state = self.server.state
        for field in ('device_check', 'web_header_check'):
            prior = copy.deepcopy(getattr(state, field))
            setattr(state, field, {**prior, 'status': 'checking'})
            self.assertEqual(self.request('/api/camera-check', self.body)[0], 409)
            setattr(state, field, prior)
        for field, active in (('maintenance', True), ('status', 'scanning')):
            prior = getattr(state, field)
            setattr(state, field, active)
            self.assertEqual(self.request('/api/camera-check', self.body)[0], 409)
            setattr(state, field, prior)
        self.assertEqual(self.calls, [])

    def test_cancel_requires_run_id_and_old_run_cannot_cancel_new_task(self):
        self.gate.clear()
        first = self.start_check()
        for invalid in ({}, {'runId': 'bad'}, {'runId': first['runId'], 'target': 'extra'}):
            self.assertEqual(self.request('/api/camera-check/cancel', invalid)[0], 400)
        self.assertEqual(self.request('/api/camera-check/cancel', {'runId': first['runId']}, origin=False)[0], 403)
        self.assertEqual(self.request('/api/camera-check/cancel', {'runId': first['runId']})[1], {'cancelled': True})
        self.gate.set()
        self.assertEqual(self.wait_for_check()['status'], 'cancelled')
        self.gate.clear()
        self.started.clear()
        second = self.start_check()
        self.assertNotEqual(first['runId'], second['runId'])
        self.assertEqual(self.request('/api/camera-check/cancel', {'runId': first['runId']})[1], {'cancelled': False})
        self.assertFalse(self.calls[-1][2].is_set())
        self.gate.set()
        self.assertEqual(self.wait_for_check()['status'], 'complete')

    def test_old_worker_completion_cannot_overwrite_a_new_task(self):
        self.gate.clear()
        self.start_check()
        state = self.server.state
        worker = state.camera_check_thread
        replacement = {**state.camera_check_snapshot(), 'runId': 'a' * 32, 'completed': 0, 'results': []}
        with state.lock:
            state.camera_check_cancel = threading.Event()
            state.camera_check = copy.deepcopy(replacement)
        self.gate.set()
        worker.join(1)
        self.assertEqual(state.camera_check_snapshot(), replacement)

    def test_unknown_checker_status_and_extra_ports_are_sanitized(self):
        self.checker_result = {'results': [
            {'port': 554, 'status': 'camera_confirmed', 'body': 'PRIVATE_RESPONSE'},
            {'port': 1234, 'status': 'rtsp_detected'},
            {'port': 8554, 'status': 'no_response'},
        ]}
        self.start_check()
        self.assertEqual(self.wait_for_check()['results'], [{'port': 554, 'status': 'unavailable'},
                                                          {'port': 8554, 'status': 'no_response'}])

    def test_checker_error_does_not_expose_peer_controlled_details(self):
        self.failure = RuntimeError('PRIVATE_RESPONSE from peer')
        self.start_check()
        finished = self.wait_for_check()
        self.assertEqual(finished['status'], 'error')
        self.assertNotIn('PRIVATE_RESPONSE', repr(finished))
        self.assertFalse(self.server.state.is_scanning())

    def test_thread_start_failure_clears_active_task(self):
        with mock.patch.object(self.app.threading.Thread, 'start', side_effect=RuntimeError('thread unavailable')):
            with self.assertRaises(RuntimeError):
                self.server.state.start_camera_check(self.body['networkId'], self.body['deviceKey'],
                                                     self.body['scanId'], True)
        self.assertEqual(self.server.state.camera_check_snapshot()['status'], 'error')
        self.assertIsNone(self.server.state.camera_check_cancel)
        self.assertFalse(self.server.state.is_scanning())

    def test_close_cancels_task_and_rejects_later_starts(self):
        self.gate.clear()
        self.start_check()
        cancel = self.calls[0][2]
        self.server.state.close()
        self.assertTrue(cancel.is_set())
        self.gate.set()
        self.server.state.camera_check_thread.join(1)
        self.assertEqual(self.server.state.camera_check_snapshot()['status'], 'cancelled')
        with self.assertRaises(ValueError):
            self.server.state.start_camera_check(self.body['networkId'], self.body['deviceKey'],
                                                 self.body['scanId'], True)

    def test_shutdown_cancels_task(self):
        self.gate.clear()
        self.start_check()
        self.assertEqual(self.request('/api/shutdown', {}), (200, {'status': 'stopped'}))
        self.assertTrue(self.calls[0][2].is_set())
        self.gate.set()
        self.server.state.camera_check_thread.join(1)
        self.assertEqual(self.server.state.camera_check_snapshot()['status'], 'cancelled')

    def test_results_remain_in_memory_and_network_cleanup_resets_them(self):
        store = self.server.state.store
        before_scan = store.get_scan(self.saved['scanId'])
        before_devices = store.get_devices(self.saved['networkId'])
        before_events = store.list_events(self.saved['networkId'])
        self.start_check()
        self.wait_for_check()
        self.assertEqual(store.get_scan(self.saved['scanId']), before_scan)
        self.assertEqual(store.get_devices(self.saved['networkId']), before_devices)
        self.assertEqual(store.list_events(self.saved['networkId']), before_events)
        with sqlite3.connect(':memory:') as backup:
            store.backup_to(backup)
            self.assertNotIn('rtsp_detected', '\n'.join(backup.iterdump()))
        status, deleted = self.request('/api/data-cleanup',
                                       {'networkId': self.saved['networkId'], 'confirmed': True})
        self.assertEqual(status, 200)
        self.assertTrue(deleted['deleted'])
        reset = self.server.state.camera_check_snapshot()
        self.assertEqual(reset['status'], 'idle')
        self.assertEqual(reset['results'], [])
        self.assertIsNone(reset['networkId'])


if __name__ == '__main__':
    unittest.main()
