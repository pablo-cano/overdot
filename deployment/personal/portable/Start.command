#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
trap 'echo "Start Docker Desktop, check port 32871 and try again. Your data is kept." >&2; read -r -p "Enter " _ || true' ERR
docker info >/dev/null
docker compose version >/dev/null
chmod 644 initialize.sql
if [[ ! -f .overdot.env ]]; then
  echo "Preparing Overdot Community..."
  shasum -a 256 -c SHA256SUMS
  docker load -i images.tar.gz
  new="$(mktemp .overdot.XXXXXXXX)"
  {
    echo "COMPOSE_PROJECT_NAME=overdot-$(openssl rand -hex 8)"
    echo "ADMIN_PASSWORD=$(openssl rand -hex 32)"
    echo "DB_PASSWORD=$(openssl rand -hex 32)"
    echo "AUTH_SECRET=$(openssl rand -hex 32)"
    echo "OWNER_CODE=$(openssl rand -hex 32)"
  } > "$new"
  grep -Eq '^OWNER_CODE=[0-9a-f]{64}$' "$new"
  ln "$new" .overdot.env
  rm "$new"
fi
docker compose --env-file .overdot.env up -d --wait --wait-timeout 210
url=http://127.0.0.1:32871
if [[ "$(docker compose --env-file .overdot.env exec -T database psql -U postgres -d overdot -Atqc 'SELECT count(*) FROM local_operator')" == 0 ]]; then
  echo "First start. Paste this private activation code in Overdot."
  code="$(sed -n 's/^OWNER_CODE=//p' .overdot.env)"
  if command -v pbcopy >/dev/null; then printf '%s' "$code" | pbcopy; echo "Copied. Paste with Command+V."; else printf '%s\n' "$code"; fi
fi
echo "$url"
if [[ "${OVERDOT_NO_OPEN:-}" != 1 ]]; then
  if [[ "$(uname -s)" == Darwin ]]; then open "$url"; else xdg-open "$url"; fi
fi
