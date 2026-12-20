import json
import os
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parents[2]


def build(directory):
    subprocess.run(['node', '--import', 'tsx', here.parent / 'art.mjs', directory, '--windows'], cwd=root, check=True)
    version = json.loads((directory / 'windows/resources/app/package.json').read_text(encoding='utf-8'))['version']
    languages = json.loads((directory / 'languages.json').read_text(encoding='utf-8'))
    ids = {'en': 1033, 'es': 1034, 'de': 1031, 'fr': 1036, 'it': 1040, 'ko': 1042}
    errors = []
    keys = ('CloseFirst installTitle destination browse terms licenseHeading licenseText begin badPath resume keep wipe wipeText confirmErase eraseAction '
            'eraseFailed bye byeText improve improveText returnTitle returnText language '
            'chat chatText files filesText tasks tasksText install removing remove removeText uninstall cancel').split()
    with (directory / 'translations.h').open('w', encoding='utf-8') as header:
        license_text = (root / 'LICENSE').read_text(encoding='utf-8').strip().replace('\n\n', '\r\r').replace('\n', ' ').replace('\r', '\r\n')
        print('static const wchar_t productLabel[] = L' + json.dumps('overdot   v' + version) + ';', file=header)
        print('static const wchar_t licenseText[] = L' + json.dumps(license_text, ensure_ascii=False) + ';', file=header)
        print('typedef struct { int id; const wchar_t *code, *name;', file=header)
        for key in keys:
            print(f'const wchar_t *{key};', file=header)
        print('} Strings;\nstatic const Strings languages[] = {', file=header)
        for option in languages:
            locale, native_name = option['value'], option['label']
            copy = json.loads((root / 'apps/web/src/messages' / f'{locale}.json').read_text(encoding='utf-8'))
            source = {**copy['Welcome'], 'cancel': copy['Common']['cancel'], 'language': copy['Common']['language']}
            for name in ['RuntimeFailed', 'CloseFirst', 'un.CloseFirst']:
                label = source[name.split('.')[-1]].replace('$', '$$').replace('"', '$\\"')
                errors.append(f'LangString {name} {ids[locale]} "{label}"')
            values = ','.join('L' + json.dumps(source[key], ensure_ascii=False) for key in keys)
            print(f'{{ {ids[locale]}, L"{locale}", L"{native_name}", {values} }},', file=header)
        print('};', file=header)
    (directory / 'errors.nsh').write_text('\n'.join(errors) + '\n', encoding='utf-8-sig')
    font = here / 'fonts/OverdotSetupKR.otf'
    icon = directory / 'windows/overdot.ico'
    (directory / 'images.rc').write_text(f'106 RCDATA "{font}"\n105 RCDATA "language.raw"\n104 ICON "{icon}"\n' + ''.join(f'{101+i} RCDATA "scene{i}.raw"\n' for i in range(3)))
    subprocess.run(['x86_64-w64-mingw32-windres', '--preprocessor=cat', 'images.rc', 'images.o'], cwd=directory, check=True)
    subprocess.run([os.environ.get('MINGW_CC', 'x86_64-w64-mingw32-gcc'), '-Os', '-Wall', '-Werror', '-shared',
                    '-s', '-I.', str(here / 'panel.c'), 'images.o', '-o', 'OverdotPanel.dll', '-lgdi32', '-lcomctl32',
                    '-lmsimg32', '-lshlwapi', '-lole32', '-luuid'], cwd=directory, check=True)


if __name__ == '__main__':
    build(Path(sys.argv[1]).resolve())
