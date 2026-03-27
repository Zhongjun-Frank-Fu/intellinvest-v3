# ═══════════════════════════════════════════════════════════════════
# IntelliInvest v3 — API Server (production multi-stage build)
# ═══════════════════════════════════════════════════════════════════

# ── Stage 1: Base ─────────────────────────────────────────────────
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /app

# ── Stage 2: Dependencies ────────────────────────────────────────
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./

# Copy only package.json files for each workspace package (layer cache)
COPY packages/config/package.json    packages/config/
COPY packages/domain/package.json    packages/domain/
COPY packages/ai/package.json        packages/ai/
COPY packages/connectors/package.json packages/connectors/
COPY packages/streaming/package.json packages/streaming/
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json           apps/api/

RUN pnpm install --frozen-lockfile --prod=false

# ── Stage 3: Build ───────────────────────────────────────────────
FROM deps AS build
COPY packages/ packages/
COPY apps/api/ apps/api/
COPY tsconfig*.json ./

RUN pnpm --filter @intellinvest/config build \
 && pnpm --filter @intellinvest/domain build \
 && pnpm --filter @intellinvest/ai build \
 && pnpm --filter @intellinvest/connectors build \
 && pnpm --filter @intellinvest/streaming build \
 && pnpm --filter @intellinvest/contracts build \
 && pnpm --filter api build

# Prune dev dependencies for a leaner runtime
RUN pnpm prune --prod

# ── Stage 4: Runtime ─────────────────────────────────────────────
FROM node:22-alpine AS runtime

RUN apk add --no-cache curl
RUN addgroup -g 1001 -S appgroup && adduser -S appuser -u 1001 -G appgroup
WORKDIR /app

# Copy pruned node_modules and built output
COPY --from=build /app/node_modules              ./node_modules
COPY --from=build /app/packages/config/dist       ./packages/config/dist
COPY --from=build /app/packages/config/package.json ./packages/config/
COPY --from=build /app/packages/domain/dist       ./packages/domain/dist
COPY --from=build /app/packages/domain/package.json ./packages/domain/
COPY --from=build /app/packages/ai/dist           ./packages/ai/dist
COPY --from=build /app/packages/ai/package.json   ./packages/ai/
COPY --from=build /app/packages/connectors/dist   ./packages/connectors/dist
COPY --from=build /app/packages/connectors/package.json ./packages/connectors/
COPY --from=build /app/packages/streaming/dist    ./packages/streaming/dist
COPY --from=build /app/packages/streaming/package.json ./packages/streaming/
COPY --from=build /app/packages/contracts/dist    ./packages/contracts/dist
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/
COPY --from=build /app/apps/api/dist              ./apps/api/dist
COPY --from=build /app/apps/api/package.json      ./apps/api/
COPY --from=build /app/package.json               ./
COPY --from=build /app/pnpm-workspace.yaml        ./

# Copy workspace node_modules (internal package symlinks)
COPY --from=build /app/packages/config/node_modules   ./packages/config/node_modules
COPY --from=build /app/packages/domain/node_modules   ./packages/domain/node_modules
COPY --from=build /app/packages/ai/node_modules       ./packages/ai/node_modules
COPY --from=build /app/packages/connectors/node_modules ./packages/connectors/node_modules
COPY --from=build /app/packages/streaming/node_modules ./packages/streaming/node_modules
COPY --from=build /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --from=build /app/apps/api/node_modules          ./apps/api/node_modules

USER appuser

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:3001/v3/health || exit 1

CMD ["node", "apps/api/dist/server.js"]
