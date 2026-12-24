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

test('compare complete units and exact inclusive decimal boundaries', () => {
  const check = (reply: string, unit: string, value = 100, tolerance = 0.01) =>
    assessReply(reply, '@trial ' + JSON.stringify({quantity:{unit,value,tolerance,decimal:','}}));
  for (const text of ['100,01 EUR','99,99 EUR']) assert.ok(check(text,'EUR').pass);
  for (const text of ['100,02 EUR','99,989999999999999999 EUR','100,01000000000000001 EUR','−100 EUR'])
    assert.equal(check(text,'EUR').pass, false);
  assert.ok(check('0,00000011 EUR','EUR',1e-7,1e-8).pass);
  assert.ok(check('100 kWh','kWh').pass);
  assert.ok(check('1.234,50 EUR','EUR',1234.5,0).pass);
  for (const [text, unit, value] of [['100 kWh/día','kWh',100],['0,15 EUR/kWh','EUR',0.15],['0,15 EUR / kWh','EUR',0.15]] as const) {
    const result = check(text,unit,value,0);
    assert.equal(result.pass || result.unknown,false);
    assert.ok(check(text,unit === 'EUR' ? 'EUR/kWh' : 'kWh/día',value,0).pass);
  }
});

test('an explicit conclusion and page must be unambiguous', () => {
  const win = '@trial {"winner":"B"}';
  for (const text of ['Gana B', 'Gana B.']) assert.ok(assessReply(text,win).pass);
  for (const text of ['Gana A', 'Ganador: B\nGana A','Ganador: B.\nGana A.'])
    assert.equal(assessReply(text,win).pass,false);
  const amount = '@trial {"quantity":{"unit":"EUR","value":100,"tolerance":0,"decimal":","},"page":3}';
  assert.ok(assessReply('100 EUR [p. 3]', amount).pass);
  assert.equal(assessReply('100 EUR [p. 2]', amount).pass,false);
  assert.ok(assessReply('100 EUR', amount).unknown);
});

test('empty, missing and reordered traces are distinct', () => {
  const calls = ['read_catalog:ALPHA','stage_review:BETA'];
  const ordered = '@trial ' + JSON.stringify({ calls, ordered:true });
  assert.ok(assessReply('',ordered,'',calls).pass);
  assert.equal(assessReply('',ordered,'',[...calls].reverse()).pass,false);
  assert.ok(assessReply('','@trial {"calls":[]}','',[]).pass);
  assert.ok(assessReply('','@trial {"calls":[]}').unknown);
});

test('retain JSON decimal literals beyond binary floating point precision', () => {
  const expected = '@trial {"quantity":{"value":9007199254740993.01,"unit":"EUR","tolerance":1E-2,"decimal":"."}}';
  assert.ok(assessReply('9007199254740993.02 EUR',expected).pass);
  assert.equal(assessReply('9007199254740993.03 EUR',expected).pass,false);
  assert.equal(assessReply('9007199254740994 EUR',expected).pass,false);
});
