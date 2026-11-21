# ---------- Dockerfile (multi‑stage) ----------
# Build stage – install production dependencies
FROM node:22-alpine AS builder
WORKDIR /app

# Install only production deps (skip dev tools)
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --legacy-peer-deps && npm cache clean --force

# Copy source files
COPY . .

# If you have a TS compile step, uncomment:
# RUN npx tsc --noEmit

# ---------- Runtime stage ----------
FROM node:22-alpine AS runtime
WORKDIR /app
COPY --from=builder /app .
RUN npm install -g tsx
EXPOSE 3000
# Default command – compose will override for worker
CMD ["npx", "tsx", "server.ts"]
