import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { assessReply } from './workflows';

test('Atlas distinguishes a conclusion from the scores',()=>{
  const scores='A = 21/24, B = 22/24\n';
  const expected='@trial {"winner":"B","page":3}';
  assert.ok(assessReply(scores+'gana B\n[p. 3]',expected).pass);
  assert.ok(!assessReply(scores+'gana A\n[p. 3]',expected).pass);
  assert.ok(!assessReply(scores+'gana B\n[p. 2]',expected).pass);
  assert.ok(assessReply('Empate','@trial {"winner":"tie"}').pass);
  assert.ok(assessReply('gana A','@trial {"winner":"A"}').pass);
  assert.ok(assessReply('',expected).unknown);
});
test('controlled calls require a complete trace',()=>{
  const read='read_catalog:ALPHA';
  const check=(calls?:string[])=>assessReply('','@trial {"calls":["read_catalog:ALPHA"]}','',calls);
  assert.ok(check([read]).pass);
  assert.ok(check().unknown);
  for(const trace of [[],[read,read],[read,'stage_review:BETA'],['read_catalog:BETA']])assert.equal(check(trace).pass,false);
});
test('localized numbers with explicit tolerance and unit',()=>{
  const rule='@trial {"quantity":{"value":1234.5,"unit":"kg","tolerance":0.01,"decimal":","}}';
  assert.ok(assessReply('1.234,50 kg',rule).pass);
  assert.ok(!assessReply('1.234,52 kg',rule).pass);
  assert.ok(!assessReply('1.234,50 g',rule).pass);
});

test('compare the entire signed quantity and never a trailing group', () => {
  const check = (text: string, value: number, decimal = ',') =>
    assessReply(text, '@trial ' + JSON.stringify({quantity:{value, unit:'kg', tolerance:0, decimal}})).pass;
  for (const sign of ['−', '-', '－']) {
    assert.equal(check(sign + '100 kg', 100), false);
    assert.ok(check(sign + '100 kg', -100));
    assert.ok(check(sign + ' 100 kg', -100));
  }
  for (const space of [' ', '\u00a0', '\u202f', '\u2009']) {
    const text = 'Total 1' + space + '234,50 kg';
    assert.ok(check(text, 1234.5));
    assert.equal(check(text, 234.5), false);
  }
  assert.ok(check('1,234.50 kg', 1234.5, '.'));
  assert.ok(check('−1.234,50 kg', -1234.5));
  for (const text of ['1 23,50 kg', '1.23,50 kg', '1e23,50 kg', '−−23,50 kg', '1 234.023,50 kg']) {
    assert.equal(check(text, 23.5), false, text);
  }
  assert.equal(check('100 kg\n−100 kg', 100), false);
});
