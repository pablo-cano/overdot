type TrialRow = { id: string; state: string; pass: boolean | null; unknown: boolean };

export function trialLabel(row: TrialRow) {
  if (row.state === 'failed') return 'Tasks.status.failed';
  if (row.state === 'cancelled') return 'Tasks.status.cancelled';
  if (row.state !== 'completed') return 'Learn.running';
  if (row.unknown || row.pass === null) return 'Workflows.missingEvidence';
  return row.pass ? 'Practice.pass' : 'Practice.fail';
}

export function regression(a: TrialRow, b?: TrialRow) {
  return a.id === b?.id && trialLabel(a) === 'Practice.pass' && trialLabel(b) === 'Practice.fail';
}
