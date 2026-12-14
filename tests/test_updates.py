import unittest
from unittest.mock import patch

import updates


class ReleaseChecks(unittest.TestCase):
    @patch('updates.HTTPSConnection')
    def test_only_request_public_release_headers_and_compare_numbers(self, connection):
        client = connection.return_value
        response = client.getresponse.return_value
        response.status = 302
        response.getheader.return_value = 'https://github.com/lazySir/NetSpace/releases/tag/v2.10.0'
        result = updates.check_release('2.9.3')
        connection.assert_called_once_with('github.com', timeout=5)
        client.request.assert_called_once_with('HEAD', '/lazySir/NetSpace/releases/latest',
                                               headers={'User-Agent': 'NetSpace-UpdateCheck'})
        response.getheader.assert_called_once_with('Location')
        response.read.assert_not_called()
        client.close.assert_called_once()
        self.assertEqual(result, {'current': '2.9.3', 'latest': '2.10.0', 'available': True})
        self.assertFalse(updates.check_release('2.10.0')['available'])
        self.assertFalse(updates.check_release('3.0.0')['available'])

    @patch('updates.HTTPSConnection')
    def test_unexpected_replies_never_become_download_targets(self, connection):
        client = connection.return_value
        response = client.getresponse.return_value
        url = 'https://github.com/lazySir/NetSpace/releases/tag/v2.0.1'
        for status, target in [(200, url), (302, None), (302, url + '-rc1'), (302, url + '?x=1'),
                               (302, url.replace('github.com', 'example.test')),
                               (302, url.replace('lazySir', 'another')), (302, url + '/latest')]:
            with self.subTest(target=target):
                response.status = status
                response.getheader.return_value = target
                with self.assertRaises(updates.UpdateUnavailable):
                    updates.check_release('2.0.0')
        self.assertEqual(client.request.call_count, 7)
        self.assertEqual(client.close.call_count, 7)

    @patch('updates.HTTPSConnection')
    def test_timeout_closes_connection_and_hides_diagnostics(self, connection):
        client = connection.return_value
        client.request.side_effect = OSError('internal connection details')
        with self.assertRaises(updates.UpdateUnavailable) as caught:
            updates.check_release('2.0.0')
        self.assertNotIn('internal', str(caught.exception))
        client.close.assert_called_once()
