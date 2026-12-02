#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# MthwesiDelivery - Full Deployment Orchestrator
# ============================================================
# This script orchestrates the complete deployment pipeline:
#   1. Build frontend
#   2. Deploy Cloudflare Workers
#   3. Deploy Firebase Functions
#   4. Deploy Firebase Hosting + Rules
#   5. Run Firestore indexes
#   6. Verify all services health
# ============================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info()  { echo -e "${BLUE}[INFO]${NC}  $1"; }
log_ok()    { echo -e "${GREEN}[OK]${NC}    $1"; }
log_warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

cleanup() {
    log_warn "Deployment interrupted or failed. Check logs above for details."
    exit 1
}
trap cleanup ERR

echo -e "${BLUE}"
echo "============================================"
echo "   MthwesiDelivery - Full Deployment"
echo "   $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "============================================"
echo -e "${NC}"

# --------------- Configuration ---------------
FIREBASE_PROJECT="${FIREBASE_PROJECT:-mthwesidelivery}"
NODE_ENV="${NODE_ENV:-production}"
SKIP_WORKERS="${SKIP_WORKERS:-false}"
SKIP_FUNCTIONS="${SKIP_FUNCTIONS:-false}"
SKIP_HOSTING="${SKIP_HOSTING:-false}"

# --------------- Prerequisites Check ---------------
log_info "Checking prerequisites..."

command -v node &>/dev/null || { log_error "Node.js is required"; exit 1; }
command -v npm  &>/dev/null || { log_error "npm is required"; exit 1; }
command -v firebase &>/dev/null || { log_warn "Firebase CLI not found. Installing..."; npm install -g firebase-tools; }
command -v npx &>/dev/null || { log_error "npx is required"; exit 1; }

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 22 ]; then
    log_error "Node.js 22+ required (found v$(node -v))"
    exit 1
fi
log_ok "Prerequisites satisfied (Node.js $(node -v))"

# --------------- Step 1: Build Frontend ---------------
echo ""
log_info "Step 1/6: Building frontend..."

if [ -d "$ROOT_DIR/frontend" ]; then
    cd "$ROOT_DIR/frontend"
    npm ci --omit=dev
    npm run build
    log_ok "Frontend build complete"
else
    log_warn "Frontend directory not found. Skipping."
fi

# --------------- Step 2: Deploy Cloudflare Workers ---------------
echo ""
if [ "$SKIP_WORKERS" != "true" ] && [ -d "$ROOT_DIR/cloudflare-workers" ]; then
    log_info "Step 2/6: Deploying Cloudflare Workers..."

    cd "$ROOT_DIR/cloudflare-workers"
    npm ci --omit=dev
    npx wrangler deploy

    log_ok "Cloudflare Workers deployed"
else
    log_warn "Cloudflare Workers deployment skipped"
fi

# --------------- Step 3: Deploy Firebase Functions ---------------
echo ""
if [ "$SKIP_FUNCTIONS" != "true" ] && [ -d "$ROOT_DIR/functions" ]; then
    log_info "Step 3/6: Deploying Firebase Functions..."

    cd "$ROOT_DIR/functions"
    npm ci --omit=dev
    npm run build

    cd "$ROOT_DIR"
    firebase deploy --only functions --project "$FIREBASE_PROJECT"

    log_ok "Firebase Functions deployed"
else
    log_warn "Firebase Functions deployment skipped"
fi

# --------------- Step 4: Deploy Firebase Hosting + Rules ---------------
echo ""
if [ "$SKIP_HOSTING" != "true" ]; then
    log_info "Step 4/6: Deploying Firebase Hosting & Rules..."

    cd "$ROOT_DIR"
    firebase deploy --only hosting,firestore:rules,storage:rules --project "$FIREBASE_PROJECT"

    log_ok "Firebase Hosting, Firestore rules & Storage rules deployed"
else
    log_warn "Firebase Hosting deployment skipped"
fi

# --------------- Step 5: Deploy Firestore Indexes ---------------
echo ""
log_info "Step 5/6: Deploying Firestore indexes..."

cd "$ROOT_DIR"
firebase deploy --only firestore:indexes --project "$FIREBASE_PROJECT"

log_ok "Firestore indexes deployed"

# --------------- Step 6: Verify Services ---------------
echo ""
log_info "Step 6/6: Verifying service health..."

VERIFY_FAILED=0

# Firebase Hosting
HOSTING_URL="https://${FIREBASE_PROJECT}.web.app"
if curl -s -o /dev/null -w "%{http_code}" "$HOSTING_URL" | grep -q "200"; then
    log_ok "Firebase Hosting: $HOSTING_URL (reachable)"
else
    log_warn "Firebase Hosting: $HOSTING_URL (unreachable or not yet propagated)"
    VERIFY_FAILED=$((VERIFY_FAILED + 1))
fi

# Cloudflare Workers
if [ "$SKIP_WORKERS" != "true" ]; then
    WORKER_URL="${CLOUDFLARE_WORKER_URL:-https://coupon.mthwesidelivery.workers.dev}"
    if curl -s -o /dev/null -w "%{http_code}" "$WORKER_URL/health" | grep -q "200"; then
        log_ok "Cloudflare Worker: $WORKER_URL (healthy)"
    else
        log_warn "Cloudflare Worker health check failed"
        VERIFY_FAILED=$((VERIFY_FAILED + 1))
    fi
fi

echo ""
echo "============================================"
if [ $VERIFY_FAILED -eq 0 ]; then
    log_ok "All services deployed and verified successfully!"
else
    log_warn "Deployment completed with $VERIFY_FAILED verification warning(s)."
fi
echo "============================================"
