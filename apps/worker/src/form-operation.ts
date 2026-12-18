import { createHash } from 'node:crypto';
import type { Page } from 'playwright-core';
import { suitableLesson } from '@overdot/core';

export async function inspectOperation(
  page: Page,
  addresses: string[],
  values: Record<string, string> = {},
  index = 0,
) {
  const snapshot = await page.evaluate(
    ({ addresses, values, index }) => {
      const form = Array.from(document.forms).filter(
        (f) =>
          f.method === 'post' && addresses.includes(f.action) && new URL(f.action).origin === location.origin,
      )[index];
      if (
        !form ||
        form.enctype !== 'application/x-www-form-urlencoded' ||
        form.target ||
        form.querySelector('input[type=password],input[type=file],input[type=hidden],input[autocomplete^=cc-]')
      )
        return null;
      const controls = Array.from(form.elements);
      for (const [name, value] of Object.entries(values)) {
        const matches = controls.filter((el) => el.getAttribute('name') === name);
        const field =
          matches.find(
            (el) =>
              el instanceof HTMLInputElement && ['radio', 'checkbox'].includes(el.type) && el.value === value,
          ) ?? matches[0];
        if (
          !(
            field instanceof HTMLInputElement ||
            field instanceof HTMLTextAreaElement ||
            field instanceof HTMLSelectElement
          ) ||
          field.disabled ||
          !field.getClientRects().length
        )
          return null;
        if (field instanceof HTMLInputElement && ['checkbox', 'radio'].includes(field.type)) {
          if (field.value !== value) return null;
          field.checked = true;
        } else if (
          [
            'text',
            'email',
            'tel',
            'date',
            'number',
            'select-one',
            'textarea',
            'time',
            'url',
            'search',
          ].includes(field.type)
        )
          field.value = value;
        else return null;
        if (field.value !== value) return null;
      }
      if (!form.checkValidity()) return null;
      const entries = Array.from(new FormData(form).entries());
      if (entries.some(([, v]) => typeof v !== 'string')) return null;
      return { source: location.href, target: form.action, entries: entries as [string, string][] };
    },
    { addresses, values, index },
  );
  if (
    !snapshot ||
    !snapshot.entries.length ||
    snapshot.entries.length > 24 ||
    !addresses.includes(snapshot.target) ||
    snapshot.source !== page.url() ||
    new URL(snapshot.source).origin !== new URL(snapshot.target).origin ||
    new URL(snapshot.target).protocol !== 'https:'
  )
    throw Error('Blocked');
  for (const [name, value] of snapshot.entries) {
    if (
      !/^[A-Za-z][\w.-]{0,49}$/u.test(name) ||
      /pass|secret|token|key|auth|card|credit|debit|payment|session|signature|cookie|csrf|pin|cvv/iu.test(
        name,
      ) ||
      value.length > 360 ||
      /[\p{Cf}\0]/u.test(value) ||
      (value && !suitableLesson(value))
    )
      throw Error('Blocked');
  }
  const body = new URLSearchParams(snapshot.entries).toString();
  if (body.length > 6000) throw Error('Too large');
  return {
    ...snapshot,
    body,
    index,
    digest: createHash('sha256')
      .update(JSON.stringify([snapshot, index]))
      .digest('hex'),
  };
}

export async function operationText(res: Response) {
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    return '';
  }
  const reader = res.body.getReader(),
    pieces: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > 131072) return '';
      pieces.push(value);
    }
    return Buffer.concat(pieces).toString();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
export async function operationResponse(res: Response, expected: string) {
  return !!expected.trim() && (await operationText(res)).toLowerCase().includes(expected.trim().toLowerCase());
}
export function operationReference(text: string) {
  try {
    const obj = JSON.parse(text);
    const id = String(obj?.id ?? obj?.data?.id ?? '');
    if (/^[a-zA-Z0-9_-]{1,64}$/u.test(id) && suitableLesson(id)) return id;
  } catch {
    return;
  }
}
