import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fetchOfficialCatalog, officialStore } from './official-store';

const item = (name: string) => ({ series: crypto.randomUUID(), revision: 1, recipe: { kind: 'local', name } });
const first = item('First');
const second = item('Second');
const page = (entry: typeof first, locale = 'es', pages = '1') =>
  Response.json({ version: 2, locale, items: [entry] }, { headers: { 'X-Overdot-Catalog-V2-Pages': pages } });

test('Single-page catalogs need only the original anonymous request', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ version: 2, locale: 'es', items: [first] }));
  const rows = await fetchOfficialCatalog('es');
  assert.deepEqual(rows.map(row => row.series), [first.series]);
  assert.equal(request.mock.callCount(), 1);
});

test('Both pages use the same locale and omit credentials and referrer', async t => {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    urls.push(url);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.redirect, 'error');
    return urls.length === 1 ? page(first, 'es', '2') : page(second);
  });
  const rows = await fetchOfficialCatalog('es');
  assert.deepEqual(urls, [officialStore + '/catalog/v2/es', officialStore + '/catalog/v2/2/es']);
  assert.deepEqual(rows.map(row => row.series), [first.series, second.series]);
});

test('Reject repeated series and incorrect languages across pages', async t => {
  const replies = [page(first, 'es', '2'), page(first), page(first, 'es', '2'), page(second, 'de')];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  await assert.rejects(fetchOfficialCatalog('es'), /Duplicate catalog series/);
  await assert.rejects(fetchOfficialCatalog('es'), /Unexpected catalog locale/);
});

test('Fetch an advertised third page and check it against the first two', async t => {
  const third = item('Third');
  const replies = [page(first, 'es', '3'), page(second), page(third),
    page(first, 'es', '3'), page(second), page(first)];
  const request = t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const rows = await fetchOfficialCatalog('es');
  assert.deepEqual(rows.map(row => row.series), [first.series, second.series, third.series]);
  assert.equal(request.mock.calls[2]?.arguments[0], officialStore + '/catalog/v2/3/es');
  await assert.rejects(fetchOfficialCatalog('es'), /Duplicate catalog series/);
});

test('An invalid page count cannot trigger more requests', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => page(first, 'es', '999'));
  await assert.rejects(fetchOfficialCatalog('es'), /Invalid catalog page count/);
  assert.equal(request.mock.callCount(), 1);
});
