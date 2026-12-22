import { inferRule, mentionedWeekdays, weekCount } from '@overdot/core';

export function scheduleFrom(text: string, zone: string) {
  const rule = inferRule(text, zone);
  if (rule?.kind === 'weekly') return { rule, runs: weekCount(text) };
}

export function proposedDay(text: string) {
  const days = mentionedWeekdays(text);
  if (days.length === 1) return days[0];
}
