"""Exercise a built Windows executable with no Python installation on PATH."""
import argparse
import hashlib
from collections import Counter
from datetime import datetime
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import time
import urllib.request
from urllib.parse import urlsplit
from zipfile import ZipFile


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--exe', default='dist/NetSpace.exe')
    parser.add_argument('--port', type=int, default=8766)
    parser.add_argument('--no-network', action='store_true',
                        help='Check startup, assets and shutdown only; never enumerate or probe the LAN')
    args = parser.parse_args()
    distribution = Path(args.exe).resolve().parent / 'NetSpace-Windows-x64.zip'
    with ZipFile(str(distribution)) as archive:
        archive_names = set(archive.namelist())
        assert 'FUSE-LICENSE.txt' in archive_names, 'Windows distribution must include the vendored Fuse.js license'
        assert 'THIRD_PARTY_NOTICES.md' in archive_names, 'Windows distribution must include third-party notices'
        for entry in ('NetSpace-Demo.html', 'docs/guide.md', 'docs/images/netspace-welcome.png', 'docs/images/netspace-updates.png',
                      'docs/images/netspace-brief.png', 'docs/images/netspace-brief-sample.png',
                      'docs/images/netspace-brief-export.png', 'docs/images/netspace-setup-options.png',
                      'docs/images/netspace-setup-review.png', 'docs/images/netspace-setup-complete.png',
                      'docs/images/netspace-setup-uninstall.png', 'docs/images/netspace-day-details.png',
                      'docs/images/netspace-day-timeline.png', 'docs/images/netspace-day-sample.png'):
            assert entry in archive_names, 'Missing offline content: ' + entry
        assert archive.read('NetSpace.exe') == Path(args.exe).read_bytes()
    checksums = (distribution.parent / 'NetSpace-SHA256.txt').read_text('ascii').splitlines()
    expected = {'NetSpace-Setup-x64.msi', 'NetSpace.exe', 'NetSpace-Windows-x64.zip', 'NetSpace-Source.zip', 'NetSpace-Demo.html'}
    for line in checksums:
        digest, name = line.split('  ')
        expected.remove(name)
        assert digest == hashlib.sha256((distribution.parent / name).read_bytes()).hexdigest(), name
    assert not expected, 'Missing checksums: ' + str(expected)
    executable = str(Path(args.exe).resolve())
    base = 'http://127.0.0.1:{}'.format(args.port)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def request(path, data=None, timeout=30):
        if args.no_network and path.startswith('/api/'):
            assert urlsplit(path).path in {'/api/health', '/api/state', '/api/history', '/api/device-check',
                            '/api/web-header-check', '/api/camera-check', '/api/device-timeline', '/api/activity-day', '/api/shutdown'}
            assert data is None or path == '/api/shutdown', 'No network tasks may start in no-network mode'
        payload = None if data is None else json.dumps(data).encode('utf-8')
        req = urllib.request.Request(base + path, data=payload,
                                     headers={'Content-Type': 'application/json'})
        with opener.open(req, timeout=timeout) as response:
            body = response.read()
            if 'application/json' in response.headers.get('Content-Type', ''):
                return json.loads(body.decode('utf-8'))
            return body

    def response_headers(path):
        req = urllib.request.Request(base + path)
        with opener.open(req, timeout=3) as response:
            return response.headers

    def request_with_headers(path, timeout=30):
        req = urllib.request.Request(base + path)
        with opener.open(req, timeout=timeout) as response:
            return response.read(), response.headers

    try:
        request('/api/health', timeout=1)
    except Exception:
        pass
    else:
        raise RuntimeError('Verification port is already occupied')
    environment = os.environ.copy()
    system_root = environment.get('SystemRoot', r'C:\Windows')
    environment['PATH'] = os.path.join(system_root, 'System32')
    data_folder = tempfile.TemporaryDirectory(prefix='netspace-package-')
    # --data-dir isolates SQLite; startup logs use LOCALAPPDATA independently.
    environment['LOCALAPPDATA'] = data_folder.name

    def launch():
        return subprocess.Popen([executable, '--no-browser', '--port', str(args.port),
                                 '--data-dir', data_folder.name], env=environment,
                                creationflags=subprocess.CREATE_NO_WINDOW)

    process = launch()
    checks = ['offline guide and demo', 'five release checksums']

    def wait_start():
        deadline = time.monotonic() + 25
        while True:
            if process.poll() is not None:
                raise RuntimeError('Packaged application exited before startup')
            try:
                health = request('/api/health', timeout=1)
                assert health == {'app': 'NetSpace', 'version': '2.2.0'}
                break
            except Exception:
                if time.monotonic() > deadline:
                    raise
                time.sleep(.25)

    def wait_result():
        deadline = time.monotonic() + 150
        while True:
            state = request('/api/state')
            if state['status'] != 'scanning':
                break
            assert time.monotonic() < deadline, 'Discovery did not finish within the integration timeout'
            time.sleep(.5)
        assert state['status'] == 'complete', state.get('error')
        return state['result']

    try:
        wait_start()
        assert (Path(data_folder.name) / 'NetSpace' / 'netspace.log').is_file(), 'Expected isolated startup logs'
        checks.append('bundled runtime and isolated application logs')
        for resource in ('/', '/app.js', '/activity.js', '/day-details.js', '/brief.js', '/brief.css', '/layout.js', '/preferences.js', '/welcome.js', '/api.js', '/device-check.js', '/device-check-report.js', '/web-header-check.js', '/camera-check.js', '/device-timeline.js', '/data-cleanup.js', '/device-archive.js', '/archive-search.js', '/workspace.js', '/csv.js', '/identity.js', '/scene.js', '/style.css',
                         '/vendor/three.module.js', '/vendor/three.core.js', '/vendor/OrbitControls.js', '/vendor/fuse.min.js'):
            bundled = request(resource)
            assert len(bundled) > 100, resource
            policy = response_headers(resource).get('Content-Security-Policy', '')
            assert "default-src 'self'" in policy, resource + ' must have CSP'
            assert "object-src 'none'" in policy, resource + ' must block object content'
            source_path = Path('web') / (resource.lstrip('/') or 'index.html')
            assert bundled == source_path.read_bytes(), 'Packaged resource differs from source: ' + resource
        checks.append('all bundled page and 3D resources')
        duplicate = launch()
        assert duplicate.wait(timeout=15) == 0
        assert process.poll() is None
        assert request('/api/health')['app'] == 'NetSpace'
        checks.append('duplicate launch keeps one application')
        if args.no_network:
            state = request('/api/state')
            assert state['status'] == 'idle' and state['result'] is None
            assert state['deviceCheck']['status'] == 'idle'
            assert not state['monitor']['enabled']
            assert request('/api/history')['scans'] == []
            assert request('/api/device-check')['status'] == 'idle'
            assert request('/api/web-header-check')['status'] == 'idle'
            assert state['cameraCheck']['status'] == 'idle'
            assert request('/api/camera-check')['status'] == 'idle'
            checks.append('discovery, monitor and device check remain idle')
            # Seed fictional persisted facts directly; never invoke discovery or a probe.
            network_id, device_key = 'a' * 32, 'b' * 32
            stamp = '2026-12-12T01:00:00Z'
            fixture = {'id': '192.0.2.30', 'ip': '192.0.2.30', 'mac': '02:00:00:00:00:30',
                       'hostname': 'Fictional packaged timeline', 'kind': 'device', 'status': 'resolved'}
            profile = {'alias': 'Packaged timeline fixture', 'notes': '', 'group': '',
                       'known': False, 'ignored': False}
            connection = sqlite3.connect(str(Path(data_folder.name) / 'netspace.db'))
            try:
                connection.execute(
                    'INSERT INTO networks(id,cidr,adapter_key,label,last_seen) VALUES (?,?,?,?,?)',
                    (network_id, '192.0.2.0/24', 'fictional', 'Fictional network', stamp))
                connection.execute(
                    'INSERT INTO devices(network_id,device_key,mac,ip,data,profile,first_seen,last_seen,present) '
                    'VALUES (?,?,?,?,?,?,?,?,?)',
                    (network_id, device_key, fixture['mac'], fixture['ip'], json.dumps(fixture),
                     json.dumps(profile), stamp, stamp, 0))
                connection.execute(
                    'INSERT INTO scans(id,network_id,scanned_at,device_count,change_count,duration_ms,snapshot) '
                    'VALUES (1,?,?,1,2,0,?)', (network_id, stamp, json.dumps({'devices':[fixture]})))
                for kind in ('new', 'not_seen'):
                    connection.execute(
                        'INSERT INTO events(network_id,scan_id,device_key,kind,ip,name,occurred_at,read,notify) '
                        'VALUES (?,?,?,?,?,?,?,?,?)',
                        (network_id, 1, device_key, kind, fixture['ip'], fixture['hostname'], stamp, 0, 1))
                connection.commit()
            finally:
                connection.close()
            day = datetime.fromisoformat(stamp.replace('Z', '+00:00')).astimezone().date().isoformat()
            day_path = '/api/activity-day?networkId=' + network_id + '&date=' + day + '&limit=1&q=fictional'
            details = request(day_path)
            assert details['lastScanId'] == 1 and details['matches'] == 2 and details['missing'] == 0
            assert [event['kind'] for event in details['events']] == ['not_seen']
            earlier = request(day_path + '&before=' + str(details['nextBefore']))
            assert [event['kind'] for event in earlier['events']] == ['new'] and earlier['nextBefore'] is None
            assert request(day_path + '&kind=new')['matches'] == 1
            checks.append('daily detail search, filters and paging in the packaged app')
            timeline_path = '/api/device-timeline?networkId=' + network_id + '&deviceKey=' + device_key + '&limit=1'
            timeline = request(timeline_path)
            assert timeline['device']['profile'] == profile and timeline['device']['present'] is False
            assert [event['kind'] for event in timeline['events']] == ['not_seen']
            assert timeline['retention'] == {'eventsPerNetwork': 2000, 'snapshotsPerNetwork': 500}
            assert timeline['nextBefore'] == timeline['events'][0]['id']
            older = request(timeline_path + '&before=' + str(timeline['nextBefore']))
            assert [event['kind'] for event in older['events']] == ['new'] and older['nextBefore'] is None
            connection = sqlite3.connect(str(Path(data_folder.name) / 'netspace.db'))
            try:
                assert connection.execute('SELECT SUM(read) FROM events').fetchone()[0] == 0
            finally:
                connection.close()
            assert request('/api/state')['status'] == 'idle'
            checks.append('packaged timeline reads fictional saved facts with stable pagination and no acknowledgement')
            request('/api/shutdown', {})
            assert process.wait(timeout=15) == 0
            checks.append('clean application shutdown')
            print(json.dumps({'result': 'PASS', 'mode': 'no-network', 'checks': checks}))
            return
        interfaces = request('/api/interfaces')['interfaces']
        assert interfaces, 'A connected Windows IPv4 interface is required for this integration check'
        request('/api/scan', {'interfaceId': str(interfaces[0]['id'])})
        result = wait_result()
        assert result['interface']['id'] == str(interfaces[0]['id'])
        assert any(device['kind'] == 'self' for device in result['devices'])
        assert all(device['status'] != 'online' for device in result['devices'] if device['kind'] != 'self')
        device_ids = {device['id'] for device in result['devices']}
        assert all(link['inferred'] and link['source'] in device_ids and link['target'] in device_ids
                   for link in result['links'])
        artifact = Path('artifacts/packaged-result.json')
        artifact.parent.mkdir(exist_ok=True)
        artifact.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
        checks.append('native discovery and factual device status')
        checks.append('inferred 3D graph data')
        first_scan_id = result['scanId']
        network_id = result['networkId']
        own_device = next(device for device in result['devices'] if device['kind'] == 'self')
        identity = {'networkId': network_id, 'deviceKey': own_device['deviceKey']}
        request('/api/profile', dict(identity, alias='打包验证电脑', notes='重启后仍需保留', group='验证', known=True))
        request('/api/monitor', {'notificationsEnabled': False})
        assert request('/api/events')['unreadCount'] == 0, 'First baseline must be quiet'
        assert request('/api/history/' + str(first_scan_id))['result']['devices'] == result['devices']
        request('/api/shutdown', {})
        assert process.wait(timeout=15) == 0
        assert (Path(data_folder.name) / 'netspace.db').is_file()
        process = launch()
        wait_start()
        monitor = request('/api/monitor')
        assert not monitor['enabled'] and not monitor['notificationsEnabled']
        devices = request('/api/devices?networkId=' + network_id)['devices']
        saved_device = next(device for device in devices if device['deviceKey'] == own_device['deviceKey'])
        assert saved_device['profile']['alias'] == '打包验证电脑'
        assert saved_device['profile']['known'] is True
        assert request('/api/history')['scans'][0]['id'] == first_scan_id
        backup_bytes, backup_headers = request_with_headers('/api/backup')
        assert backup_headers.get('Content-Type') == 'application/vnd.sqlite3'
        assert backup_headers.get('Content-Disposition', '').startswith('attachment; filename="NetSpace-backup-')
        backup_path = Path(data_folder.name) / 'downloaded-backup.db'
        backup_path.write_bytes(backup_bytes)
        downloaded_backup = sqlite3.connect(str(backup_path))
        try:
            assert downloaded_backup.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
            assert downloaded_backup.execute('SELECT COUNT(*) FROM scans').fetchone()[0] == 1
            assert '打包验证电脑' in downloaded_backup.execute(
                'SELECT profile FROM devices WHERE device_key = ?', (own_device['deviceKey'],)).fetchone()[0]
        finally:
            downloaded_backup.close()
        checks.append('local SQLite backup download and integrity')
        checks.append('profiles, settings and immutable history persist across executable restart')
        enabled = request('/api/monitor', {'enabled': True, 'interfaceId': str(interfaces[0]['id']),
                                           'intervalSeconds': 60})
        assert enabled['enabled'] and enabled['nextScanAt']
        deadline = time.monotonic() + 5
        while request('/api/state')['status'] == 'idle':
            assert time.monotonic() < deadline, 'Monitor did not trigger immediate discovery'
            time.sleep(.1)
        request('/api/monitor', {'enabled': False})
        second = wait_result()
        assert second['scanId'] > first_scan_id
        second_self = next(device for device in second['devices'] if device['kind'] == 'self')
        assert second_self['profile']['alias'] == '打包验证电脑'
        assert len(request('/api/history?networkId=' + network_id)['scans']) == 2
        assert not request('/api/monitor')['enabled']
        checks.append('scheduled native discovery, disable while running, and preserved profile identity')
        request('/api/shutdown', {})
        assert process.wait(timeout=15) == 0
        checks.append('clean application shutdown')
        print(json.dumps({'result': 'PASS', 'checks': checks,
                          'devices': len(result['devices']), 'links': len(result['links']),
                          'statuses': dict(Counter(device['status'] for device in result['devices'])),
                          'durationMs': result['durationMs'], 'warnings': result['warnings']}, ensure_ascii=False))
    finally:
        if process.poll() is None:
            try:
                request('/api/shutdown', {}, timeout=3)
                process.wait(timeout=15)
            except Exception:
                process.terminate()
                process.wait(timeout=10)
        data_folder.cleanup()


if __name__ == '__main__':
    main()
