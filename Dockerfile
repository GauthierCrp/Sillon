# Sillon v3 — image de production
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
# Outils de compilation au cas où aucun binaire précompilé n'est disponible (better-sqlite3, bcrypt)
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY . .
RUN mkdir -p database public/uploads tmp && chown -R node:node database public/uploads tmp
USER node
EXPOSE 3002
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3002/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "app.js"]
