FROM node:22-bookworm-slim AS build

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY src ./src
COPY web ./web
COPY assets ./assets
COPY scripts/sync-version.mjs scripts/admin-reset.mjs ./scripts/
COPY manifest.json plugin.json ./
COPY .codex-plugin/plugin.json ./.codex-plugin/plugin.json
COPY claude/plugin/.claude-plugin/plugin.json ./claude/plugin/.claude-plugin/plugin.json
COPY tsconfig.json vite.config.ts ./
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/assets ./assets
COPY --from=build --chown=node:node /app/scripts/admin-reset.mjs ./scripts/admin-reset.mjs
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3001
CMD ["node", "server/http.js", "--server"]
