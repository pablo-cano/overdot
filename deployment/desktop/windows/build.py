import json
import os
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parents[2]


def build(directory):
    languages = {'en': 9, 'es': 10, 'de': 7, 'fr': 12, 'it': 16, 'ko': 18}
    ids = {'en': 1033, 'es': 1034, 'de': 1031, 'fr': 1036, 'it': 1040, 'ko': 1042}
    errors = []
    keys = 'chat chatText files filesText tasks tasksText install removing remove removeText uninstall cancel'.split()
    with (directory / 'translations.h').open('w', encoding='utf-8') as header:
        print('typedef struct {', file=header)
        for key in keys:
            print(f'const wchar_t *{key};', file=header)
        print('} Strings;\nstatic const Strings *stringsFor(int language) {', file=header)
        for locale, lang_id in languages.items():
            copy = json.loads((root / 'apps/web/src/messages' / f'{locale}.json').read_text(encoding='utf-8'))
            source = {**copy['Welcome'], 'cancel': copy['Common']['cancel']}
            for name in ['RuntimeFailed', 'un.CloseFirst']:
                label = source[name.split('.')[-1]].replace('$', '$$').replace('"', '$\\"')
                errors.append(f'LangString {name} {ids[locale]} "{label}"')
            values = ','.join('L' + json.dumps(source[key], ensure_ascii=False) for key in keys)
            print(f'static const Strings {locale} = {{ {values} }};', file=header)
            print(f'if (language == {lang_id}) return &{locale};', file=header)
        print('return &en;\n}', file=header)
    (directory / 'errors.nsh').write_text('\n'.join(errors) + '\n', encoding='utf-8-sig')
    subprocess.run(['node', '--import', 'tsx', here.parent / 'art.mjs', directory, '--windows'], cwd=root, check=True)
    (directory / 'images.rc').write_text(''.join(f'{101+i} RCDATA "scene{i}.raw"\n' for i in range(3)))
    subprocess.run(['x86_64-w64-mingw32-windres', '--preprocessor=cat', 'images.rc', 'images.o'], cwd=directory, check=True)
    subprocess.run([os.environ.get('MINGW_CC', 'x86_64-w64-mingw32-gcc'), '-Os', '-Wall', '-Werror', '-shared',
                    '-s', '-I.', str(here / 'panel.c'), 'images.o', '-o', 'OverdotPanel.dll', '-lgdi32', '-lcomctl32',
                    '-lmsimg32'], cwd=directory, check=True)


if __name__ == '__main__':
    build(Path(sys.argv[1]).resolve())
