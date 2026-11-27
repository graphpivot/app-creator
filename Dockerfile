FROM node:22.16.0-bookworm-slim AS app
WORKDIR /app
RUN groupadd -g 10001 haf && useradd -m -u 10001 -g 10001 haf \
    && mkdir -p /data /queue/in /queue/out && chown -R 10001:10001 /data /queue
COPY --chown=10001:10001 package.json AGENTS.md ./
COPY --chown=10001:10001 src ./src
COPY --chown=10001:10001 static ./static
COPY --chown=10001:10001 config ./config
USER 10001:10001
ENV HAF_HOST=0.0.0.0 HAF_PORT=8765 HAF_DATA=/data HAF_QUEUE_IN=/queue/in HAF_QUEUE_OUT=/queue/out NODE_ENV=production
EXPOSE 8765
CMD ["node","--experimental-strip-types","src/server.ts"]

FROM mcr.microsoft.com/playwright:v1.55.0-noble AS runner
WORKDIR /app
RUN groupadd -g 10001 haf && useradd -m -u 10001 -g 10001 haf \
    && mkdir -p /queue/in /queue/out && chown -R 10001:10001 /queue
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --chown=10001:10001 src ./src
USER 10001:10001
ENV HAF_QUEUE_IN=/queue/in HAF_QUEUE_OUT=/queue/out HOME=/home/haf NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
CMD ["node","--experimental-strip-types","src/worker.ts"]
