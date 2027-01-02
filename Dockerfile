# Multi-stage build for Plumio - Combined Frontend & Backend
FROM node:22-alpine AS frontend-builder

ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown
ARG GIT_BRANCH=unknown
ARG BUILD_DATE=unknown

ENV VITE_APP_VERSION=${APP_VERSION}
ENV VITE_GIT_COMMIT=${GIT_COMMIT}
ENV VITE_GIT_BRANCH=${GIT_BRANCH}
ENV VITE_BUILD_DATE=${BUILD_DATE}

# Install pnpm
RUN npm install -g pnpm

# Build frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN printf 'supportedArchitectures[os]=linux\nsupportedArchitectures[cpu][]=x64\nsupportedArchitectures[cpu][]=arm64\nsupportedArchitectures[libc][]=musl\n' > .npmrc
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY frontend/src ./src
COPY frontend/public ./public
COPY frontend/app.config.ts frontend/tsconfig.json frontend/uno.config.ts ./
RUN pnpm build

# Solid 2 frontend
FROM node:22-alpine AS solid2-frontend-builder
ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown
ARG GIT_BRANCH=unknown
ARG BUILD_DATE=unknown

ENV VITE_APP_VERSION=${APP_VERSION}
ENV VITE_GIT_COMMIT=${GIT_COMMIT}
ENV VITE_GIT_BRANCH=${GIT_BRANCH}
ENV VITE_BUILD_DATE=${BUILD_DATE}

WORKDIR /app/frontend-solid2
COPY frontend-solid2/package.json frontend-solid2/pnpm-lock.yaml frontend-solid2/pnpm-workspace.yaml ./
RUN npm install -g pnpm@12.29.0 && pnpm install --frozen-lockfile
COPY frontend-solid2/src ./src
COPY frontend-solid2/scripts ./scripts
COPY frontend-solid2/offline.html ./
COPY frontend-solid2/vite.config.ts frontend-solid2/tsconfig.json ./
COPY frontend/src /app/frontend/src
COPY frontend/uno.config.ts /app/frontend/uno.config.ts
RUN ln -s /app/frontend-solid2/node_modules /app/frontend/node_modules
COPY frontend/public /app/frontend/public
RUN pnpm build && pnpm prune --prod

# Backend builder stage
FROM node:22-alpine AS backend-builder

# Install dependencies needed for native modules (bcrypt, better-sqlite3)
RUN apk add --no-cache python3 make g++

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json* ./
RUN npm ci

COPY backend/src ./src
COPY backend/tsconfig.json ./
RUN npm run build

# Production dependencies stage — only runtime deps, no devDependencies
FROM node:22-alpine AS backend-prod-deps

RUN apk add --no-cache python3 make g++

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json* ./
RUN npm ci --omit=dev

# Shared production runtime
FROM node:22-alpine AS production-runtime

WORKDIR /app

# Copy backend
COPY --from=backend-builder /app/backend/dist ./backend/dist
COPY --from=backend-prod-deps /app/backend/node_modules ./backend/node_modules
COPY --from=backend-builder /app/backend/package.json ./backend/
COPY backend/src/db/schema.sql ./backend/dist/db/

# Create data directory
RUN mkdir -p /data/documents

# Environment variables
ENV NODE_ENV=production
ENV BACKEND_INTERNAL_PORT=3001
ENV DOCUMENTS_PATH=/data/documents
ENV DB_PATH=/data/plumio.db

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=10m --timeout=10s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

# Copy and set up start script
COPY ./start.sh /app/start.sh
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

FROM production-runtime AS solidstart-rollback
COPY --from=frontend-builder /app/frontend/.output ./frontend/.output
CMD ["sh", "/app/start.sh"]

FROM production-runtime AS solid2-web
COPY --from=solid2-frontend-builder /app/frontend-solid2/dist ./frontend/dist
COPY --from=solid2-frontend-builder /app/frontend-solid2/node_modules ./frontend/node_modules
COPY --from=solid2-frontend-builder /app/frontend-solid2/package.json ./frontend/
CMD ["sh", "/app/start.sh", "dist/server/node.js"]

# Keep production last so an unqualified Docker build selects Solid 2.
FROM solid2-web AS production
