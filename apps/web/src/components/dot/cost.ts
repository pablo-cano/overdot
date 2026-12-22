import type { BudgetRow, ModelUsage } from '@overdot/core';

export function remaining(rows: Pick<BudgetRow, 'limit' | 'used'>[]) {
  const available = rows.flatMap((row) => (row.limit === null ? [] : [Math.max(0, row.limit - row.used)]));
  return available.length ? Math.min(...available) : null;
}

export type Rates = { input: string; output: string; cached: string };

function rate(text: string) {
  const value = text.trim().replace(',', '.');
  return /^(?:[0-9]{1,7}(?:\.[0-9]{1,8})?|\.[0-9]{1,8})$/.test(value) ? Number(value) : NaN;
}

export function canPrice(
  usage: ModelUsage | null | undefined,
  requests: number,
): usage is ModelUsage & { inputTokens: number; outputTokens: number } {
  if (!usage || requests !== 1 || usage.calls !== requests) return false;
  const { inputTokens: input, outputTokens: output, cachedInputTokens: cached } = usage;
  return (
    input !== null &&
    output !== null &&
    [input, output, cached ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    (cached ?? 0) <= input
  );
}

export function estimateUSD(usage: ModelUsage | null | undefined, requests: number, rates: Rates) {
  if (!canPrice(usage, requests)) return null;
  const cached = usage.cachedInputTokens ?? 0;
  const total =
    (usage.inputTokens - cached) * rate(rates.input) +
    usage.outputTokens * rate(rates.output) +
    (cached ? cached * rate(rates.cached) : 0);
  return Number.isFinite(total) ? total / 1e6 : null;
}
