# ═══════════════════════════════════════════════════════════════════
# IntelliInvest v3 — API Server (production build)
# Strategy: Build library packages with tsc, run API with tsx
# (API has pre-existing type errors; tsx transpiles without checking)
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

# ── Stage 3: Build library packages ──────────────────────────────
FROM deps AS build
COPY packages/ packages/
COPY apps/api/ apps/api/
COPY tsconfig*.json ./

# Build only the library packages (they compile cleanly).
# The API app will be run with tsx (transpile-only, no type checking).
RUN pnpm --filter @intellinvest/contracts build \
 && pnpm --filter @intellinvest/config build \
 && pnpm --filter @intellinvest/domain build \
 && pnpm --filter @intellinvest/streaming build \
 && pnpm --filter @intellinvest/ai build \
 && pnpm --filter @intellinvest/connectors build

# ── Stage 4: Runtime ─────────────────────────────────────────────
FROM node:22-alpine AS runtime

RUN apk add --no-cache curl
RUN addgroup -g 1001 -S appgroup && adduser -S appuser -u 1001 -G appgroup
WORKDIR /app

# Copy full node_modules (includes tsx + devDeps needed for transpilation)
COPY --from=build /app/node_modules              ./node_modules
COPY --from=build /app/package.json              ./
COPY --from=build /app/pnpm-workspace.yaml       ./
COPY --from=build /app/tsconfig*.json            ./

# Library packages: compiled dist + package.json + node_modules
COPY --from=build /app/packages/config/dist        ./packages/config/dist
COPY --from=build /app/packages/config/package.json ./packages/config/
COPY --from=build /app/packages/config/node_modules ./packages/config/node_modules
COPY --from=build /app/packages/domain/dist        ./packages/domain/dist
COPY --from=build /app/packages/domain/drizzle     ./packages/domain/drizzle
COPY --from=build /app/packages/domain/package.json ./packages/domain/
COPY --from=build /app/packages/domain/node_modules ./packages/domain/node_modules
COPY --from=build /app/packages/ai/dist            ./packages/ai/dist
COPY --from=build /app/packages/ai/package.json    ./packages/ai/
COPY --from=build /app/packages/ai/src             ./packages/ai/src
COPY --from=build /app/packages/ai/node_modules    ./packages/ai/node_modules
COPY --from=build /app/packages/connectors/dist    ./packages/connectors/dist
COPY --from=build /app/packages/connectors/package.json ./packages/connectors/
COPY --from=build /app/packages/connectors/node_modules ./packages/connectors/node_modules
COPY --from=build /app/packages/streaming/dist     ./packages/streaming/dist
COPY --from=build /app/packages/streaming/package.json ./packages/streaming/
COPY --from=build /app/packages/streaming/node_modules ./packages/streaming/node_modules
COPY --from=build /app/packages/contracts/dist     ./packages/contracts/dist
COPY --from=build /app/packages/contracts/schemas  ./packages/contracts/schemas
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/
COPY --from=build /app/packages/contracts/node_modules ./packages/contracts/node_modules

# API: source (tsx runs .ts directly) + package.json + node_modules
COPY --from=build /app/apps/api/src              ./apps/api/src
COPY --from=build /app/apps/api/package.json     ./apps/api/
COPY --from=build /app/apps/api/tsconfig.json    ./apps/api/
COPY --from=build /app/apps/api/node_modules     ./apps/api/node_modules

USER appuser

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:3001/v3/health || exit 1

CMD ["node_modules/.bin/tsx", "apps/api/src/server.ts"]
