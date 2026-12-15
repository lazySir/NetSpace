"""Manual version check. Only request the public release redirect, never follow it."""
from http.client import HTTPSConnection, HTTPException
import re
from urllib import request
from urllib.parse import urlsplit


RELEASE_HOST = 'github.com'


class UpdateUnavailable(Exception):
    pass


def _release_proxy():
    settings = request.getproxies()
    address = settings.get('https')
    if not address or request.proxy_bypass(RELEASE_HOST):
        return None
    # Older Windows Python versions label a shared HTTP proxy by the
    # destination scheme. Explicit TLS-to-proxy settings aren't supported.
    proxy = urlsplit(address if '://' in address else 'http://' + address)
    shared = (proxy.scheme == 'https' and settings.get('http') == 'http://' + proxy.netloc
              and not request.getproxies_environment().get('https'))
    if ((proxy.scheme != 'http' and not shared) or not proxy.hostname or proxy.port == 0
            or proxy.username is not None or proxy.path not in ('', '/') or proxy.query or proxy.fragment):
        raise UpdateUnavailable()
    return proxy.hostname, proxy.port or 80


def check_release(current):
    client = None
    try:
        proxy = _release_proxy()
        if proxy:
            client = HTTPSConnection(*proxy, timeout=5)
            client.set_tunnel(RELEASE_HOST, 443)
        else:
            client = HTTPSConnection(RELEASE_HOST, timeout=5)
        client.request('HEAD', '/lazySir/NetSpace/releases/latest',
                       headers={'User-Agent': 'NetSpace-UpdateCheck'})
        response = client.getresponse()
        target = response.getheader('Location') or ''
        match = re.fullmatch(r'https://github\.com/lazySir/NetSpace/releases/tag/v([0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5})', target)
        if response.status not in (301, 302, 307, 308) or not match:
            raise UpdateUnavailable()
        latest = match.group(1)
        available = tuple(map(int, latest.split('.'))) > tuple(map(int, current.split('.')))
        return {'current': current, 'latest': latest, 'available': available}
    except (HTTPException, OSError, ValueError, re.error) as exc:
        raise UpdateUnavailable() from exc
    finally:
        if client is not None:
            client.close()
