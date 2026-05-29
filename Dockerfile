# node:20-slim (Debian) required — html-pdf/PhantomJS needs glibc & fontconfig
FROM node:20-slim
WORKDIR /app

# bzip2 needed to extract PhantomJS tarball during npm install
# ca-certificates already present in base image (skip to avoid openssl pull)
RUN apt-get update && apt-get install -y --no-install-recommends \
    bzip2 \
    fontconfig \
    libfontconfig1 \
    libfreetype6 \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
# PHANTOMJS_CDNURL uses a reliable mirror so the binary download doesn't fail
ENV PHANTOMJS_CDNURL=https://bitbucket.org/ariya/phantomjs/downloads
RUN npm ci --omit=dev --legacy-peer-deps

COPY . .

EXPOSE 3002

CMD ["node", "index.js"]
