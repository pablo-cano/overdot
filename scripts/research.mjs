import assert from 'node:assert/strict';
import { researchLimits } from '@overdot/core';
import { fetchResearch } from '../apps/worker/src/research.ts';

export async function checkResearch() {
  const url = 'https://example.org/report';
  const title = '비'.repeat(researchLimits.title - 1);
  const excerpt = 'ñ'.repeat(researchLimits.excerpt - 1);
  let closed = 0;
  let requested = 0;
  async function read(html, address = '93.184.216.34') {
    return fetchResearch(url, new AbortController().signal, {
      resolve: async () => [address],
      request: async () => {
        requested++;
        const bytes = Buffer.from(html);
        return {
          status: 200, media: 'text/html',
          body: [bytes.subarray(0, 9), bytes.subarray(9)],
          close: () => { closed++; },
        };
      },
    });
  }
  const clipped = await read(`<title>${title}📕</title><article>${excerpt}🌍</article>`);
  assert.equal(clipped?.title, title);
  assert.equal(clipped?.excerpt, excerpt);
  const page = await read('<title>한글</title><nav>Menu</nav><main>Árbol 📗<span hidden>hidden</span><script>noise</script></main>');
  assert.equal(page?.title, '한글');
  assert.equal(page?.excerpt, 'Árbol 📗');
  assert.equal(await read('a'.repeat(researchLimits.download + 1)), null);
  assert.equal(await read('ignored', '127.0.0.1'), null);
  assert.equal(requested, 3);
  assert.equal(closed, requested);
  console.log('Offline research, Unicode clipping, response limits and cleanup passed');
}
