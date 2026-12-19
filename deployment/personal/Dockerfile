FROM node:22.24.0-bookworm-slim AS build
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack pnpm install --frozen-lockfile
RUN corepack pnpm --filter @overdot/worker deploy --legacy --prod /runtime/worker
RUN OVERDOT_DESKTOP_BUILD=1 corepack pnpm build && mv apps/web/.next/standalone /runtime/web && cp -R apps/web/public /runtime/web/apps/web/ && cp -R apps/web/.next/static /runtime/web/apps/web/.next/

FROM node:22.24.0-bookworm-slim
WORKDIR /runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /runtime/ ./
COPY deployment/personal/start.mjs LICENSE NOTICE.md THIRD_PARTY_NOTICES.md ./
USER node
EXPOSE 3000
CMD ["node", "start.mjs"]
