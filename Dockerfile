FROM n8nio/n8n:latest

USER root

RUN apk add --no-cache curl jq

WORKDIR /usr/local/n8n/custom

COPY n8n-workflows/credentials/payfast.json ./credentials/
COPY n8n-workflows/credentials/ozow.json ./credentials/
COPY n8n-workflows/credentials/peach-payments.json ./credentials/
COPY n8n-workflows/credentials/courier-apis.json ./credentials/

RUN mkdir -p /home/node/.n8n/custom && \
    chown -R node:node /home/node/.n8n /usr/local/n8n/custom

USER node

ENV N8N_CUSTOM_EXTENSIONS=/home/node/.n8n/custom

EXPOSE 5678

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
  CMD curl -f http://localhost:5678/healthz || exit 1
