import { Temporal } from '@js-temporal/polyfill';
import { automationLimits, type AutomationRule, type MissedPolicy } from './automation';

const minute = 60_000;

function instant(date: Temporal.PlainDate, time: string, zone: string) {
  const local = date.toPlainDateTime(Temporal.PlainTime.from(time));
  const first = local.toZonedDateTime(zone, { disambiguation: 'earlier' });
  return first.toPlainDateTime().equals(local) ? first.epochMilliseconds : null;
}

export function nextOccurrence(rule: AutomationRule, zone: string, anchor: number, after: number): number | null {
  if (rule.kind==='event') return null;
  if (rule.kind === 'interval') {
    const period = rule.minutes * minute;
    return anchor + Math.max(1, Math.floor((after - anchor) / period) + 1) * period;
  }
  if (rule.kind === 'once') {
    const due = instant(Temporal.PlainDate.from(rule.date), rule.time, zone);
    return due !== null && due > after ? due : null;
  }
  const first = Temporal.Instant.fromEpochMilliseconds(after).toZonedDateTimeISO(zone).toPlainDate();
  for (let distance = 0; distance <= 370; distance++) {
    const date = first.add({ days: distance });
    if (rule.kind === 'weekdays' && date.dayOfWeek > 5) continue;
    if (rule.kind === 'weekly' && date.dayOfWeek !== rule.day) continue;
    if(rule.kind==='multi'&&!rule.days.includes(date.dayOfWeek))continue;
    if (rule.kind === 'monthly' && date.day !== rule.day) continue;
    const due = instant(date, rule.time, zone);
    if (due !== null && due > after) return due;
  }
  return null;
}

export function dueOccurrences(rule: AutomationRule, zone: string, anchor: number, cursor: number, now: number, missed: MissedPolicy) {
  const end = missed.kind === 'skip' && missed.until ? Date.parse(missed.until) : Infinity;
  const cutoff = now - minute * (missed.kind === 'skip' ? automationLimits.graceMinutes : automationLimits.windowHours * 60);
  let candidate = cursor >= cutoff ? cursor : nextOccurrence(rule, zone, anchor, cutoff - 1);
  const candidates: number[] = [];
  while (candidate !== null && candidate <= now && candidate <= end && candidates.length < 100) {
    candidates.push(candidate);
    candidate = nextOccurrence(rule, zone, anchor, candidate);
  }
  const due = candidates.slice(missed.kind === 'skip' ? -1 : -missed.limit);
  const next = nextOccurrence(rule, zone, anchor, now);
  return { due, skipped: cursor <= now && !due.includes(cursor) ? cursor : null, next: next !== null && next <= end ? next : null };
}
