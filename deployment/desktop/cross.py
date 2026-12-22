import argparse
import json
import plistlib
import shutil
import struct
import subprocess
import sys
import zipfile
from pathlib import Path, PureWindowsPath

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
for name in ['linux', 'archives', 'build']:
    parser.add_argument(name, type=Path)
mode = parser.add_mutually_exclusive_group(required=True)
mode.add_argument('--signed', action='store_true')
mode.add_argument('--unsigned-preview', action='store_true')
mode.add_argument('--store-only', action='store_true')
options = parser.parse_args()
linux, archives, build = options.linux.resolve(), options.archives.resolve(), options.build.resolve()
version = json.loads((linux / 'resources/app/package.json').read_text())['version']
if version != json.loads((here.parents[1] / 'package.json').read_text())['version']:
    raise ValueError('Use a matching desktop release tree.')
release = linux.parent
windows = build / 'windows'
apple = build / 'darwin'
installer = release / f'Overdot-{version}-Setup-x64.exe'
bundle = release / f'Overdot-{version}-mac-arm64.zip'


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def extract(archive, target, folder='package'):
    target.mkdir(parents=True, exist_ok=True)
    run('tar', 'xzf', archives / archive, '-C', target,
        f'--strip-components={len(folder.split("/"))}', folder)


def flatten(source, target, arch):
    modules = target / 'node_modules'
    ignore = shutil.ignore_patterns('node_modules')
    shutil.copytree(source, target, ignore=ignore)
    packages = {}
    for folder in sorted((source / 'node_modules/.pnpm').glob('*/node_modules')):
        for module in [*folder.glob('@*/*'), *folder.glob('[!@.]*')]:
            if module.is_symlink() or not module.is_dir():
                continue
            name = module.relative_to(folder).as_posix()
            if name.startswith(('@img/sharp-', '@esbuild/')):
                continue
            packages.setdefault(name, []).append(module)

    duplicates = {name for name, paths in packages.items() if len(paths) > 1}
    primary = {name: paths[0] for name, paths in packages.items()}
    for name in duplicates:
        link = source / 'node_modules' / name
        if link.is_symlink():
            primary[name] = link.resolve(strict=True)

    def install(name, module, dest):
        shutil.copytree(module, dest, ignore=ignore)
        siblings = module.parents[name.count('/')]
        for dep in duplicates:
            link = siblings / dep
            if link.is_symlink() and link.resolve(strict=True) != primary[dep]:
                install(dep, link.resolve(), dest / 'node_modules' / dep)

    for name, module in primary.items():
        install(name, module, modules / name)
    aliases = Path('apps/web/.next/node_modules')
    for link in (source / aliases).glob('*'):
        install(link.resolve().name, link.resolve(), target / aliases / link.name)
    if 'sharp' in packages:
        extract(f'img-sharp-{arch}-0.35.6.tgz', modules / f'@img/sharp-{arch}')
        if arch == 'darwin-arm64':
            extract('img-sharp-libvips-darwin-arm64-1.3.5.tgz', modules / '@img/sharp-libvips-darwin-arm64')
    if 'esbuild' in packages:
        extract(f'esbuild-{arch}-0.28.2.tgz', modules / f'@esbuild/{arch}')


def populate(resources, arch):
    (resources / 'default_app.asar').unlink()
    shutil.copytree(linux / 'resources/app', resources / 'app')
    runtime = resources / 'runtime'
    runtime.mkdir()
    source = linux / 'resources/runtime'
    for file in source.iterdir():
        if file.is_file() and file.name not in {'node', 'NODE-LICENSE'}:
            shutil.copy(file, runtime)
    for service in ('worker', 'web'):
        flatten(source / service, runtime / service, arch)
    postgres = 'embedded-postgres-' + arch.replace('win32', 'windows') + '-18.7.0-beta.19.tgz'
    extract(postgres, runtime / 'pgsql', 'package/native')
    run('tar', 'xzf', archives / postgres, '-C', runtime / 'pgsql', '--strip-components=1', 'package/LICENSE.md')
    if any(p.is_symlink() or p.name.startswith('.env') for p in runtime.rglob('*')):
        raise ValueError('Unexpected link or environment file')
    return runtime


def win32():
    run('unzip', '-q', archives / 'electron-v45.8.2-win32-x64.zip', '-d', windows)
    run('node', here / 'windows/brand.mjs', windows, version)
    runtime = populate(windows / 'resources', 'win32-x64')
    with zipfile.ZipFile(archives / 'node-v22.24.0-win-x64.zip') as node:
        for path, dest in [('node.exe', 'node.exe'), ('LICENSE', 'NODE-LICENSE')]:
            (runtime / dest).write_bytes(node.read('node-v22.24.0-win-x64/' + path))
    if options.store_only:
        return
    signer = here / 'windows/sign.py'
    signing = []
    if options.signed:
        run(sys.executable, signer, windows / 'Overdot.exe')
        signing = [f'-DSIGNER={signer}']
    manifest = build / 'uninstall.nsh'
    with manifest.open('w', encoding='utf-8') as output:
        for path in sorted(windows.rglob('*'), reverse=True):
            name = str(PureWindowsPath(path.relative_to(windows)))
            verb = 'RMDir' if path.is_dir() else 'Delete'
            print(f'{verb} "$INSTDIR\\{name.replace("$", "$$")}"', file=output)
    run(sys.executable, here / 'windows/build.py', build)
    if options.signed:
        run(sys.executable, signer, build / 'OverdotPanel.dll')
    run('makensis', '-V2', *signing, f'-DPANEL={build}', f'-DSOURCE={windows}',
        f'-DMANIFEST={manifest}', f'-DVERSION={version}', f'-DOUTPUT={installer}', here / 'windows/installer.nsi')
    if options.signed:
        run(sys.executable, signer, installer)
    print(installer)


def darwin():
    run('unzip', '-q', archives / 'electron-v45.8.2-darwin-arm64.zip', '-d', apple)
    app = apple / 'Overdot Community.app'
    (apple / 'Electron.app').rename(app)
    info = app / 'Contents/Info.plist'
    settings = plistlib.loads(info.read_bytes())
    settings.update(CFBundleName='Overdot Community', CFBundleDisplayName='Overdot Community',
                    CFBundleIdentifier='app.overdot.community', CFBundleShortVersionString=version,
                    CFBundleVersion=version, CFBundleIconFile='overdot.icns')
    messages = json.loads((linux / 'resources/app/messages.json').read_text())
    settings['NSMicrophoneUsageDescription'] = messages['en']['microphone']
    for language, labels in messages.items():
        localized = app / 'Contents/Resources' / (language + '.lproj')
        localized.mkdir(exist_ok=True)
        (localized / 'InfoPlist.strings').write_text('"NSMicrophoneUsageDescription" = ' + json.dumps(labels['microphone'], ensure_ascii=False) + ';', encoding='utf-16')
    info.write_bytes(plistlib.dumps(settings))
    resources = app / 'Contents/Resources'
    png = (linux / 'resources/app/icon.png').read_bytes()
    (resources / 'overdot.icns').write_bytes(struct.pack('>4sI4sI', b'icns', len(png)+16, b'ic09', len(png)+8) + png)
    for file in ('LICENSE', 'LICENSES.chromium.html'):
        shutil.copy(apple / file, resources / ('Electron-' + file))
    runtime = populate(resources, 'darwin-arm64')
    node = 'node-v22.24.0-darwin-arm64'
    run('tar', 'xzf', archives / (node + '.tar.gz'), '-C', runtime, '--strip-components=2', node + '/bin/node')
    with (runtime / 'NODE-LICENSE').open('wb') as license:
        subprocess.run(['tar', 'xOzf', archives / (node + '.tar.gz'), node + '/LICENSE'], check=True, stdout=license)
    run('zip', '-qyr', '-1', bundle, app.name, cwd=apple)
    print(bundle)


if __name__ == '__main__':
    if not options.store_only and (installer.exists() or bundle.exists()):
        raise FileExistsError('Use a clean release directory')
    build.mkdir()
    run('sha256sum', '-c', here / 'distributions.sha256', cwd=archives)
    win32()
    if not options.store_only:
        darwin()
