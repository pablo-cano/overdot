import { workspaceMutationHeaders } from '@/lib/http-client';

export async function transcribeRecording(audio: Blob, cancel: AbortSignal) {
  const path = '/api/dot/dictation?id=' + crypto.randomUUID();
  const headers = workspaceMutationHeaders();
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(60000)]);
  const submitted = await fetch(path, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/octet-stream' },
    body: audio,
    signal,
    redirect: 'error',
  }).catch(() => undefined);
  if (submitted && !submitted.ok && submitted.status < 500) throw Error('Dictation unavailable');
  let failures = 0;
  try {
    while (!signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 750 * (1 + failures)));
      signal.throwIfAborted();
      const response = await fetch(path, { signal, headers, cache: 'no-store', redirect: 'error' }).catch(
        () => undefined,
      );
      if (!response || response.status >= 500 || (response.status === 404 && !submitted?.ok)) {
        if (++failures <= 3) continue;
        break;
      }
      if (!response.ok) break;
      failures = 0;
      const result = await response.json();
      if (result.state === 'done' && typeof result.transcript === 'string' && result.transcript.trim())
        return result.transcript as string;
      if (result.state !== 'queued' && result.state !== 'running') break;
    }
    throw Error('Dictation interrupted');
  } finally {
    void fetch(path, { method: 'DELETE', headers, keepalive: true, redirect: 'error' }).catch(
      () => undefined,
    );
  }
}
