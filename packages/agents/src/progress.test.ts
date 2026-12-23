import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readProgress } from './progress';

test('compare completed reads within one attempt only', () => {
  const progress = readProgress();
  assert.ok(progress('catalog','A','1'));
  assert.ok(progress('catalog','A','2'));
  assert.ok(progress('catalog','B','2'));
  assert.ok(progress('count','A','2'));
  assert.equal(progress('catalog','A','2'),false);
  assert.ok(readProgress()('catalog','A','2'));
});
