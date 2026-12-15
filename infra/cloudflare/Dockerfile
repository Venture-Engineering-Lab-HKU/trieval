# Trieval's web app (apps/web) as one Node server, for Cloudflare Containers.
#
# The build context is apps/web (see wrangler.jsonc). Only the files named
# below are copied in, so apps/web/.env.local and its secrets never enter the
# image. The one env file copied, .env.production.local, holds only the
# NEXT_PUBLIC_ values that Next.js writes into the browser code at build time;
# deploy.mjs writes it from .env.local. Secrets reach the running server as
# Cloudflare secrets instead (see README.md).

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.13.1 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY next.config.ts tsconfig.json postcss.config.mjs eslint.config.mjs components.json .env.production.local ./
COPY scripts ./scripts
COPY public ./public
COPY src ./src
# `next start` would try to install TypeScript to read next.config.ts, so the
# runtime image gets the same config compiled to JavaScript.
RUN pnpm run build \
  && node -e "const ts = require('typescript'); const fs = require('fs'); fs.writeFileSync('next.config.mjs', ts.transpileModule(fs.readFileSync('next.config.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText)" \
  && rm -rf .next/cache .env.production.local \
  && pnpm prune --prod

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/package.json /app/next.config.mjs ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/.next ./.next
EXPOSE 8080
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "8080"]
