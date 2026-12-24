import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { regression, trialLabel } from './trial-label';

test('Learning marks only a proven failure in the same comparison as a regression', () => {
  const a = { id: 'case', state: 'completed', pass: true, unknown: false };
  for (const [state, unknown, expected] of [
    ['completed', true, 'Workflows.missingEvidence'],
    ['running', false, 'Learn.running'],
    ['cancelled', false, 'Tasks.status.cancelled'],
    ['failed', false, 'Tasks.status.failed'],
    ['completed', false, 'Practice.fail'],
  ] as const) {
    const b = { ...a, state, pass: false, unknown };
    assert.equal(trialLabel(b), expected);
    assert.equal(regression(a,b), expected === 'Practice.fail');
    assert.equal(regression(a,{ ...b, id: 'other' }), false);
  }
  assert.equal(regression(a), false);
});
