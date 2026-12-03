FROM node:22-alpine AS deps

WORKDIR /app

COPY package*.json ./
COPY prisma.config.ts ./
COPY prisma ./prisma

RUN npm ci


FROM node:22-alpine AS build

WORKDIR /app

ENV NODE_ENV=production
ENV DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/strus?schema=public

COPY package*.json ./
COPY tsconfig.json ./
COPY prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src

COPY --from=deps /app/node_modules ./node_modules

RUN npx prisma generate && npm run build


FROM node:22-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./

RUN npm ci --omit=dev && npm cache clean --force

COPY prisma.config.ts ./
COPY prisma ./prisma
COPY --from=build /app/dist ./dist

USER node

EXPOSE 3000

CMD ["npm", "start"]
