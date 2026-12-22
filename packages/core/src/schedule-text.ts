const numberWords = [
  'one un una uno une eins ein eine einen 한 하나',
  'two dos deux due zwei 두 둘',
  'three tres trois tre drei 세 셋',
  'four cuatro quatre quattro vier 네 넷',
  'five cinco cinq cinque funf 다섯',
  'six seis sei sechs 여섯',
  'seven siete sept sette sieben 일곱',
  'eight ocho huit otto acht 여덟',
  'nine nueve neuf nove neun 아홉',
  'ten diez dix dieci zehn 열',
  'eleven once onze undici elf 열한',
  'twelve doce douze dodici zwolf 열두',
];
const values = new Map(
  numberWords.flatMap((line, i) => line.split(' ').map((word) => [word, i + 1] as const)),
);
const number = (word: string) => values.get(word) ?? Number(word);
const weekdays = [
  'monday|lunes|lundi|montag|lunedi|월요일',
  'tuesday|martes|mardi|dienstag|martedi|화요일',
  'wednesday|miercoles|mercredi|mittwoch|mercoledi|수요일',
  'thursday|jueves|jeudi|donnerstag|giovedi|목요일',
  'friday|viernes|vendredi|freitag|venerdi|금요일',
  'saturday|sabado|samedi|samstag|sabato|토요일',
  'sunday|domingo|dimanche|sonntag|domenica|일요일',
].map((names) => new RegExp('(?:^|[^a-z])(?:' + names + ')s?(?![a-z])', 'u'));

export function scheduleText(text: string) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

export function mentionedWeekdays(text: string) {
  const s = scheduleText(text);
  return weekdays.flatMap((day, i) => (day.test(s) ? [i + 1] : []));
}

export function alternativeWeekdays(text: string) {
  const parts = scheduleText(text).split(/\b(?:o|or|ou|oder|oppure)\b|또는|아니면|이나/u);
  return parts.length > 1 && parts.filter((part) => mentionedWeekdays(part).length).length > 1;
}

export function unsupportedWeeklyPattern(text: string) {
  const s = scheduleText(text);
  if (!mentionedWeekdays(s).length) return false;
  return (
    /\b(?:mensual|cada mes|del mes|monthly|of (?:each|every|the) month|chaque mois|ogni mese|jeden monat|monats|monatlich|quincenal|biweekly|fortnightly|alternos?|alternate|except|excepto|salvo|sauf|ausser|tranne|until|hasta el|a partir (?:de|del)|starting (?:on|from))\b|매월|매달|격주|제외|\b\d{1,4}[/-]\d{1,2}(?:[/-]\d{1,4})?\b/u.test(
      s,
    ) ||
    /\b(?:cada|every|each|tous les|toutes les|ogni|jeden) (?:other|\d+|dos|two|deux|due|zwei|tres|three|trois|tre|drei|cuatro|four|quatre|quattro|vier)\b/u.test(
      s,
    ) ||
    /\b(?:each|every|cada|chaque|ogni|jede) (?:\w+ )?(?:months?|meses|mois|mesi|monate)\b/u.test(s) ||
    /\balle (?:\d+|zwei|drei|vier) (?:wochen|montage|dienstage|mittwoche|donnerstage|freitage|samstage|sonntage)\b/u.test(
      s,
    ) ||
    /(?:\d+|두|세)\s*주마다/u.test(s)
  );
}

export function weekCount(text: string) {
  const s = scheduleText(text);
  if (
    /\b(?:last|past|previous|ultim[ao]s?|pasad[ao]s?|anteriores|hace|dernieres?|precedentes?|ultime|scorse|letzten|vergangenen) (?:\w+ )?(?:semanas?|weeks?|wochen?|semaines?|settiman[ae])\b|\b(?:semanas?|weeks?|wochen?|semaines?|settiman[ae]) (?:ago|atras|anteriores|pasadas|fa|dernieres)\b|(?:지난|최근)\s*\S*\s*주|주 전/u.test(
      s,
    )
  ) {
    const duration = s.match(
      /\b(?:durante|por|for|pendant|per|fur) (?:\w+ )+(?:semanas?|weeks?|wochen?|semaines?|settiman[ae])\b/u,
    );
    if (
      !duration ||
      duration[0] === s ||
      /\b(?:last|past|ultimas|letzten|dernieres|ultime)\b/u.test(duration[0])
    )
      return;
    return weekCount(duration[0]);
  }
  if (
    /\b(?:\w+) (?:o|or|ou|oder|oppure|to) \w+ (?:semanas?|weeks?|wochen?|semaines?|settiman[ae])\b|(?:주|\d+)(?:이나|나| 또는)\s*\S+주/u.test(
      s,
    )
  )
    return;
  if (
    /\b\d+\s*(?:[-–]|o|or|ou|oder|oppure|to)\s*\d+\s*(?:semanas?|weeks?|wochen?|semaines?|settiman[ae])\b/u.test(
      scheduleText(text),
    )
  )
    return;
  const counts = [
    ...scheduleText(text).matchAll(
      /(?<![\p{L}\d.,+\-])([a-z]+|\d+)\s*(?:semanas?|weeks?|wochen?|semaines?|settiman[ae])\b|(?<![\d.,+\-])(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*주(?!일)/gu,
    ),
  ]
    .map((match) => number(match[1] ?? match[2]!))
    .filter(Number.isInteger);
  if (counts.length !== 1) return;
  const count = counts[0]!;
  return count >= 1 && count <= 100 ? count : undefined;
}

export function scheduleClock(text: string) {
  const s = scheduleText(text)
    .replace(/\b(?:al |a |at )?(?:mediodia|noon|midi|mezzogiorno)\b/gu, '12:00')
    .replace(/\b(?:a |at )?(?:medianoche|midnight|minuit|mezzanotte)\b/gu, '00:00')
    .replace(/\b(a las?|at|um|alle|a|all['’])\s*([a-z]+)\b/gu, (all, prefix, word) =>
      values.has(word) && !(prefix === 'a' && /^(?:una?|uno|one)$/u.test(word))
        ? prefix + ' ' + number(word)
        : all,
    )
    .replace(/(열두|열한|아홉|여덟|일곱|여섯|다섯|한|두|세|네|열)\s*시/gu, (_, word) => number(word) + '시')
    .replace(/(\d)\s*([ap])\.?\s*m\.?\b/gu, '$1 $2m')
    .replace(/\b(?:half past|quarter past) (\d{1,2}|[a-z]+)\b/gu, (all, word) =>
      Number.isInteger(number(word)) ? number(word) + (all.startsWith('half') ? ':30' : ':15') : all,
    )
    .replace(/(\d{1,2})(?: heures?| uhr)? (?:y media|y treinta|et demie|e mezza|thirty)\b/gu, '$1:30')
    .replace(/(\d{1,2})(?: heures?)? (?:y cuarto|et quart|e un quarto|fifteen)\b/gu, '$1:15')
    .replace(/(\d{1,2})시\s*반/gu, '$1시 30분')
    .replace(/(\d{1,2})\s*(?:h|heures?|uhr)\s*(\d{2})\b/gu, '$1:$2');

  if (
    /\b(?:de|desde|from|entre|between|von|dalle) (?:las? |le )?\w+(?::\d+)? (?:a|hasta|to|y|and|bis|alle) (?:las? )?\w+\b/u.test(
      s,
    ) &&
    /\b(?:de|desde|from|entre|between|von|dalle) (?:las? |le )?(?:\d+|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b/u.test(
      s,
    )
  )
    return null;
  if (
    /\b(?:am|pm|manana|tarde|noche|morning|evening|matin|soir|mattina|sera|morgens|abends) (?:o|or|ou|oder|oppure)\b|오전.*오후|오후.*오전|\bmenos\s/u.test(
      s,
    )
  )
    return null;
  const matches = [
    ...s.matchAll(
      /(?<![\d:])([01]?\d|2[0-3])[:h]([0-5]\d)(?![\d:])|\b(?:a las?|at|um|alle|all['’]|a)\s+([01]?\d|2[0-3])(?=\b|h\b)(?![:h.]\d|\s*:\s*\d)|(?<!\d)([01]?\d|2[0-3])시(?:\s*([0-5]?\d)분)?|\b(1[0-2]|[1-9])(?= [ap]m\b)/gu,
    ),
  ];
  if (!matches.length) return;
  if (matches.length !== 1) return null;
  const m = matches[0]!;
  const end = m.index + m[0].length;
  const tail = s.slice(end).replace(/^\s*(?:h|heures?)\b/u, '');
  if (
    /^\s*(?:(?:am|pm|uhr|heures?)\b\.?\s*)?(?:[:.h]\s*\d|\d+분|(?:twenty|forty|fifty|y veinte|y diez|y cinco)\b|(?:o|or|ou|oder|oppure|y|and|et|und|e|menos|hasta|to|a|u)\s+(?:las?\s+)?(?:\d+|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|cuarto|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b|[-–]\s*\d)/u.test(
      tail,
    )
  )
    return null;
  let hour = Number(m[1] ?? m[3] ?? m[4] ?? m[6]);
  const before = s.slice(0, m.index);
  const pm =
    /오후\s*$/u.test(before) ||
    /^\s*(?:pm|de la tarde|de la noche|in the (?:afternoon|evening)|du soir|de l['’]apres-midi|(?:uhr )?(?:nachmittags|abends)|di (?:sera|pomeriggio))\b/u.test(
      tail,
    );
  const am =
    /오전\s*$/u.test(before) ||
    /^\s*(?:am|de la manana|de la madrugada|in the morning|du matin|(?:uhr )?morgens|di mattina)\b/u.test(
      tail,
    );
  if ((am || pm) && (hour > 12 || !hour || (am && pm))) return null;
  if (hour === 12 && (am || /^ de la noche\b/u.test(tail))) hour = 0;
  else if (hour < 12 && pm) hour += 12;
  return String(hour).padStart(2, '0') + ':' + (m[2] ?? m[5] ?? '00').padStart(2, '0');
}
