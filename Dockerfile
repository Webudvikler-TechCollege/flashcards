FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
RUN npm ci
COPY apps/web ./apps/web
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
RUN npm ci --omit=dev && npm cache clean --force
COPY apps/api/src ./apps/api/src
COPY apps/api/data ./apps/api/data
COPY --from=build /app/apps/web/dist ./apps/web/dist
EXPOSE 3001
CMD ["node", "apps/api/src/server.js"]
