import it from '@/messages/it.json';
import fr from '@/messages/fr.json';
import de from '@/messages/de.json';
import ko from '@/messages/ko.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';

const escape = (value: string) => value.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);
const section = (locale: string, text: typeof en.Pwa) =>
  `<section lang="${locale}"><h1>${escape(text.offlineTitle)}</h1><p>${escape(text.offlineDetail)}</p></section>`;

export function GET() {
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Overdot</title><style>html{color-scheme:light dark}body{font-family:system-ui;max-width:38em;margin:4em auto;padding:0 1.2em;line-height:1.55}section+section{margin-top:2em}</style></head><body><main>${section('en', en.Pwa)}${section('es', es.Pwa)}${section('it', it.Pwa)}${section('fr', fr.Pwa)}${section('de', de.Pwa)}${section('ko', ko.Pwa)}</main></body></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        'X-Overdot-Public-Shell': '1',
        'Cache-Control': 'no-store',
      },
    },
  );
}
