# NULL online match server (not the desktop app).
#   docker build -t null-server . && docker run -p 8787:8787 -v null-data:/data null-server
FROM node:22-alpine AS build
WORKDIR /app
# Only the bundler and the WebSocket library are needed (not Electron or the UI toolchain).
RUN npm init -y >/dev/null && npm install --no-audit --no-fund esbuild@0.21.5 ws@8
COPY src ./src
COPY server ./server
RUN npx esbuild server/main.ts --bundle --platform=node --target=node20 --format=esm --outfile=server-dist/null-server.mjs \
    --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);"

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 DATA_DIR=/data SITE_FILE=/app/site.html BETA_TESTERS=100
COPY --from=build /app/server-dist/null-server.mjs ./null-server.mjs
# 0.3.14: the website, served at / for browsers (the game and health checks still get JSON there).
COPY website/index.html ./site.html
COPY website/site ./site
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "null-server.mjs"]
