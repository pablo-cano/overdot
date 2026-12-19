#!/usr/bin/env bash
set -euo pipefail
umask 077
out="$1"
work="$2"
zip="$3"
pg="$4"
printf 'fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3  %s\n' "$zip" | sha256sum --check
mkdir "$out"
unzip -q "$zip" -d "$out"
mv "$out/electron" "$out/overdot"
rm -f "$out/resources/default_app.asar"
app="$out/resources/app"
runtime="$out/resources/runtime"
mkdir "$app" "$runtime"
cp deployment/desktop/{main,gateway,archive,tools-preload,platform,assistant}.cjs deployment/desktop/tools.{html,js} "$app/"
cp apps/web/public/overdot-512.png "$app/icon.png"
cp deployment/desktop/setup-preload.cjs "$app/"
cp "$work/web/apps/web/public/setup.html" "$app/setup.html"
cp "$app/setup.html" "$out/START.html"
cp deployment/desktop/install.sh "$out/"
chmod 700 "$out/install.sh"
printf '%s\n' '{"name":"overdot-community-desktop","productName":"Overdot Community","version":"0.4.0","main":"main.cjs"}' > "$app/package.json"
node --input-type=module - "$app" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
const messages = Object.fromEntries(['en','es','fr','it','de','ko'].map(locale => [
  locale, JSON.parse(readFileSync('apps/web/src/messages/' + locale + '.json', 'utf8')).Desktop,
]));
writeFileSync(process.argv[2] + '/messages.json', JSON.stringify(messages));
JS
cp -a "$work/web" "$work/worker" "$runtime/"
cp deployment/desktop/web.cjs "$runtime/web/apps/web/desktop.cjs"
cp deployment/desktop/{services,database,portable-database}.mjs deployment/desktop/platform.cjs "$runtime/"
cp -a "$pg" "$runtime/pgsql"
rm -f "$runtime/worker/node_modules/.modules.yaml" "$runtime/worker/node_modules/.pnpm/node_modules/@overdot/worker"
find "$runtime/worker/node_modules" -type d -name .bin -prune -exec rm -rf -- {} +
if [[ -L "$runtime/pgsql/usr/share/doc/postgresql-18/README.Debian.gz" && ! -e "$runtime/pgsql/usr/share/doc/postgresql-18/README.Debian.gz" ]]; then
  rm "$runtime/pgsql/usr/share/doc/postgresql-18/README.Debian.gz"
fi
node --input-type=module - "$runtime" <<'JS'
import { readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const runtime = realpathSync(process.argv[2]);
for (const entry of readdirSync(runtime, { recursive: true, withFileTypes: true })) {
  if (entry.isSymbolicLink() && !realpathSync(join(entry.parentPath, entry.name)).startsWith(runtime + '/')) {
    throw Error('A runtime link resolves outside the package.');
  }
}
const configPath = join(runtime, 'web/apps/web/.next/required-server-files.json');
const settings = JSON.parse(readFileSync(configPath, 'utf8'));
settings.config.outputFileTracingRoot = '../..';
settings.appDir = '.';
writeFileSync(configPath, JSON.stringify(settings));
JS
rm "$runtime/web/apps/web/server.js"
cp "$(node -p 'process.execPath')" "$runtime/node"
cp LICENSE NOTICE.md THIRD_PARTY_NOTICES.md "$runtime/"
cp "$(node -p "require('node:path').resolve(process.execPath, '../../LICENSE')")" "$runtime/NODE-LICENSE"
if find "$runtime" -name '.env*' -print -quit | grep -q .; then exit 1; fi
test -x "$runtime/pgsql/usr/lib/postgresql/18/bin/initdb"
test -f "$runtime/worker/node_modules/@overdot/db/migrations/meta/_journal.json"
du -sh "$out"
