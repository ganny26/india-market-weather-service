FROM node:24-alpine
WORKDIR /service
COPY package*.json ./
RUN npm ci
COPY api ./api
COPY providers.ts server.ts tsconfig.json ./
USER node
EXPOSE 4000
CMD ["npm","run","dev"]
