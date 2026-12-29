FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY build.mjs tsconfig.json ./
COPY src ./src
COPY content ./content
COPY public ./public
COPY server ./server
COPY bot ./bot
RUN npm run build

FROM node:26-alpine
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build /app/dist ./dist
COPY --from=build /app/content ./content
COPY --from=build /app/package.json ./
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
