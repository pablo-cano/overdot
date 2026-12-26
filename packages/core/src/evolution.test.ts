import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewValues, reviewCsv, type ReviewField } from './field-review';

test('Field evidence, OCR corrections, repeated rows and cross-field checks', () => {
  const base: ReviewField = {
    label: 'Net',
    kind: 'amount',
    column: 1,
    minimum: '',
    checked: false,
    correction: '',
  };
  const text = 'Net: 1.025,50 €\nTotal | 920 | 5%\nTotal | 990 | 5%\nDate: 01/02/2026\nMass: 5 kg';
  const fields: ReviewField[] = [
    base,
    { ...base, label: 'Total', minimum: 'Net' },
    { ...base, label: 'Date', kind: 'date' },
    { ...base, label: 'Mass', kind: 'unit' },
    { ...base, label: 'Other' },
  ];
  assert.deepEqual(
    reviewValues(text, fields, true).map((f) => f.issue),
    [null, 'conflict', 'ambiguous', null, 'missing'],
  );
  assert.ok(reviewValues(text, fields, true).every((f) => f.state === 'pending'));
  fields[1]!.checked = true;
  fields[1]!.correction = '999';
  assert.equal(reviewValues(text, fields, true)[1]?.issue, 'rule');
  fields[1]!.correction = '1090.00';
  const row = reviewValues(text, fields, true)[1]!;
  assert.equal(row.state, 'corrected');
  assert.equal(row.evidence[1]?.line, 3);
  assert.equal(
    reviewValues(text, [{ ...base, label: 'Total', column: 2, kind: 'percent' }], false)[0]?.value,
    '5%',
  );
  assert.equal(reviewCsv([['=SUM(A1)', '"']]), `"'=SUM(A1)",""""`);
});

import { caseChange } from './learning';
import { assessReply } from './workflows';
test('Classify corrected answers without calling missing observations failures', () => {
  const first = assessReply('Total 100 EUR', '1090 EUR').pass;
  const second = assessReply('Total 1090 EUR', '1090 EUR').pass;
  assert.equal(caseChange(first, second), 'improved');
  assert.equal(caseChange(second, first), 'regressed');
  assert.equal(caseChange(second, null), 'unknown');
});
