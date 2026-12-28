# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS runtime-base
# Use the image's existing Node binary. No package manager runs in either service.
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Optional, local-only HTTP fixtures. Never copied into the web runtime.
FROM runtime-base AS fixture
COPY tests/upstreams.mjs .
USER 1000:1000
CMD ["node","upstreams.mjs"]

FROM base AS build
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY next.config.ts tsconfig.json postcss.config.mjs ./
COPY public ./public
COPY src ./src
# Next inlines these public settings in browser bundles.
ARG NEXT_PUBLIC_SITE_URL=http://localhost:4950
ARG NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9401
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-only
# SDK constructors require nonempty values during route discovery.
# Generate disposable build values. Only the runtime receives real secrets.
RUN export TYPESAFE_API_KEY="$(node -p 'crypto.randomUUID()')" \
    SUPABASE_SERVICE_ROLE_KEY="$(node -p 'crypto.randomUUID()')" && \
    JEVEGIS_STANDALONE=1 npm run build

FROM runtime-base AS runtime
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s --start-period=15s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node", "server.js"]
