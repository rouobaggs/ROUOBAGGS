# ROUO storefront + admin + API — production image.
# Multi-stage build on Next.js "standalone" output. Listens on 0.0.0.0:$PORT
# (default 3000) so it runs on Render, Fly.io, Railway, Cloud Run or a VPS.
#
#   docker build -t rouo .
#   docker run -p 3000:3000 --env-file .env.production -v rouo-data:/app/data rouo
#
# Mount a volume at /app/data so catalogue, orders, sessions and logs persist.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# No credentials are needed at build time; real values are supplied at runtime
# with `docker run --env-file` or the platform's environment settings.
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs

# Standalone server + static assets.
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Runtime data (JSON store). The volume mount in `docker run` overlays this
# directory, keeping orders/users/sessions across container replacements.
COPY --from=builder --chown=nextjs:nodejs /app/data ./data
# Optional local YOLO model (models/yolov8n.onnx) if it was present at build
# time. Without it visual search still works on the full photo.
COPY --from=builder --chown=nextjs:nodejs /app/models ./models

USER nextjs
EXPOSE 3000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
