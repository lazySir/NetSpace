"""Lifetime of the optional Windows WebView2 shell, independent of the LAN code."""
import ctypes
import logging
import os
import subprocess
import sys
import threading
import webbrowser


def restore_window(port):
    if os.name != 'nt':
        return False
    from ctypes import wintypes
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.OpenEventW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.OpenEventW.restype = wintypes.HANDLE
    kernel.SetEvent.argtypes = kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    event = kernel.OpenEventW(2, False, 'Local\\NetSpace.Show.{}'.format(port))
    if not event:
        return False
    try:
        return bool(kernel.SetEvent(event))
    finally:
        kernel.CloseHandle(event)


def open_ui(mode, root, port, server):
    if mode == 'none':
        return None
    url = 'http://127.0.0.1:{}'.format(port)
    host = root / 'desktop' / 'NetSpace.Window.exe'
    if mode == 'desktop' and host.is_file():
        try:
            # The bundled window runs from a temporary directory. Reveal the actual
            # application selected by the user, never the extracted WebView2 host.
            program = sys.executable if getattr(sys, 'frozen', False) else str(root / 'app.py')
            process = subprocess.Popen([str(host), str(port), os.path.abspath(program)],
                                       cwd=str(host.parent), stdin=subprocess.PIPE)
        except OSError:
            logging.getLogger('netspace').warning('Desktop host unavailable. Opening the browser.')
        else:
            def supervise():
                result = process.wait()
                if server.state.stopping.is_set():
                    return
                if result == 10:  # Runtime unavailable, before first navigation only.
                    webbrowser.open(url)
                else:
                    server.state.stopping.set()
                    server.shutdown()
            worker = threading.Thread(target=supervise, name='desktop-window', daemon=True)
            worker.host = process
            worker.start()
            return worker
    webbrowser.open(url)
    return None


def close_ui(worker):
    if worker is None:
        return
    worker.host.stdin.close()  # EOF also closes the window when the parent dies.
    worker.join(5)
    if worker.host.poll() is None:
        worker.host.terminate()
        worker.host.wait(timeout=5)
