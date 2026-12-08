FROM node:24.15.0-bookworm-slim
WORKDIR /app
ENV COREPACK_HOME=/opt/corepack
ENV PNPM_HOME=/opt/pnpm
ENV NEXT_TELEMETRY_DISABLED=1
ENV API_INTERNAL_URL=http://api:4000
COPY . .
RUN mkdir -p /opt/corepack /opt/pnpm && corepack enable pnpm
RUN pnpm --filter moradk --filter @moradk/api... --filter @moradk/worker... --filter @moradk/portal... \
  install --frozen-lockfile
RUN pnpm --filter @moradk/api build && pnpm --filter @moradk/portal build
RUN chown -R node:node /opt/corepack /opt/pnpm apps/portal/.next
USER node
