"""Assemble the dependency-free, synthetic GitHub Pages demonstration."""
from pathlib import Path
import argparse
import shutil


ROOT = Path(__file__).resolve().parent.parent
VENDOR = ('three.module.js', 'three.core.js', 'OrbitControls.js')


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
    shutil.copyfile(ROOT / 'web' / 'scene.js', destination / 'scene.js')
    shutil.copyfile(ROOT / 'web' / 'vendor' / 'THREE-LICENSE.txt', destination / 'THREE-LICENSE.txt')
    for name in VENDOR:
        shutil.copyfile(ROOT / 'web' / 'vendor' / name, vendor / name)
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
