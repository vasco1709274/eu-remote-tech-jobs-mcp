# Multi-stage lightweight Node 22 build (zero Chromium/Playwright, <256 MB RAM)
FROM node:22-alpine AS builder
WORKDIR /usr/src/app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /usr/src/app
ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=192"
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /usr/src/app/dist/src ./dist/src
COPY .actor ./.actor

# Non-root user for security best practices
USER node
EXPOSE 4321
CMD ["node", "dist/src/main.js"]
