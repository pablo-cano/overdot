set -eu
case "$1" in
  web)
    node --import tsx packages/db/src/community-start.ts web
    exec node apps/web/node_modules/next/dist/bin/next start apps/web --hostname 0.0.0.0 --port "${PORT:-3000}"
    ;;
  worker)
    node --import tsx packages/db/src/community-start.ts worker
    exec node --import tsx apps/worker/src/index.ts
    ;;
  *) exit 2 ;;
esac
