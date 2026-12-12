"""Bounded RTSP protocol clues for one explicitly authorized LAN device.

An RTSP reply identifies a media service, not a camera or recording activity.
Only OPTIONS is sent; no authentication, stream setup, or media is requested.
The application validates the selected device and current network beforehand.
"""

import errno
import ipaddress
import re
import socket
import time


CAMERA_PORTS = (554, 8554)
PROBE_TIMEOUT_SECONDS = 1.0
MAX_RESPONSE_BYTES = 4096
RTSP_STATUS_LINE = re.compile(rb'RTSP/(?:1\.0|2\.0) [1-5][0-9]{2}(?: [\x20-\x7e]*)?\r\n')


def _ipv4(value):
    if not isinstance(value, str):
        raise ValueError('检查仅支持有效的 IPv4 地址。')
    try:
        return str(ipaddress.IPv4Address(value))
    except (ValueError, TypeError) as error:
        raise ValueError('检查仅支持有效的 IPv4 地址。') from error


def probe_rtsp_service(ip, port, source_ip=None, connector=None):
    """Send one OPTIONS request and inspect only a bounded RTSP status line.

The deadline covers connect, write, and reads together. Reading one byte at a
time stops exactly after the first CRLF, without reading headers or a body.
No peer-controlled response text or exception is included in the result.
"""
    target = _ipv4(ip)
    if type(port) is not int or port not in CAMERA_PORTS:
        raise ValueError('此线索检查仅支持固定的两个媒体服务端口。')
    source = _ipv4(source_ip) if source_ip is not None else None
    connect = connector or socket.create_connection
    connection = None
    status = 'no_response'
    deadline = time.monotonic() + PROBE_TIMEOUT_SECONDS
    try:
        options = {'timeout': PROBE_TIMEOUT_SECONDS}
        if source is not None:
            options['source_address'] = (source, 0)
        connection = connect((target, port), **options)
        status = 'open_unidentified'
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return {'port': port, 'status': status}
        connection.settimeout(remaining)
        request = ('OPTIONS rtsp://{}:{}/ RTSP/1.0\r\n'
                   'CSeq: 1\r\nUser-Agent: NetSpace\r\n\r\n').format(target, port)
        connection.sendall(request.encode('ascii'))
        line = bytearray()
        while len(line) < MAX_RESPONSE_BYTES:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            connection.settimeout(remaining)
            chunk = connection.recv(1)
            if not chunk:
                break
            line.extend(chunk)
            if len(line) == 5 and line != b'RTSP/':
                break
            if line.endswith(b'\r\n'):
                if RTSP_STATUS_LINE.fullmatch(line):
                    status = 'rtsp_detected'
                break
    except (TimeoutError, socket.timeout):
        # A completed TCP connection is still evidence of an unidentified
        # listener; a connect timeout does not establish that evidence.
        pass
    except OSError as error:
        if (isinstance(error, ConnectionRefusedError) or error.errno == errno.ECONNREFUSED or
                getattr(error, 'winerror', None) == 10061):
            status = 'closed'
        else:
            status = 'unavailable'
    finally:
        if connection is not None:
            try:
                connection.close()
            except OSError:
                pass
    return {'port': port, 'status': status}


def check_camera_services(ip, source_ip, cancel_event, progress=None):
    """Check fixed ports sequentially, retaining only completed observations."""
    target, source = _ipv4(ip), _ipv4(source_ip)
    results = []
    for port in CAMERA_PORTS:
        if cancel_event.is_set():
            break
        results.append(probe_rtsp_service(target, port, source_ip=source))
        if progress is not None:
            progress(len(results), len(CAMERA_PORTS))
    return {'results': results}
