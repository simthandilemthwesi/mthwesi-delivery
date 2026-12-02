#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# MthwesiDelivery - Firebase Config Generator
# ============================================================
# Generates Firebase configuration files from environment
# variables. Supports multiple environments (dev/staging/prod).
# ============================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info()  { echo -e "${BLUE}[INFO]${NC}  $1"; }
log_ok()    { echo -e "${GREEN}[OK]${NC}    $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# --------------- Environment ---------------
ENVIRONMENT="${1:-development}"
OUTPUT_DIR="${2:-$ROOT_DIR/frontend/src/environments}"

case "$ENVIRONMENT" in
  development|dev)
    SUFFIX=""
    PROJECT_ID="${FIREBASE_PROJECT:-mthwesidelivery-dev}"
    ;;
  staging)
    SUFFIX=".staging"
    PROJECT_ID="${FIREBASE_PROJECT:-mthwesidelivery-staging}"
    ;;
  production|prod)
    SUFFIX=""
    PROJECT_ID="${FIREBASE_PROJECT:-mthwesidelivery}"
    ;;
  *)
    log_error "Unknown environment: $ENVIRONMENT (use: dev, staging, production)"
    exit 1
    ;;
esac

echo -e "${BLUE}"
echo "============================================"
echo "   Firebase Config Generator"
echo "   Environment: $ENVIRONMENT"
echo "   Project:     $PROJECT_ID"
echo "============================================"
echo -e "${NC}"

# --------------- Required Variables ---------------
REQUIRED_VARS=(
  "FIREBASE_API_KEY"
  "FIREBASE_AUTH_DOMAIN"
  "FIREBASE_PROJECT_ID"
  "FIREBASE_STORAGE_BUCKET"
  "FIREBASE_MESSAGING_SENDER_ID"
  "FIREBASE_APP_ID"
)

MISSING=0
for VAR in "${REQUIRED_VARS[@]}"; do
  if [ -z "${!VAR:-}" ]; then
    log_error "Missing required environment variable: $VAR"
    MISSING=1
  fi
done

if [ "$MISSING" -eq 1 ]; then
  log_error "Please set all required environment variables and try again."
  exit 1
fi

# --------------- Optional Variables ---------------
MEASUREMENT_ID="${FIREBASE_MEASUREMENT_ID:-}"

# --------------- Create Output Directory ---------------
mkdir -p "$OUTPUT_DIR"

# --------------- Generate Environment Files ---------------

# TypeScript environment file
ENV_TS_FILE="$OUTPUT_DIR/environment$SUFFIX.ts"
cat > "$ENV_TS_FILE" << EOF
export const environment = {
  production: $([ "$ENVIRONMENT" = "production" ] && echo "true" || echo "false"),
  firebase: {
    apiKey: '${FIREBASE_API_KEY}',
    authDomain: '${FIREBASE_AUTH_DOMAIN}',
    projectId: '${PROJECT_ID}',
    storageBucket: '${FIREBASE_STORAGE_BUCKET}',
    messagingSenderId: '${FIREBASE_MESSAGING_SENDER_ID}',
    appId: '${FIREBASE_APP_ID}',
    measurementId: '${MEASUREMENT_ID}',
  },
  cloudflare: {
    couponWorkerUrl: '${CLOUDFLARE_COUPON_WORKER_URL:-https://coupon.mthwesidelivery.workers.dev}',
    voucherWorkerUrl: '${CLOUDFLARE_VOUCHER_WORKER_URL:-https://voucher.mthwesidelivery.workers.dev}',
  },
  api: {
    baseUrl: '${API_BASE_URL:-https://africa-south1-mthwesidelivery.cloudfunctions.net}',
    version: 'v1',
  },
  features: {
    coupons: true,
    vouchers: true,
    liveTracking: true,
    pushNotifications: true,
  },
};
EOF
log_ok "Generated: $ENV_TS_FILE"

# Firebase config JSON (for Firebase CLI / admin SDK)
CONFIG_JSON_FILE="$OUTPUT_DIR/firebase-config$SUFFIX.json"
cat > "$CONFIG_JSON_FILE" << EOF
{
  "apiKey": "${FIREBASE_API_KEY}",
  "authDomain": "${FIREBASE_AUTH_DOMAIN}",
  "projectId": "${PROJECT_ID}",
  "storageBucket": "${FIREBASE_STORAGE_BUCKET}",
  "messagingSenderId": "${FIREBASE_MESSAGING_SENDER_ID}",
  "appId": "${FIREBASE_APP_ID}",
  "measurementId": "${MEASUREMENT_ID}"
}
EOF
log_ok "Generated: $CONFIG_JSON_FILE"

# .env file for Docker / docker-compose
ENV_FILE="$ROOT_DIR/.env"
if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" << EOF
# MthwesiDelivery Environment Configuration
# Generated: $(date -u '+%Y-%m-%d %H:%M:%S UTC')
# Environment: ${ENVIRONMENT}

# Firebase
FIREBASE_API_KEY=${FIREBASE_API_KEY}
FIREBASE_AUTH_DOMAIN=${FIREBASE_AUTH_DOMAIN}
FIREBASE_PROJECT_ID=${PROJECT_ID}
FIREBASE_STORAGE_BUCKET=${FIREBASE_STORAGE_BUCKET}
FIREBASE_MESSAGING_SENDER_ID=${FIREBASE_MESSAGING_SENDER_ID}
FIREBASE_APP_ID=${FIREBASE_APP_ID}
FIREBASE_MEASUREMENT_ID=${MEASUREMENT_ID}
FIREBASE_TOKEN=${FIREBASE_TOKEN:-}

# Cloudflare
CLOUDFLARE_API_TOKEN=${CLOUDFLARE_API_TOKEN:-}
CLOUDFLARE_ACCOUNT_ID=${CLOUDFLARE_ACCOUNT_ID:-}
CLOUDFLARE_COUPON_WORKER_URL=${CLOUDFLARE_COUPON_WORKER_URL:-https://coupon.mthwesidelivery.workers.dev}
CLOUDFLARE_VOUCHER_WORKER_URL=${CLOUDFLARE_VOUCHER_WORKER_URL:-https://voucher.mthwesidelivery.workers.dev}

# n8n
N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY:-}
N8N_BASIC_AUTH_USER=${N8N_BASIC_AUTH_USER:-admin}
N8N_BASIC_AUTH_PASSWORD=${N8N_BASIC_AUTH_PASSWORD:-}
N8N_WEBHOOK_URL=${N8N_WEBHOOK_URL:-http://localhost:5678/}

# Redis
REDIS_PASSWORD=${REDIS_PASSWORD:-redispass}

# Sentry
SENTRY_DSN=${SENTRY_DSN:-}
SENTRY_AUTH_TOKEN=${SENTRY_AUTH_TOKEN:-}

# Services
API_BASE_URL=${API_BASE_URL:-https://africa-south1-mthwesidelivery.cloudfunctions.net}
EOF
  log_ok "Generated: $ENV_FILE"
else
  log_info ".env file exists, skipping (delete it to regenerate)"
fi

# --------------- Verify ---------------
echo ""
log_info "Verifying generated files..."
if [ -f "$ENV_TS_FILE" ] && [ -f "$CONFIG_JSON_FILE" ]; then
  log_ok "All configuration files generated successfully!"
  echo ""
  echo "  Environment files:"
  echo "    - $ENV_TS_FILE"
  echo "    - $CONFIG_JSON_FILE"
  if [ -f "$ENV_FILE" ]; then
    echo "    - $ENV_FILE"
  fi
else
  log_error "Failed to generate configuration files."
  exit 1
fi
