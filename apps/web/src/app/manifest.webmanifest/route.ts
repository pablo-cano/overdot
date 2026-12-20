import { homeForLocale, localeSchema } from '@overdot/core';
import { deploymentPolicy, desktopCommunity } from '@overdot/core/config';
import { readHome } from '@overdot/db/workspace';
import type { MetadataRoute } from 'next';
import { getDatabase } from '@/server/context';

export async function GET(request: Request) {
  const lang = localeSchema.safeParse(new URL(request.url).searchParams.get('lang')).data ?? 'en';
  let site = '';
  if (!deploymentPolicy().commercial && !desktopCommunity()) {
    const { content } = await readHome(getDatabase());
    site = homeForLocale(content, lang).name.replace(/\s+/gu, ' ').trim();
  }
  const name = site && site !== 'Overdot' ? 'Overdot · ' + site : 'Overdot';
  const manifest: MetadataRoute.Manifest = {
    id: '/', name, short_name: name, lang, start_url: '/workspace', scope: '/', display: 'standalone',
    background_color: '#141414', theme_color: '#141414', icons: [
      { src: '/overdot-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/overdot-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/overdot-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return Response.json(manifest, { headers: {
    'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store',
  } });
}
