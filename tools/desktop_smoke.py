"""Run a QA-only desktop build against synthetic APIs, without enumerating adapters."""
import argparse
import subprocess
import tempfile
import threading
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import create_server
from network_store import NetworkStore


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--compare-browser', action='store_true')
    args = parser.parse_args()
    output = ROOT / 'artifacts' / 'desktop-qa'
    output.mkdir(exist_ok=True, parents=True)
    log = output / 'result.txt'
    if log.exists():
        log.unlink()
    def no_scan(*args):
        raise AssertionError('Unexpected discovery')
    with tempfile.TemporaryDirectory() as data:
        with create_server(port=0, interfaces_provider=lambda: [], scanner=no_scan,
                           store=NetworkStore(str(Path(data) / 'test.db'))) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                with subprocess.Popen([str(output / 'NetSpace.Window.exe'), str(server.server_port), str(ROOT / 'app.py')],
                                      stdin=subprocess.PIPE, cwd=str(output)) as window:
                    try:
                        code = window.wait(timeout=35)
                    except subprocess.TimeoutExpired:
                        window.stdin.close()
                        raise
                summary = log.read_text() if log.exists() else 'No smoke result'
                print(code, summary)
                if (output / 'display.json').exists():
                    print((output / 'display.json').read_text())
                assert code == 0 and summary.startswith('PASSED')
                if args.compare_browser:
                    subprocess.run(['node', 'tools/ui_desktop_compare.cjs', str(server.server_port)],
                                   cwd=str(ROOT), check=True)
            finally:
                server.shutdown()


if __name__ == '__main__':
    main()
