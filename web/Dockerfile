# syntax=docker/dockerfile:1
# The pages and the front door. The build context is the root of the repository.
FROM node:22-slim AS build
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY contract ../contract
COPY web ./
RUN npm run build -- --no-types

FROM node:22-slim
WORKDIR /app
# The front door needs nothing but Node itself: no packages come along.
COPY --from=build /src/web/package.json ./
COPY --from=build /src/web/server server
COPY --from=build /src/web/dist dist
USER node
ENV NODE_ENV=production SIDE=all HOST=0.0.0.0
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s --retries=3 CMD ["node", "-e", "const p = process.env.PORT ?? { studio: 8788, office: 8789 }[process.env.SIDE] ?? 8787; fetch(`http://127.0.0.1:${p}/healthz`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/main.ts"]
