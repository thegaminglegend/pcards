# The site in a container, for the Raspberry Pi (or any Linux host). Data lives in /data.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
# The scanner library comes as a file in the repo, and npm needs it to install.
COPY vendor ./vendor
RUN npm ci
# npm unpacks the 7-Zip program (price archives) without its run bit, and the site, not being root, can't add it later.
RUN chmod 0755 node_modules/7zip-bin/linux/*/7za
COPY . .
RUN npx vite build
ENV NODE_ENV=production DATA_DIR=/data HOST=0.0.0.0 PORT=15190 PUBLIC=1 TRUST_PROXY=cloudflare NODE_OPTIONS=--disable-warning=ExperimentalWarning
EXPOSE 15190
# Never root, even when run without the compose file: the image's own `node` user is uid 1000. /app stays root's, so the site can't rewrite its own code.
USER node
CMD ["node_modules/.bin/tsx", "server/index.ts"]
