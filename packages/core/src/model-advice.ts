export type ModelRecord = {
  id: string;
  revision: number;
  config: string;
  language: string;
  category: string;
  agent: string;
  project: string | null;
  provider: string;
  model: string | null;
  input: number | null;
  output: number | null;
  ms: number | null;
  pass: boolean | null;
  state: string;
  requests: number;
};
export type RatePair = { input: string; output: string };
export type Preference = 'quality' | 'speed' | 'cost';
export const comparisonKey = (r: ModelRecord) =>
  [r.agent, r.project, r.id, r.revision, r.language, r.config].join('/');
function mean(values: (number | null)[]) {
  if (!values.length || values.includes(null)) return null;
  return values.reduce<number>((sum, n) => sum + (n ?? 0), 0) / values.length;
}
export function compareModels(
  records: ModelRecord[],
  key: string,
  preference: Preference,
  rates: Record<string, RatePair>,
) {
  const grouped = new Map<string, ModelRecord[]>();
  for (const record of records) {
    if (comparisonKey(record) !== key || !['completed', 'failed'].includes(record.state)) continue;
    if (record.provider !== 'deterministic' && (!record.model || !record.requests)) continue;
    const name = record.provider + (record.model ? '/' + record.model : '');
    grouped.set(name, [...(grouped.get(name) ?? []), record]);
  }
  const rows = [...grouped].map(([name, samples]) => {
    const real = samples[0]!.provider !== 'deterministic';
    const complete = samples.filter((r) => r.pass !== null && r.state === 'completed');
    const passed = complete.filter((r) => r.pass).length;
    const pair = rates[name];
    const cost =
      real && pair && [pair.input, pair.output].every((v) => /^\d{1,6}(?:\.\d{1,8})?$/u.test(v))
        ? mean(
            samples.map((r) =>
              r.input === null || r.output === null
                ? null
                : (r.input * Number(pair.input) + r.output * Number(pair.output)) / 1e6,
            ),
          )
        : null;
    const speed = mean(complete.map((r) => r.ms));
    const tokens = mean(complete.map((r) => (r.input === null || r.output === null ? null : r.input + r.output)));
    const quality = passed / samples.length;
    return { name, real, count: samples.length, complete: complete.length, passed, quality, speed, cost, tokens };
  });
  const available = rows.filter((r) => r.real);
  const order = available
    .filter((r) => r[preference] !== null)
    .sort((a, b) => (preference === 'quality' ? b.quality - a.quality : a[preference]! - b[preference]!));
  const best = order[0];
  const suggested =
    best &&
    best.passed &&
    order.length === available.length &&
    order.length > 1 &&
    order.every((r) => r.complete > 0) &&
    best[preference] !== order[1]![preference] &&
    (preference === 'quality' || best.quality === Math.max(...order.map((r) => r.quality)))
      ? best.name
      : null;
  return { rows, suggested };
}
