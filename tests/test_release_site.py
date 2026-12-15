from pathlib import Path
import re
import unittest
from tempfile import TemporaryDirectory

from tools.build_static_demo import build


class ReleaseSiteTests(unittest.TestCase):
    def test_site_build_also_offers_a_self_contained_preview(self):
        with TemporaryDirectory() as temp:
            root = build(Path(temp))
            html = (root / 'NetSpace-Demo.html').read_text('utf-8')
            self.assertIn('Permission is hereby granted', html)
            self.assertIn('data:text/javascript;base64,', html)
            self.assertEqual(html.count('data:image/png;base64,'), 2)
            self.assertNotIn('src="./', html)
            self.assertNotIn('href="./', html)
            self.assertNotIn('/api/', html)
            for name in ('index.html', 'NetSpace-Demo.html'):
                content = (root / name).read_text('utf-8')
                self.assertIn('id="try-brief"', content, 'The sample report needs an accessible entry point')
                self.assertIn('NetSpace-Setup-x64.msi', content)
                self.assertIn('NetSpace-Windows-x64.zip', content)

    def test_release_assets_match_workflow_and_public_downloads(self):
        root = Path(__file__).resolve().parents[1]
        workflow = (root / '.github/workflows/windows-release.yml').read_text('utf-8')
        assets = set(re.findall(r"'dist/release/(NetSpace[\w.\-]+)'", workflow))
        self.assertEqual(assets, {'NetSpace.exe', 'NetSpace-Setup-x64.msi', 'NetSpace-Windows-x64.zip',
                                  'NetSpace-Source.zip', 'NetSpace-Demo.html', 'NetSpace-SHA256.txt'})
        for path in ('README.md', 'static_demo/index.html'):
            links = set(re.findall(r'releases/latest/download/([\w.\-]+)', (root / path).read_text('utf-8')))
            self.assertTrue({'NetSpace-Setup-x64.msi', 'NetSpace-Windows-x64.zip'} <= links <= assets)
