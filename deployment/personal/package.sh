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
git archive HEAD -- apps packages .dockerignore .gitignore LICENSE NOTICE.md THIRD_PARTY_NOTICES.md package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json deployment/personal/{start.mjs,Dockerfile,railway.env.template} | tar -xf - -C "$work/Hosting"
cp deployment/personal/{render.yaml,railway.json} "$work/Hosting/"
cp docs/deployment/personal.md "$work/Hosting/README.md"
git rev-parse HEAD > "$work/Hosting/REVISION"
(cd "$work/Hosting"; zip -q -r "$destination/Overdot-Hosting.zip" .)
if [[ "${2:-}" = --hosting-only ]]; then
  (cd "$destination"; sha256sum Overdot-Hosting.zip > SHA256SUMS)
  exit 0
fi
docker build --platform linux/amd64 -t overdot-personal-preview:local -f deployment/personal/Dockerfile .
docker pull --platform linux/amd64 postgres:18.7-bookworm
cp deployment/personal/portable/{initialize.sql,compose.yaml,Start.cmd,Start.command,Stop.cmd,Stop.command} "$work/Overdot/"
cp docs/deployment/personal.md "$work/Overdot/README.md"
docker image save overdot-personal-preview:local postgres:18.7-bookworm | gzip -1 > "$work/Overdot/images.tar.gz"
(cd "$work/Overdot"; sha256sum images.tar.gz > SHA256SUMS)
(cd "$work"; zip -q -0 -r "$destination/Overdot-Docker-Desktop.zip" Overdot)
(cd "$destination"; sha256sum *.zip > SHA256SUMS)
