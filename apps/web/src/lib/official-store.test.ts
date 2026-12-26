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
    return urls.length === 1 ? page(first, 'es', '2') : page(second, 'es', '2');
  });
  const rows = await fetchOfficialCatalog('es');
  assert.deepEqual(urls, [officialStore + '/catalog/v2/es', officialStore + '/catalog/v2/2/es']);
  assert.deepEqual(rows.map(row => row.series), [first.series, second.series]);
});

test('Reject repeated series and incorrect languages across pages', async t => {
  const replies = [page(first, 'es', '2'), page(first, 'es', '2'), page(first, 'es', '2'), page(second, 'de', '2')];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  await assert.rejects(fetchOfficialCatalog('es'), /Duplicate catalog series/);
  await assert.rejects(fetchOfficialCatalog('es'), /Unexpected catalog locale/);
});

test('Fetch an advertised third page and check it against the first two', async t => {
  const third = item('Third');
  const replies = [page(first, 'es', '3'), page(second, 'es', '3'), page(third, 'es', '3'),
    page(first, 'es', '3'), page(second, 'es', '3'), page(first, 'es', '3')];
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

test('An unavailable, inconsistent or damaged page never yields a partial catalog', async t => {
  const json = { 'content-type': 'application/json', 'X-Overdot-Catalog-V2-Pages': '2' };
  const body = { version: 2, locale: 'es', items: [second] };
  const failures = [
    new TypeError('Network unavailable'), new DOMException('Timed out', 'TimeoutError'),
    Response.json(body, { status: 503 }), Response.json(body, { status: 206, headers: json }),
    new Response(JSON.stringify(body)), page(second), Response.json(body),
    new Response('{', { headers: json }), new Response(new Uint8Array([255]), { headers: json }),
    new Response(' '.repeat(262145), { headers: json }),
    ...[[], [second, second], [{ ...second, revision: 0 }], Array.from({ length: 65 }, () => item('Extra'))]
      .map(items => Response.json({ ...body, items }, { headers: json })),
  ];
  for (const failure of failures) {
    let calls = 0;
    const mock = t.mock.method(globalThis, 'fetch', async () => {
      if (++calls === 1) return page(first, 'es', '2');
      if (failure instanceof Error) throw failure;
      return failure;
    });
    await assert.rejects(fetchOfficialCatalog('es'));
    assert.equal(calls, 2);
    mock.mock.restore();
  }
});
