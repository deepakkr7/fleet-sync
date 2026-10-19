FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY apps/api ./apps/api
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY apps/api/src/schema.sql ./apps/api/src/schema.sql
COPY apps/api/src/migrations ./apps/api/src/migrations
USER node
EXPOSE 3000
CMD ["sh", "-c", "node dist/src/migrate.js && node dist/src/main.js"]
