FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps
COPY index.html receipt.html tsconfig.json vite.config.ts ./
COPY server/replay/ server/replay/
COPY server/campaigns.ts server/ledger.ts server/receipt.ts server/http.ts server/
COPY scripts/plan-controls.mjs scripts/
COPY tools/mobile.ts tools/
COPY score-viewer/api/score.ts score-viewer/api/
COPY src/ src/
COPY public/ public/
RUN npm run build:replay && npm exec -- vite build --mode scorer

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production MALLOC_ARENA_MAX=2
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/three/ node_modules/three/
COPY --from=build /app/.replay/worker.js .replay/
COPY --from=build /app/public/city/ public/city/
COPY --from=build /app/dist/receipt.html dist/
COPY server/ server/
COPY --from=build /app/score-viewer/api/score.ts score-viewer/api/
COPY --from=build /app/src/scoring.ts /app/src/story-input.ts /app/src/fundraising.ts /app/src/meeting-seats.ts src/
CMD ["node", "--max-old-space-size=232", "--max-semi-space-size=4", "server/scorer.ts"]
