FROM node:22-trixie-slim AS base
RUN npm install -g pnpm@12.23.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY shared/package.json shared/

FROM base AS server
RUN pnpm install --frozen-lockfile --filter survev --filter server --filter shared
COPY . .
RUN rm -f survev-config.hjson && pnpm --filter server build
RUN mkdir -p server/lost_game_data && chown node:node server/lost_game_data
USER node
WORKDIR /app/server
ENV NODE_ENV=production

FROM base AS client-build
# Needed by node-canvas
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 && rm -rf /var/lib/apt/lists/*
COPY client/package.json client/
RUN pnpm install --frozen-lockfile --filter survev --filter client --filter server --filter shared
COPY . .
# Regions and OAuth providers are compiled into the client, so it needs the config at build time.
RUN test -f survev-config.hjson || { echo "survev-config.hjson not found, see HOSTING.md"; exit 1; }
RUN pnpm --filter client build

FROM nginx:1.30-alpine AS client
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=client-build /app/client/dist /usr/share/nginx/html
