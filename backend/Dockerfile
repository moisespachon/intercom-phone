FROM node:20-alpine

WORKDIR /app

# Copiar dependencias primero (mejor cache de Docker)
COPY package.json ./
RUN npm install --production

# Copiar código fuente
COPY src/ ./src/

EXPOSE 3001

CMD ["node", "src/server.js"]
