FROM node:24-alpine
WORKDIR /app
COPY public ./public
COPY server.js package.json ./
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server.js"]
