FROM node:22.24.0-bookworm-slim
RUN ["sh", "-ceu", "apt-get update && apt-get install -y --no-install-recommends qpdf poppler-utils util-linux tesseract-ocr tesseract-ocr-eng tesseract-ocr-spa tesseract-ocr-ita tesseract-ocr-deu tesseract-ocr-fra tesseract-ocr-kor fonts-noto-cjk && rm -rf /var/lib/apt/lists/*"]
COPY --chown=node:node . /home/node/overdot/
WORKDIR /home/node/overdot
RUN ["install", "-d", "-m", "0700", "-o", "node", "-g", "node", "/home/node/overdot-storage", "/home/node/overdot-voice"]
USER node
ENV NEXT_TELEMETRY_DISABLED=1
RUN ["corepack", "pnpm", "install", "--frozen-lockfile"]
RUN ["corepack", "pnpm", "build"]
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "apps/web/node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "0.0.0.0", "--port", "3000"]
