"""Assemble the dependency-free, synthetic GitHub Pages demonstration."""
from pathlib import Path
import argparse
import base64
import json
import shutil


ROOT = Path(__file__).resolve().parent.parent
VENDOR = ('three.module.js', 'three.core.js', 'OrbitControls.js')
PREVIEWS = ('netspace-groups.png', 'netspace-activity.png')


def data_uri(data, media_type):
    return 'data:' + media_type + ';base64,' + base64.b64encode(data).decode('ascii')


def write_offline(site):
    """Use import maps to bundle the same local modules for browsers opened via file://."""
    def read(name):
        return (site / name).read_text(encoding='utf-8')

    def module(source):
        return data_uri(source.encode('utf-8'), 'text/javascript')

    # Relative imports have no base path inside a data URL. Bare specifiers share
    # a single instance of Three.js across the renderer and the controls.
    renderer = read('vendor/three.module.js').replace("'./three.core.js'", "'three-core'")
    scene = read('scene.js').replace("'./vendor/OrbitControls.js'", "'orbit-controls'")
    imports = {'three-core': module(read('vendor/three.core.js')), 'three': module(renderer),
               'orbit-controls': module(read('vendor/OrbitControls.js')), 'scene': module(scene),
               'brief': module(read('assets/brief.js')), 'day-details': module(read('assets/day-details.js'))}
    script = read('assets/static-demo.js').replace("'../scene.js'", "'scene'")
    script = script.replace("'./brief.js'", "'brief'")
    script = script.replace("'./day-details.js'", "'day-details'")
    html = read('index.html')
    start = html.index('  <link rel="icon"')
    head = ('  <style>' + read('assets/static-demo.css') + read('assets/brief.css') + '</style>\n'
            '  <script type="importmap">' + json.dumps({'imports': imports}) + '</script>\n'
            '  <script type="module">' + script + '</script>\n')
    html = html[:start] + head + html[html.index('</head>'):]
    for name in PREVIEWS:
        uri = data_uri((site / 'assets' / name).read_bytes(), 'image/png')
        html = html.replace('./assets/' + name, uri)
    html = html.replace('</body>', '<!-- Three.js\n' + read('THREE-LICENSE.txt') + '-->\n</body>')
    (site / 'NetSpace-Demo.html').write_text(html, encoding='utf-8')


def build(destination):
    destination.mkdir(parents=True, exist_ok=True)
    assets = destination / 'assets'
    vendor = destination / 'vendor'
    assets.mkdir(exist_ok=True)
    vendor.mkdir(exist_ok=True)
    shutil.copyfile(ROOT / 'static_demo' / 'index.html', destination / 'index.html')
    shutil.copyfile(ROOT / 'assets' / 'netspace.ico', destination / 'favicon.ico')
    shutil.copyfile(ROOT / 'static_demo' / 'static-demo.css', assets / 'static-demo.css')
    shutil.copyfile(ROOT / 'static_demo' / 'static-demo.js', assets / 'static-demo.js')
    for name in ('brief.css', 'brief.js', 'day-details.js'):
        shutil.copyfile(ROOT / 'web' / name, assets / name)
    shutil.copyfile(ROOT / 'web' / 'scene.js', destination / 'scene.js')
    shutil.copyfile(ROOT / 'web' / 'vendor' / 'THREE-LICENSE.txt', destination / 'THREE-LICENSE.txt')
    for name in VENDOR:
        shutil.copyfile(ROOT / 'web' / 'vendor' / name, vendor / name)
    for name in PREVIEWS:
        shutil.copyfile(ROOT / 'docs' / 'images' / name, assets / name)
    write_offline(destination)
    return destination


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='dist/static-site')
    args = parser.parse_args()
    destination = Path(args.output).resolve()
    build(destination)
    print('Created static demo at {}'.format(destination))


if __name__ == '__main__':
    main()
