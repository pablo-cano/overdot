#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ "$(uname -sm)" == "Linux x86_64" && "$EUID" != 0 ]]
node -e 'if(process.versions.node.split(".")[0]!=="22" || Number(process.versions.node.split(".")[1])<13) process.exit(1)'
out="${1:?Pass a new absolute destination outside the checkout}"
pg="${OVERDOT_DESKTOP_PG_ROOT:?Set the PostgreSQL 18 tools root}"
zip="${OVERDOT_DESKTOP_ELECTRON_ZIP:?Set the path to the Electron 45.8.2 Linux x64 zip}"
[[ "$out" = /* && ! -e "$out" && "$(realpath -m "$out")/" != "$PWD/"* && -f "$zip" && -d "$pg" ]]
work="$(mktemp -d /tmp/overdot-build.XXXXXXXX)"
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/source"
git ls-files --cached -z -- apps packages pnpm-lock.yaml package.json pnpm-workspace.yaml tsconfig.json |
  tar --null -T - -cf - | tar -xf - -C "$work/source"
(
  cd "$work/source"
  corepack pnpm install --frozen-lockfile
  corepack pnpm --filter @overdot/worker deploy --legacy --prod "$work/worker"
  OVERDOT_DESKTOP_BUILD=1 corepack pnpm build
  mv apps/web/.next/standalone "$work/web"
  cp -R apps/web/public "$work/web/apps/web/"
  cp -R apps/web/.next/static "$work/web/apps/web/.next/"
)
bash deployment/desktop/assemble.sh "$out" "$work" "$zip" "$pg"
