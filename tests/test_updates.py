import unittest
from unittest.mock import patch

import updates


class ReleaseChecks(unittest.TestCase):
    def setUp(self):
        # Avoid using the developer's own proxy settings, even during mocked checks.
        settings = patch('urllib.request.getproxies', return_value={})
        environment = patch('urllib.request.getproxies_environment', return_value={})
        self.environment = environment.start()
        self.addCleanup(environment.stop)
        bypass = patch('urllib.request.proxy_bypass', return_value=False)
        self.settings = settings.start()
        self.bypass = bypass.start()
        self.addCleanup(settings.stop)
        self.addCleanup(bypass.stop)

    @patch('updates.HTTPSConnection')
    def test_manual_check_uses_configured_proxy_for_only_the_fixed_github_target(self, connection):
        client = connection.return_value
        client.getresponse.return_value.status = 302
        client.getresponse.return_value.getheader.return_value = 'https://github.com/lazySir/NetSpace/releases/tag/v2.1.1'
        # Python 3.8 labels the shared Windows HTTP proxy by destination protocol.
        for settings in ({'https': 'http://127.0.0.1:8888'},
                         {'http': 'http://127.0.0.1:8888', 'https': 'https://127.0.0.1:8888'},
                         {'https': '127.0.0.1:8888'}):
            with self.subTest(settings=settings):
                connection.reset_mock()
                self.settings.return_value = settings
                self.assertTrue(updates.check_release('2.1.0')['available'])
                connection.assert_called_once_with('127.0.0.1', 8888, timeout=5)
                client.set_tunnel.assert_called_once_with('github.com', 443)
                client.request.assert_called_once_with('HEAD', '/lazySir/NetSpace/releases/latest',
                                                       headers={'User-Agent': 'NetSpace-UpdateCheck'})
                client.getresponse.return_value.read.assert_not_called()
                client.close.assert_called_once()

    @patch('updates.HTTPSConnection')
    def test_manual_check_honors_github_proxy_bypass(self, connection):
        self.settings.return_value = {'https': 'http://127.0.0.1:8888'}
        self.bypass.return_value = True
        client = connection.return_value
        client.getresponse.return_value.status = 302
        client.getresponse.return_value.getheader.return_value = 'https://github.com/lazySir/NetSpace/releases/tag/v2.1.1'
        self.assertFalse(updates.check_release('2.1.1')['available'])
        self.bypass.assert_called_once_with('github.com')
        connection.assert_called_once_with('github.com', timeout=5)
        client.set_tunnel.assert_not_called()

    @patch('updates.HTTPSConnection')
    def test_invalid_or_unsupported_proxy_never_falls_back_to_direct_requests(self, connection):
        for address in ('http://proxy.invalid:bad', 'http://:8080', 'http://proxy.invalid:0',
                        'http://user:private@proxy.invalid:3128', 'socks5://proxy.invalid:1080',
                        'https://proxy.invalid:8080', 'http://[invalid', 'http://proxy.invalid/path'):
            with self.subTest(address=address):
                self.settings.return_value = {'https': address}
                with self.assertRaises(updates.UpdateUnavailable) as caught:
                    updates.check_release('2.1.0')
                self.assertNotIn('private', str(caught.exception))
        connection.assert_not_called()

    @patch('updates.HTTPSConnection')
    def test_explicit_tls_proxy_is_not_downgraded(self, connection):
        self.settings.return_value = {'https': 'https://proxy.invalid:8080', 'http': 'http://proxy.invalid:8080'}
        self.environment.return_value = self.settings.return_value
        with self.assertRaises(updates.UpdateUnavailable):
            updates.check_release('2.1.0')
        connection.assert_not_called()

    @patch('updates.HTTPSConnection')
    def test_unreachable_proxy_closes_the_single_connection(self, connection):
        self.settings.return_value = {'https': 'http://proxy.invalid:3128'}
        client = connection.return_value
        client.request.side_effect = OSError('unavailable proxy')
        with self.assertRaises(updates.UpdateUnavailable):
            updates.check_release('2.1.0')
        connection.assert_called_once_with('proxy.invalid', 3128, timeout=5)
        client.close.assert_called_once()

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
