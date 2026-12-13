FROM node:22.23.4-alpine
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY src ./src
COPY openapi ./openapi
USER node
EXPOSE 3000
CMD ["node", "src/server.mjs"]
