# Express API image.
FROM node:20-alpine

WORKDIR /app

# Install dependencies first (cached layer).
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy application source.
COPY src ./src

EXPOSE 4000

CMD ["node", "src/index.js"]
