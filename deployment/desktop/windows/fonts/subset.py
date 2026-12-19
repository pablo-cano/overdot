import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

directory = Path(__file__).resolve().parent
messages = json.loads((directory.parents[3] / 'apps/web/src/messages/ko.json').read_text(encoding='utf-8'))
copy = ''.join(messages['Welcome'].values()) + messages['Common']['cancel'] + messages['Common']['language']
text = '한국어' + copy + ''.join(chr(i) for i in range(32, 127))
font = TTFont(sys.argv[1], fontNumber=1, recalcTimestamp=False)
if font['name'].getDebugName(6) != 'NotoSansCJKkr-Regular':
    raise ValueError('Expected Noto Sans CJK KR Regular')
options = subset.Options()
options.layout_features = []
options.name_IDs = ['*']
builder = subset.Subsetter(options)
builder.populate(text=text)
builder.subset(font)
family = 'Overdot Setup KR'
postscript = 'OverdotSetupKR-Regular'
names = {1: family, 3: postscript, 4: family, 6: postscript, 13: (directory / 'OFL.txt').read_text(encoding='utf-8')}
for entry in font['name'].names:
    if entry.nameID in names:
        entry.string = names[entry.nameID].encode(entry.getEncoding())
cff = font['CFF '].cff
cff.fontNames[0] = postscript
cff.topDictIndex[0].FamilyName = family
cff.topDictIndex[0].FullName = family
font.save(directory / 'OverdotSetupKR.otf')
