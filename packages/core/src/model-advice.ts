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
    const tokens = mean(
      complete.map((r) => (r.input === null || r.output === null ? null : r.input + r.output)),
    );
    const quality = complete.length ? passed / complete.length : 0;
    return {
      name,
      real,
      count: samples.length,
      complete: complete.length,
      passed,
      quality,
      speed,
      cost,
      tokens,
    };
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
    order.every((r) => r.complete === r.count) &&
    best[preference] !== order[1]![preference] &&
    (preference === 'quality' || best.quality === Math.max(...order.map((r) => r.quality)))
      ? best.name
      : null;
  return { rows, suggested };
}

export type RoutingPolicy = {
  mode: 'manual' | 'speed' | 'quality' | 'balanced' | 'cost';
  candidate?: string;
  currentRate?: number;
  candidateRate?: number;
};
type Observation = { model: string; caseId: string; pass: boolean | null; ms: number; tokens: number | null };
export function chooseObservedModel(current: string, policy: RoutingPolicy, observations: Observation[]) {
  const candidate = policy.candidate;
  const stay = { model: current, mode: policy.mode, candidate, matched: 0 };
  if (!candidate || candidate === current || policy.mode === 'manual') return stay;
  const buckets = new Map<string, Map<string, Observation>>();
  for (const sample of observations) {
    if (sample.ms < 0 || ![candidate, current].includes(sample.model)) continue;
    const samples = buckets.get(sample.caseId) ?? new Map<string, Observation>();
    if (!samples.has(sample.model)) samples.set(sample.model, sample);
    buckets.set(sample.caseId, samples);
  }
  const pairs = [...buckets.values()].filter((pair) => pair.size === 2 && [...pair.values()].every(s=>s.pass!==null));
  if (pairs.length < 3) return { ...stay, matched: pairs.length };
  const metrics = (model: string, rate?: number) => {
    const samples = pairs.map((pair) => pair.get(model)!);
    return {
      passed: samples.filter((s) => s.pass).length,
      ms: samples.reduce((n, s) => n + s.ms, 0),
      cost:
        rate !== undefined && samples.every((s) => s.tokens !== null)
          ? samples.reduce((n, s) => n + (s.tokens! * rate) / 1e6, 0)
          : null,
    };
  };
  const a = metrics(current, policy.currentRate),
    b = metrics(candidate, policy.candidateRate);
  const faster = b.ms < a.ms;
  const cheaper = b.cost !== null && a.cost !== null && b.cost < a.cost;
  const win =
    b.passed > 0 &&
    b.passed >= a.passed &&
    (policy.mode === 'quality'
      ? b.passed > a.passed
      : policy.mode === 'speed'
        ? faster
        : policy.mode === 'cost'
          ? cheaper
          : b.passed > a.passed
            ? b.ms <= a.ms
            : faster && cheaper);
  return { ...stay, model: win ? candidate : current, matched: pairs.length, current: a, alternative: b };
}
