import { inferRule, mentionedWeekdays, weekCount } from '@overdot/core';

export function scheduleFrom(text: string, zone: string) {
  const rule = inferRule(text, zone);
  if (rule?.kind === 'weekly' || rule?.kind === 'multi' || rule?.kind === 'weekdays') {
    const weeks = weekCount(text);
    const count = rule.kind === 'weekly' ? 1 : rule.kind === 'weekdays' ? 5 : rule.days.length;
    return { rule, runs: weeks && weeks * count };
  }
}

export function proposedDay(text: string) {
  const days = mentionedWeekdays(text);
  if (days.length === 1) return days[0];
}
