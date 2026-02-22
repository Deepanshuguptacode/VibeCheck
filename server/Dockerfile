FROM node:20-alpine

WORKDIR /app

COPY server/package.json server/package-lock.json* ./

RUN npm install --production

COPY server/ .

EXPOSE 5000

ENV NODE_ENV=production

CMD ["node", "src/app.js"]
