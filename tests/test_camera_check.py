import errno
import socket
import threading
import unittest
from unittest import mock

import camera_check


class FakeSocket:
    def __init__(self, response=b'RTSP/1.0 200 OK\r\nCSeq: 1\r\n\r\n', error=None):
        self.response = response
        self.error = error
        self.sent = []
        self.timeouts = []
        self.read_sizes = []
        self.closed = False

    def settimeout(self, timeout):
        self.timeouts.append(timeout)

    def sendall(self, data):
        self.sent.append(data)

    def recv(self, size):
        self.read_sizes.append(size)
        if self.error:
            raise self.error
        data, self.response = self.response[:size], self.response[size:]
        return data

    def close(self):
        self.closed = True


class CameraCheckTests(unittest.TestCase):
    def test_only_two_fixed_media_ports_are_available(self):
        self.assertEqual(camera_check.CAMERA_PORTS, (554, 8554))

    def test_one_options_request_and_status_line_only_are_used(self):
        connection = FakeSocket(response=b'RTSP/1.0 200 OK\r\nPrivate-Header: secret\r\n\r\nmedia-body')
        connect = mock.Mock(return_value=connection)
        result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                source_ip='192.168.50.20', connector=connect)
        self.assertEqual(result, {'port': 554, 'status': 'rtsp_detected'})
        self.assertEqual(connection.sent, [b'OPTIONS rtsp://192.168.50.45:554/ RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: NetSpace\r\n\r\n'])
        connect.assert_called_once_with(('192.168.50.45', 554), timeout=1.0,
                                        source_address=('192.168.50.20', 0))
        self.assertEqual(connection.response, b'Private-Header: secret\r\n\r\nmedia-body')
        self.assertTrue(connection.closed)
        self.assertTrue(all(0 < timeout <= 1.0 for timeout in connection.timeouts))

    def test_authentication_and_redirect_responses_are_only_protocol_evidence(self):
        for status in [b'RTSP/1.0 401 Unauthorized\r\n', b'RTSP/2.0 302 Moved Temporarily\r\n']:
            with self.subTest(status=status):
                connection = FakeSocket(status)
                result = camera_check.probe_rtsp_service('192.168.50.45', 8554,
                                                        connector=mock.Mock(return_value=connection))
                self.assertEqual(result, {'port': 8554, 'status': 'rtsp_detected'})
                self.assertEqual(len(connection.sent), 1)
                self.assertTrue(connection.closed)

    def test_non_rtsp_or_malformed_lines_do_not_identify_a_camera(self):
        for response in [b'HTTP/1.1 200 OK\r\n', b'', b'RTSP/1.0 999 Nope\r\n',
                         b'RTSP/1.0 200 OK\n', b'prefix RTSP/1.0 200 OK\r\n',
                         b'RTSP/1.0 200 \x00invalid\r\n', b'RTSP/1.0 200 OK']:
            with self.subTest(response=response):
                connection = FakeSocket(response)
                result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                        connector=mock.Mock(return_value=connection))
                self.assertEqual(result, {'port': 554, 'status': 'open_unidentified'})
                self.assertTrue(connection.closed)

    def test_response_read_is_bounded_without_exposing_peer_text(self):
        response = b'RTSP/1.0 200 ' + b'A' * 10000
        connection = FakeSocket(response)
        result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                connector=mock.Mock(return_value=connection))
        self.assertEqual(result, {'port': 554, 'status': 'open_unidentified'})
        self.assertEqual(len(response) - len(connection.response), 4096)
        self.assertTrue(connection.closed)

    def test_slow_peer_cannot_extend_total_deadline(self):
        connection = FakeSocket(b'RTSP/1.0 200 ' + b'A' * 10000)
        moments = iter([0.0, 0.0, 0.0, 0.25, 0.5, 0.75, 1.0])
        with mock.patch.object(camera_check.time, 'monotonic', side_effect=lambda: next(moments, 1.1)):
            result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                    connector=mock.Mock(return_value=connection))
        self.assertEqual(result['status'], 'open_unidentified')
        self.assertLess(len(connection.read_sizes), 10)
        self.assertTrue(connection.closed)

    def test_expired_connect_deadline_sends_no_request(self):
        connection = FakeSocket()
        with mock.patch.object(camera_check.time, 'monotonic', side_effect=[0.0, 1.1]):
            result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                    connector=mock.Mock(return_value=connection))
        self.assertEqual(result, {'port': 554, 'status': 'open_unidentified'})
        self.assertEqual(connection.sent, [])
        self.assertEqual(connection.read_sizes, [])
        self.assertTrue(connection.closed)

    def test_connect_timeout_refusal_and_other_errors_are_distinguished(self):
        for error, expected in [(socket.timeout('private peer text'), 'no_response'),
                                (ConnectionRefusedError(), 'closed'),
                                (OSError(errno.ECONNREFUSED, 'private peer text'), 'closed'),
                                (OSError(errno.ENETUNREACH, 'private peer text'), 'unavailable')]:
            with self.subTest(expected=expected):
                result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                        connector=mock.Mock(side_effect=error))
                self.assertEqual(result, {'port': 554, 'status': expected})

    def test_connected_read_timeout_keeps_only_the_tcp_evidence(self):
        connection = FakeSocket(error=socket.timeout('do not expose'))
        result = camera_check.probe_rtsp_service('192.168.50.45', 554,
                                                connector=mock.Mock(return_value=connection))
        self.assertEqual(result, {'port': 554, 'status': 'open_unidentified'})
        self.assertTrue(connection.closed)

    def test_invalid_targets_are_rejected_before_connecting(self):
        connect = mock.Mock()
        for ip, port, source in [('example.com', 554, None), ('::1', 554, None),
                                 ('192.168.50.45', 80, None), ('192.168.50.45', True, None),
                                 ('192.168.50.45', 554, 'invalid'), (1234, 554, None)]:
            with self.subTest(ip=ip, port=port, source=source):
                with self.assertRaises(ValueError):
                    camera_check.probe_rtsp_service(ip, port, source_ip=source, connector=connect)
        connect.assert_not_called()

    def test_checks_are_sequential_and_progress_matches_completed_results(self):
        cancel = threading.Event()
        progress = mock.Mock()
        with mock.patch.object(camera_check, 'probe_rtsp_service', side_effect=
                               lambda ip, port, source_ip: {'port': port, 'status': 'closed'}) as probe:
            value = camera_check.check_camera_services('192.168.50.45', '192.168.50.20', cancel,
                                                      progress=progress)
        self.assertEqual(value, {'results': [{'port': 554, 'status': 'closed'},
                                            {'port': 8554, 'status': 'closed'}]})
        self.assertEqual(probe.call_args_list, [mock.call('192.168.50.45', 554, source_ip='192.168.50.20'),
                                               mock.call('192.168.50.45', 8554, source_ip='192.168.50.20')])
        self.assertEqual(progress.call_args_list, [mock.call(1, 2), mock.call(2, 2)])

    def test_cancelled_before_start_opens_no_connection(self):
        cancel = threading.Event()
        cancel.set()
        with mock.patch.object(camera_check, 'probe_rtsp_service') as probe:
            self.assertEqual(camera_check.check_camera_services('192.168.50.45', '192.168.50.20', cancel),
                             {'results': []})
        probe.assert_not_called()

    def test_cancellation_between_ports_preserves_only_finished_results(self):
        cancel = threading.Event()
        def probe(ip, port, source_ip):
            cancel.set()
            return {'port': port, 'status': 'rtsp_detected'}
        with mock.patch.object(camera_check, 'probe_rtsp_service', side_effect=probe) as call:
            result = camera_check.check_camera_services('192.168.50.45', '192.168.50.20', cancel)
        self.assertEqual(result, {'results': [{'port': 554, 'status': 'rtsp_detected'}]})
        self.assertEqual(call.call_count, 1)


if __name__ == '__main__':
    unittest.main()
