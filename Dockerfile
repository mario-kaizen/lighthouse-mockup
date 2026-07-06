FROM node:20-alpine

WORKDIR /app

# Zero runtime dependencies — copy the whole app.
COPY package.json ./
COPY server.js ./
COPY index.html ./

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

# Persistent volume mounts here (Coolify storage). Comments survive redeploys.
RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 3000

CMD ["node", "server.js"]
