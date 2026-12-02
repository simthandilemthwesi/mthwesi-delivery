#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# MthwesiDelivery - Firebase Emulators Setup
# ============================================================
# Initializes and starts Firebase emulators for local development.
# Supports both Docker-based and direct CLI-based execution.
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
log_warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

cleanup() {
    log_warn "Emulator setup interrupted. Cleaning up..."
    docker rm -f mthwesi-firebase-emulator 2>/dev/null || true
    lsof -ti :9099 -ti :5001 -ti :8080 -ti :5000 -ti :9199 -ti :8085 -ti :4000 | xargs kill -9 2>/dev/null || true
    exit 1
}
trap cleanup ERR INT TERM

echo -e "${BLUE}"
echo "============================================"
echo "   MthwesiDelivery - Emulators Setup"
echo "============================================"
echo -e "${NC}"

# --------------- Configuration ---------------
USE_DOCKER="${USE_DOCKER:-false}"
GCLOUD_PROJECT="${GCLOUD_PROJECT:-mthwesidelivery-dev}"
FUNCTIONS_DIR="${FUNCTIONS_DIR:-$ROOT_DIR/functions}"

# --------------- Prerequisites ---------------
log_info "Checking prerequisites..."

if [ "$USE_DOCKER" = "true" ]; then
    command -v docker &>/dev/null || { log_error "Docker is required when USE_DOCKER=true"; exit 1; }
    log_ok "Docker available"
else
    command -v java &>/dev/null || { log_error "Java is required for emulators (install via: apt install default-jre)"; exit 1; }
    command -v firebase &>/dev/null || { log_warn "Firebase CLI not found. Installing..."; npm install -g firebase-tools; }
    log_ok "Firebase CLI available"
fi

command -v node &>/dev/null && log_ok "Node.js $(node -v) available"
command -v npm &>/dev/null && log_ok "npm available"

# --------------- Kill existing emulators ---------------
log_info "Cleaning up existing emulator processes..."

lsof -ti :9099 -ti :5001 -ti :8080 -ti :5000 -ti :9199 -ti :8085 -ti :4000 2>/dev/null | xargs kill -9 2>/dev/null || true
docker rm -f mthwesi-firebase-emulator 2>/dev/null || true

sleep 2
log_ok "Ports cleared"

# --------------- Build functions (if needed) ---------------
if [ -d "$FUNCTIONS_DIR" ]; then
    log_info "Building Cloud Functions for emulation..."

    cd "$FUNCTIONS_DIR"
    if [ -f "package.json" ]; then
        if [ ! -d "node_modules" ]; then
            npm ci
        fi
        if [ -f "tsconfig.json" ]; then
            npx tsc || log_warn "TypeScript build had errors (emulator may still work)"
        fi
    fi
    log_ok "Functions built"
fi

# --------------- Start emulators ---------------
echo ""
log_info "Starting Firebase emulators..."
log_info "Project: ${GCLOUD_PROJECT}"
log_info "Emulator UI: http://localhost:4000"

if [ "$USE_DOCKER" = "true" ]; then
    # Docker-based emulator
    docker run -d \
        --name mthwesi-firebase-emulator \
        -p 9099:9099 \
        -p 5001:5001 \
        -p 8080:8080 \
        -p 5000:5000 \
        -p 9199:9199 \
        -p 8085:8085 \
        -p 4000:4000 \
        -e FIREBASE_PROJECT="$GCLOUD_PROJECT" \
        -e GCLOUD_PROJECT="$GCLOUD_PROJECT" \
        -v "$ROOT_DIR/firebase:/opt/workspace/firebase" \
        -v "$FUNCTIONS_DIR:/opt/workspace/functions" \
        nicholasgriffintn/firebase-emulator:latest

    log_ok "Docker-based emulators starting..."
else
    # CLI-based emulator
    cd "$ROOT_DIR"
    firebase emulators:start \
        --project "$GCLOUD_PROJECT" \
        --import ./firebase/emulator-data \
        --export-on-exit ./firebase/emulator-data &
    FIREBASE_PID=$!

    log_ok "CLI-based emulators starting (PID: $FIREBASE_PID)"
fi

# --------------- Wait for emulators to be ready ---------------
echo ""
log_info "Waiting for emulators to be ready..."

for i in $(seq 1 30); do
    AUTH_READY=false
    FIRESTORE_READY=false

    curl -s -o /dev/null http://localhost:9099 2>/dev/null && AUTH_READY=true
    curl -s -o /dev/null http://localhost:8080 2>/dev/null && FIRESTORE_READY=true

    if [ "$AUTH_READY" = true ] && [ "$FIRESTORE_READY" = true ]; then
        log_ok "All emulators are ready!"
        break
    fi

    if [ "$i" -eq 30 ]; then
        log_warn "Emulators may still be starting. Check http://localhost:4000"
    fi
    sleep 2
done

# --------------- Seed data if requested ---------------
if [ "${SEED_DATA:-false}" = "true" ]; then
    echo ""
    log_info "Seeding emulator data..."

    if [ -f "$ROOT_DIR/scripts/seed-data.ts" ]; then
        cd "$ROOT_DIR"
        npx tsx scripts/seed-data.ts
        log_ok "Seed data loaded"
    else
        log_warn "Seed script not found at scripts/seed-data.ts"
    fi
fi

# --------------- Summary ---------------
echo ""
echo -e "${GREEN}"
echo "============================================"
echo "   Emulators Running"
echo "============================================"
echo -e "${NC}"
echo "  Auth:      http://localhost:9099"
echo "  Functions: http://localhost:5001"
echo "  Firestore: http://localhost:8080"
echo "  Hosting:   http://localhost:5000"
echo "  Storage:   http://localhost:9199"
echo "  PubSub:    http://localhost:8085"
echo "  Emulator UI: http://localhost:4000"
echo ""
echo "  Redis:     localhost:6379 (via docker-compose)"
echo ""
echo "  To stop:   kill the firebase process or run"
echo "             'docker stop mthwesi-firebase-emulator'"
echo "============================================"
