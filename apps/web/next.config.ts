import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const config: NextConfig = {
  ...(process.env.OVERDOT_BROWSER_BUILD === '1' ? { distDir: '.next-browser', typescript: { tsconfigPath: 'tsconfig.browser.json' } } : {}),
  ...(process.env.OVERDOT_DESKTOP_BUILD === '1' ? { output: 'standalone' as const, outputFileTracingRoot: resolve(process.cwd(), '../..') } : {}),
  poweredByHeader: false,
  transpilePackages: ['@overdot/core', '@overdot/db', '@overdot/documents'],
  serverExternalPackages: ['pdfkit', 'docx', 'exceljs', 'pptxgenjs', 'yauzl'],
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    }];
  },
};

export default withNextIntl(config);
