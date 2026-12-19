import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { languageOptions } from '@overdot/core/locales';
import sharp from 'sharp';
import { renderAvatarSvg } from '@overdot/core/appearance';
import { cast } from '../../apps/web/src/lib/public-avatars.ts';

const directory = process.argv[2];
const poses = [cast.documents, cast.research, cast.automations];

function scene(index) {
  const dots = poses.map((cycle, i) => {
    const [x, y, size, angle] = [[139, 55, 96, -14], [218, 11, 144, 0], [345, 60, 94, 12]][i];
    const svg = renderAvatarSvg({ ...cycle.poses[index], id: 'dot' + i, state: 'idle' });
    return `<g transform="rotate(${angle} ${x + size / 2} ${y + size / 2})">` +
      svg.replace('width="512" height="512"', `x="${x}" y="${y}" width="${size}" height="${size}"`) + '</g>';
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="340" viewBox="0 0 580 170">
    <ellipse cx="290" cy="93" rx="194" ry="48" transform="rotate(-8 290 93)" fill="none" stroke="#90a0be" opacity=".55" stroke-dasharray="4 5"/>
    <path d="M167 16Q167 31 182 31Q167 31 167 46Q167 31 152 31Q167 31 167 16" fill="#ffb132"/>
    <path d="M454 100Q454 113 467 113Q454 113 454 126Q454 113 441 113Q454 113 454 100" fill="#8d75ef"/>
    <circle cx="388" cy="27" r="5" fill="#3ec3a0"/><circle cx="106" cy="75" r="4" fill="#648ef9"/><circle cx="224" cy="158" r="4" fill="#ff8b67"/>
    ${dots[0] + dots[2] + dots[1]}
  </svg>`;
}

if (process.argv.includes('--windows')) {
  const web = createRequire(new URL('../../apps/web/package.json', import.meta.url));
  const icon = web('react-dom/server').renderToStaticMarkup(web('react').createElement(web('lucide-react').Languages, { size: 64 }));
  const mask = await sharp(Buffer.from(icon)).ensureAlpha().extractChannel(3).raw().toBuffer();
  writeFileSync(join(directory, 'language.raw'), mask);
  writeFileSync(join(directory, 'languages.json'), JSON.stringify(languageOptions));
  for (let i = 0; i < 3; i++) {
    const image = await sharp(Buffer.from(scene(i))).ensureAlpha().raw().toBuffer();
    if (image.length !== 1160 * 340 * 4) throw Error('Unexpected artwork size');
    for (let j = 0; j < image.length; j += 4) {
      const alpha = image[j+3] / 255;
      const red = image[j];
      image[j] = image[j+2] * alpha;
      image[j+1] *= alpha;
      image[j+2] = red * alpha;
    }
    writeFileSync(join(directory, 'scene' + i + '.raw'), image);
  }
} else writeFileSync(join(directory, 'scene.svg'), scene(0));
