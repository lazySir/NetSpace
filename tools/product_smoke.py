"""Render the documentation using an isolated loopback server and synthetic records."""
from datetime import datetime, timedelta, timezone
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import create_server
from network_store import NetworkStore


def main():
    adapter = dict(id='11', alias='演示工作室', ip='192.0.2.20', cidr='192.0.2.0/24',
                   scanCidr='192.0.2.0/24', gateway='192.0.2.1', mac='02:00:00:00:00:20')
    def no_scan(*args):
        raise AssertionError('No discovery in local documentation tests')
    store = NetworkStore()
    with create_server(port=0, interfaces_provider=lambda: [adapter], scanner=no_scan, store=store) as server:
        for day in range(59, -1, -1):
            if day in (51, 37, 26, 17, 8, 4):
                continue
            devices = []
            for i, name in enumerate(['Studio Gateway', 'DESIGN-PC', 'Studio Tablet', 'Speaker', 'Media TV', 'NAS', 'Notebook', 'Printer', 'Desk Lamp', 'Bridge', 'Camera', 'Studio Phone']):
                if i >= ([12, 9, 11, 7, 6, 10, 8] if day < 7 else [9, 8, 8, 9, 11, 10, 10])[day % 7]:
                    continue
                ip = '192.0.2.' + str(1 if not i else 19+i + (30 if i == 2 and day % 3 else 0))
                devices.append(dict(id=ip, ip=ip, kind=['gateway', 'self'][i] if i < 2 else 'device',
                                    mac='02:00:00:00:00:%02d' % (i+1), hostname=name, status='resolved', evidence=['demo']))
            stamp = (datetime.now(timezone.utc) - timedelta(days=day)).isoformat()
            result = store.record_scan(dict(interface=adapter, devices=devices, scannedAt=stamp, durationMs=125,
                warnings=[], scope=dict(cidr=adapter['cidr'], scanCidr=adapter['cidr'], targetCount=253),
                links=[dict(source=devices[0]['ip'], target=d['ip']) for d in devices[1:]]))
            if day == 0:
                for i, device in enumerate(result['devices']):
                    device['profile'] = store.update_profile(result['networkId'], device['deviceKey'],
                        dict(group=['基础设施', '工作室', '客厅'][i % 3], known=i < 7))
        # A separate downloadable SQLite image contains only generated fictional observations.
        import sqlite3
        output_backup = ROOT / 'artifacts' / 'valid-backup.db'
        output_backup.parent.mkdir(exist_ok=True)
        target = sqlite3.connect(str(output_backup))
        store.backup_to(target); target.close()
        server.state.result = result
        server.state.status = 'complete'
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            subprocess.run(['node', 'tools/ui_product.cjs', str(server.server_port)], cwd=str(ROOT), check=True)
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
