FROM node:24-bookworm-slim AS build

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates g++ make python3 \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@11.5.2

WORKDIR /src

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/

RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json tsconfig.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
COPY apps/server apps/server

RUN pnpm --filter @easy-rss/shared run build \
  && pnpm --filter @easy-rss/web run build \
  && pnpm --filter @easy-rss/server run build \
  && pnpm --filter @easy-rss/server --prod --legacy deploy /out/server \
  && rm -rf /out/server/src /out/server/test \
  && node -e "import('/out/server/node_modules/better-sqlite3/lib/index.js').then((m) => { const d = new m.default(':memory:'); d.close() })"

FROM node:24-bookworm-slim AS runtime

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=8780 \
    DB_PATH=/data/easy-rss.db \
    WEB_DIST=/app/apps/web/dist

WORKDIR /app

RUN mkdir -p /data /app/apps/server /app/apps/web/dist

COPY --from=build /out/server /app/apps/server
COPY --from=build /src/apps/web/dist /app/apps/web/dist

VOLUME ["/data"]
EXPOSE 8780

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8780) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/server/dist/index.js"]
