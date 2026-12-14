"""Manual version check. Only request the public release redirect, never follow it."""
from http.client import HTTPSConnection, HTTPException
import re


class UpdateUnavailable(Exception):
    pass


def check_release(current):
    client = HTTPSConnection('github.com', timeout=5)
    try:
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
    except (HTTPException, OSError) as exc:
        raise UpdateUnavailable() from exc
    finally:
        client.close()
