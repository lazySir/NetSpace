"""The desktop shell owns no networking and must never strand a background server."""
import io
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from tempfile import TemporaryDirectory

import desktop


class DesktopTests(unittest.TestCase):
    def test_browser_and_headless_do_not_start_shell(self):
        for mode, opened in [('browser', True), ('none', False)]:
            with patch('desktop.webbrowser.open') as browser, patch('desktop.subprocess.Popen') as start:
                desktop.open_ui(mode, Path('.'), 18770, Mock())
                self.assertEqual(browser.called, opened)
                start.assert_not_called()

    def test_missing_runtime_falls_back_and_exit_stops_server(self):
        for code in [0, 10, 1]:
            with TemporaryDirectory() as root, patch('desktop.webbrowser.open') as browser, patch('desktop.subprocess.Popen') as start:
                host = Path(root) / 'desktop' / 'NetSpace.Window.exe'
                host.parent.mkdir()
                host.touch()
                process = start.return_value
                process.wait.return_value = code
                process.stdin = io.BytesIO()
                server = Mock()
                server.state.stopping.is_set.return_value = False
                worker = desktop.open_ui('desktop', Path(root), 18770, server)
                worker.join(2)
                self.assertFalse(worker.is_alive())
                if code == 10:
                    browser.assert_called_once_with('http://127.0.0.1:18770')
                    server.shutdown.assert_not_called()
                else:
                    browser.assert_not_called()
                    server.shutdown.assert_called_once()

    def test_tray_opens_the_outer_program_even_if_the_bundle_unpacks_elsewhere(self):
        with TemporaryDirectory() as temp, patch('desktop.subprocess.Popen') as start:
            root = Path(temp) / 'unpacked'
            host = root / 'desktop' / 'NetSpace.Window.exe'
            host.parent.mkdir(parents=True)
            host.touch()
            outer = Path(temp) / '应用 程序' / 'NetSpace.exe'
            start.return_value.wait.return_value = 0
            server = Mock()
            with patch('desktop.sys.frozen', True, create=True), patch('desktop.sys.executable', str(outer)):
                desktop.open_ui('desktop', root, 18770, server).join(2)
            self.assertEqual(start.call_args.args[0], [str(host), '18770', str(outer)])

    def test_missing_binary_and_launch_failure(self):
        with TemporaryDirectory() as root, patch('desktop.webbrowser.open') as browser:
            desktop.open_ui('desktop', Path(root), 18770, Mock())
            browser.assert_called_once()
            host = Path(root) / 'desktop' / 'NetSpace.Window.exe'
            host.parent.mkdir()
            host.touch()
            with patch('desktop.subprocess.Popen', side_effect=OSError()):
                desktop.open_ui('desktop', Path(root), 18770, Mock())
            self.assertEqual(browser.call_count, 2)

    def test_page_shutdown_closes_shell_and_does_not_reopen(self):
        with TemporaryDirectory() as root, patch('desktop.webbrowser.open') as browser, patch('desktop.subprocess.Popen') as start:
            host = Path(root) / 'desktop' / 'NetSpace.Window.exe'
            host.parent.mkdir()
            host.touch()
            start.return_value.stdin = io.BytesIO()
            start.return_value.wait.return_value = 10
            server = Mock()
            server.state.stopping.is_set.return_value = True
            worker = desktop.open_ui('desktop', Path(root), 18770, server)
            worker.join(2)
            desktop.close_ui(worker)
            self.assertTrue(start.return_value.stdin.closed)
            browser.assert_not_called()
            server.shutdown.assert_not_called()
