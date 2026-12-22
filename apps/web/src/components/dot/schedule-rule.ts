import { inferRule } from '@overdot/core';

export function scheduleFrom(text: string, zone: string) {
  const words: Record<string, string> = {
    uno: '1',
    una: '1',
    dos: '2',
    tres: '3',
    cuatro: '4',
    cinco: '5',
    seis: '6',
    siete: '7',
    ocho: '8',
    nueve: '9',
    diez: '10',
    once: '11',
    doce: '12',
    four: '4',
    vier: '4',
    quatre: '4',
    quattro: '4',
    nine: '9',
    neuf: '9',
    neun: '9',
    nove: '9',
  };
  const normalized = text
    .toLowerCase()
    .replace(
      /\b(una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|four|vier|quatre|quattro|nine|neuf|neun|nove)\b/gu,
      (m) => words[m] ?? m,
    );
  const runs = Number(normalized.match(/(\d{1,3})\s*(?:semanas?|weeks?|wochen?|semaines?|settiman[ae]|주)/u)?.[1]);
  const rule = inferRule(normalized, zone);
  if (!rule || rule.kind !== 'weekly') return;
  return { rule, runs: runs > 0 && runs <= 100 ? runs : undefined };
}

export function proposedDay(text: string, zone: string) {
  const guess = inferRule(text + ' 00:00', zone);
  return guess?.kind === 'weekly' ? guess.day : undefined;
}
