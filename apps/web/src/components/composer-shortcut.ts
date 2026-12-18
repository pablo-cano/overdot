import type { KeyboardEvent } from 'react';

export function submitWithShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing || event.repeat) return;
  event.preventDefault();
  const form = event.currentTarget.form;
  if (form?.querySelector('button[type="submit"]:enabled')) form.requestSubmit();
}
