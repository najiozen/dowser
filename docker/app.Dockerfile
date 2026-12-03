# Monorepo için ortak imaj. Hedefler: web (Next.js), tools (db push + seed)
FROM node:22-bookworm-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY apps/ai/package.json apps/ai/
RUN npm ci --ignore-scripts

FROM deps AS build
COPY . .
RUN npx prisma generate --schema packages/db/prisma/schema.prisma
RUN npm run build -w @dowser/web

# --- Veritabanı şeması + ilk kullanıcı ---
FROM build AS tools
CMD ["sh", "-c", "npx prisma db push --schema packages/db/prisma/schema.prisma --skip-generate && npm run seed -w @dowser/db"]

# --- LinkedIn worker (Playwright yalnızca CDP istemcisi; tarayıcı ayrı konteynerde) ---
FROM build AS worker
RUN mkdir -p /data/screenshots && chown -R node:node /data
USER node
CMD ["npm", "start", "-w", "@dowser/worker"]

# --- AI servisi: node-cron + claude -p ---
FROM build AS ai
RUN npm install -g @anthropic-ai/claude-code@2.1.310 && mkdir -p /home/node/.claude && chown -R node:node /home/node
ENV DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
USER node
CMD ["npm", "start", "-w", "@dowser/ai"]

# --- Web arayüzü ---
FROM node:22-bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
COPY --from=build /repo/node_modules/.prisma ./node_modules/.prisma
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
