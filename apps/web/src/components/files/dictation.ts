import { workspaceMutationHeaders } from '@/lib/http-client';

const path = (id: string) => '/api/dot/dictation?id=' + encodeURIComponent(id);

export function discardDictation(id: string) {
  void fetch(path(id), {
    method: 'DELETE',
    headers: workspaceMutationHeaders(),
    keepalive: true,
    redirect: 'error',
  }).catch(() => undefined);
}

export async function transcribeRecording(id: string, audio: Blob | undefined, cancel: AbortSignal) {
  const headers = workspaceMutationHeaders();
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(60000)]);
  if (audio) {
    const submitted = await fetch(path(id), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      body: audio,
      signal,
      redirect: 'error',
    }).catch(() => undefined);
    if (submitted && !submitted.ok && submitted.status < 500 && submitted.status !== 409) return;
  }
  let failures = 0;
  while (!signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 750 * (1 + failures)));
    signal.throwIfAborted();
    const response = await fetch(path(id), { signal, headers, cache: 'no-store', redirect: 'error' }).catch(
      () => undefined,
    );
    if (!response || response.status >= 500 || response.status === 404) {
      if (++failures <= 3) continue;
      if (response?.status === 404) return;
      break;
    }
    if (!response.ok) break;
    const result = await response.json();
    if (result.state === 'failed') return;
    if (result.state === 'done' && typeof result.transcript === 'string' && result.transcript.trim()) {
      signal.throwIfAborted();
      discardDictation(id);
      return result.transcript as string;
    }
    if (result.state !== 'queued' && result.state !== 'running') break;
    failures = 0;
  }
  throw Error('Dictation interrupted');
}
