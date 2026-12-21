FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev
COPY . .
# Cloud Run sets PORT; the server reads process.env.PORT.
CMD ["node", "--experimental-strip-types", "server.ts"]
