#!/usr/bin/env bash
set -euo pipefail
umask 077
destination="${1:?Pass an empty absolute output directory outside this checkout}"
[[ "$destination" = /* && ! -e "$destination" && "$(realpath -m "$destination")/" != "$PWD/"* ]]
[[ -z "$(git status --porcelain)" ]]
node deployment/personal/check.mjs
mkdir "$destination"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/Hosting" "$work/Overdot"
git archive HEAD -- apps packages .dockerignore .gitignore LICENSE NOTICE.md THIRD_PARTY_NOTICES.md package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json deployment/personal/{start.mjs,Dockerfile,railway.env.template,railway-external.env.template} | tar -xf - -C "$work/Hosting"
cp deployment/personal/{render.yaml,render-external.yaml,railway.json} "$work/Hosting/"
cp docs/deployment/personal.md "$work/Hosting/README.md"
node apps/web/src/setup/build.mjs "$work/Hosting/START.html" --hosting
git rev-parse HEAD > "$work/Hosting/REVISION"
(cd "$work/Hosting"; zip -q -r "$destination/Overdot-Hosting.zip" .)
if [[ "${2:-}" = --hosting-only ]]; then
  (cd "$destination"; sha256sum Overdot-Hosting.zip > SHA256SUMS)
  exit 0
fi
image="overdot-personal-preview:$(node -p "require('./package.json').version")"
docker build --platform linux/amd64 -t "$image" -f deployment/personal/Dockerfile .
docker pull --platform linux/amd64 postgres:18.7-bookworm
cp deployment/personal/portable/{initialize.sql,compose.yaml,compose.external.yaml,Start.cmd,Start.command,Stop.cmd,Stop.command} "$work/Overdot/"
chmod 644 "$work/Overdot/initialize.sql"
cp docs/deployment/personal.md "$work/Overdot/README.md"
node apps/web/src/setup/build.mjs "$work/Overdot/START.html" --docker
docker image save "$image" postgres:18.7-bookworm | gzip -1 > "$work/Overdot/images.tar.gz"
(cd "$work/Overdot"; sha256sum images.tar.gz > SHA256SUMS)
(cd "$work"; zip -q -0 -r "$destination/Overdot-Docker-Desktop.zip" Overdot)
(cd "$destination"; sha256sum *.zip > SHA256SUMS)
