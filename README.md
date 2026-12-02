<div align="center">
  <h1>MthwesiDelivery</h1>
  <p><strong>All-in-One Delivery Platform — Restaurant, Grocery, Retail & Parcel</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Angular-DD0031?style=flat&logo=angular&logoColor=white" alt="Angular 19">
    <img src="https://img.shields.io/badge/Firebase-FFCA28?style=flat&logo=firebase&logoColor=black" alt="Firebase">
    <img src="https://img.shields.io/badge/Cloudflare%20Workers-F38020?style=flat&logo=cloudflare&logoColor=white" alt="Cloudflare Workers">
    <img src="https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white" alt="Vite 6">
    <img src="https://img.shields.io/badge/n8n-1D1D1D?style=flat&logo=n8n&logoColor=white" alt="n8n">
    <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat&logo=vitest&logoColor=white" alt="Vitest">
    <img src="https://img.shields.io/badge/Playwright-45BA4B?style=flat&logo=playwright&logoColor=white" alt="Playwright">
    <img src="https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=flat&logo=tailwindcss&logoColor=white" alt="Tailwind CSS">
  </p>
</div>

---

## Architecture Overview

### Frontend (Angular + Vite)
Angular 19 standalone component SPA built with Vite 6 and Tailwind CSS 3.4. Features Angular Universal SSR for SEO and initial load performance, service worker PWA support for offline capability, and 12+ modular feature areas (auth, orders, cart, driver, merchant, admin, tracking, wallet, support, analytics).

### Backend (Firebase Cloud Functions)
Node.js 22 serverless backend with 22 Cloud Functions organized by domain (auth, orders, payments, deliveries, coupons, vouchers, invoices, tracking, smart-reply, webhooks, scheduled). Uses Firestore for NoSQL data, Firebase Auth for authentication, Cloud Storage for documents and invoice PDFs, and Firebase Cloud Messaging for push notifications.

### Edge (Cloudflare Workers)
Two Workers (coupon-worker, voucher-worker) running at the edge for sub-millisecond coupon validation via KV caching, rate limiting, and code generation with checksum verification. Reduces Firestore read costs and improves response times for high-frequency operations.

### Automation (n8n + Zapier)
Self-hosted n8n workflows handle order processing automation, courier dispatch fallback, and notification sequencing. Zapier connects to third-party services for CRM, email marketing, and customer communication channels.

---

## Quick Start

### Prerequisites
- Node.js 22+
- Firebase CLI: `npm install -g firebase-tools`
- Cloudflare account for Workers
- Docker (for n8n)

### 1. Clone the Repository
```bash
git clone https://github.com/mthwesi/mthwesi-delivery.git
cd mthwesi-delivery
```

### 2. Install Dependencies
```bash
# Frontend
cd frontend && npm install

# Functions
cd ../functions && npm install

# Cloudflare Workers
cd ../cloudflare-workers && npm install
```

### 3. Set Up Firebase
```bash
# Login to Firebase
firebase login

# Initialize project
firebase init

# Download service account (place in functions/)
firebase functions:config:get > .env
```

### 4. Set Up Cloudflare
```bash
# Login to Cloudflare
npx wrangler login

# Configure KV namespaces
npx wrangler kv:namespace create "COUPONS_KV"
npx wrangler kv:namespace create "VOUCHERS_KV"
```

### 5. Run Firebase Emulators
```bash
./scripts/setup-emulators.sh
```

### 6. Seed Data
```bash
npx tsx scripts/seed-data.ts
```

### 7. Start Development Server
```bash
cd frontend && npm run dev
```

---

## Environment Variables

### Frontend (`frontend/.env`)
```
VITE_FIREBASE_API_KEY=xxx
VITE_FIREBASE_AUTH_DOMAIN=xxx
VITE_FIREBASE_DATABASE_URL=xxx
VITE_FIREBASE_PROJECT_ID=mthwesi-delivery
VITE_FIREBASE_STORAGE_BUCKET=xxx
VITE_FIREBASE_MESSAGING_SENDER_ID=xxx
VITE_FIREBASE_APP_ID=xxx
VITE_PAYFAST_MERCHANT_ID=xxx
VITE_GOOGLE_MAPS_API_KEY=xxx
VITE_SENTRY_DSN=xxx
```

### Functions (`functions/.env`)
```
PAYFAST_MERCHANT_ID=xxx
PAYFAST_MERCHANT_KEY=xxx
PAYFAST_PASSPHRASE=xxx
OZOW_SITE_CODE=xxx
OZOW_API_KEY=xxx
PEACH_ENTITY_ID=xxx
PEACH_BEARER_TOKEN=xxx
COURIER_GUY_API_KEY=xxx
COURIER_GUY_API_SECRET=xxx
FASTWAY_CLIENT_ID=xxx
FASTWAY_CLIENT_SECRET=xxx
ARAMEX_API_KEY=xxx
ARAMEX_API_SECRET=xxx
PAXI_API_KEY=xxx
SLACK_WEBHOOK_URL=xxx
SENTRY_DSN=xxx
```

### Cloudflare Workers (`cloudflare-workers/wrangler.toml`)
```toml
[vars]
ENVIRONMENT = "production"
RATE_LIMIT_MAX = "100"
COUPON_PREFIX = "MTH"

[[kv_namespaces]]
binding = "COUPONS_KV"
id = "your-kv-namespace-id"
```

---

## Project Structure

```
mthwesi-delivery/
├── .github/                    # GitHub Actions workflows
│   └── workflows/
│       ├── deploy.yml
│       └── test.yml
├── cloudflare-workers/         # Edge compute
│   ├── coupon-worker/
│   │   └── src/index.ts       # Coupon validation, generation, KV cache
│   ├── voucher-worker/
│   │   └── src/index.ts       # Voucher redemption, validation
│   ├── package.json
│   └── wrangler.toml
├── docs/                       # Documentation
│   ├── architecture.md
│   ├── api-reference.md
│   ├── merchant-onboarding.md
│   ├── driver-onboarding.md
│   ├── runbook.md
│   ├── firestore-schema.md
│   ├── courier-integration.md
│   └── security.md
├── firebase/
│   ├── firestore.rules
│   └── firestore.indexes.json
├── frontend/                   # Angular SPA
│   ├── public/
│   │   ├── icons/
│   │   └── manifest.webmanifest
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/          # Services, guards, interceptors
│   │   │   ├── features/      # Feature modules (auth, orders, cart, etc.)
│   │   │   └── shared/        # Shared components, pipes, directives
│   │   ├── environments/
│   │   ├── index.html
│   │   ├── main.ts
│   │   └── styles.scss
│   ├── angular.json
│   ├── package.json
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── vite.config.ts
├── functions/                  # Firebase Cloud Functions
│   ├── src/
│   │   ├── auth/
│   │   ├── orders/
│   │   ├── payments/
│   │   ├── deliveries/
│   │   ├── coupons/
│   │   ├── vouchers/
│   │   ├── invoices/
│   │   ├── tracking/
│   │   ├── smart-reply/
│   │   ├── webhooks/
│   │   ├── scheduled/
│   │   └── index.ts
│   ├── package.json
│   └── tsconfig.json
├── n8n-workflows/              # n8n automation templates
│   ├── order-processing.json
│   ├── courier-dispatch.json
│   └── notifications.json
├── scripts/
│   ├── deploy-all.sh
│   ├── generate-firebase-config.sh
│   ├── seed-data.ts
│   └── setup-emulators.sh
├── smart-reply/
│   ├── dialogflow-cx/
│   │   ├── agent.json
│   │   └── intents/
│   ├── rasa/
│   │   ├── domain.yml
│   │   └── stories.yml
│   └── escalation-hooks/
│       └── slack-template.json
├── terraform/                  # Infrastructure as Code
│   └── main.tf
├── tests/
│   ├── e2e/
│   │   ├── checkout.spec.ts
│   │   └── driver-flow.spec.ts
│   └── unit/
│       ├── checkout-flow.spec.ts
│       ├── coupon-redemption.spec.ts
│       ├── driver-assignment.spec.ts
│       ├── invoice-generation.spec.ts
│       ├── smart-reply-escalation.spec.ts
│       └── cloudflare-worker.spec.ts
├── zapier-templates/
├── docker-compose.yml
├── Dockerfile
└── package.json
```

---

## Available Scripts

### Frontend
| Script | Description |
|--------|-------------|
| `npm run dev` | Start Vite dev server on :4200 |
| `npm run build` | Production build |
| `npm run test` | Run Vitest unit tests |
| `npm run test:ci` | Run tests with coverage |
| `npm run e2e` | Run Playwright E2E tests |
| `npm run lint` | Run ESLint |
| `npm run analyze` | Analyze bundle size |

### Functions
| Script | Description |
|--------|-------------|
| `npm run build` | Compile TypeScript |
| `npm run serve` | Start emulator |
| `npm run deploy` | Deploy to Firebase |
| `npm run test` | Run Vitest tests |
| `npm run logs` | View function logs |

### Cloudflare Workers
| Script | Description |
|--------|-------------|
| `npm run dev` | Start dev server on :8787 |
| `npm run deploy` | Deploy to Cloudflare |
| `npm run test` | Run Worker tests |

---

## Deployment

### Full Deployment
```bash
./scripts/deploy-all.sh
```

### Individual Deployments
```bash
# Frontend
cd frontend && npm run build && firebase deploy --only hosting

# Functions
cd functions && npm run build && firebase deploy --only functions

# Cloudflare Workers
cd cloudflare-workers && npx wrangler deploy --env production

# n8n
docker-compose up -d
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Angular 19, Vite 6, Tailwind CSS 3.4, TypeScript 5.6 |
| SSR | Angular Universal |
| PWA | @angular/service-worker, ngsw-config |
| Backend | Firebase Cloud Functions, Node.js 22 |
| Database | Firestore (NoSQL) |
| Auth | Firebase Auth, OAuth, Phone OTP |
| Storage | Firebase Cloud Storage |
| Edge | Cloudflare Workers, KV |
| Automation | n8n, Zapier |
| AI | Dialogflow CX, Rasa |
| Payments | PayFast, Ozow, Peach Payments |
| Courier | The Courier Guy, Fastway, PAXI, Aramex |
| Monitoring | Sentry, Firebase Performance, Cloudflare Analytics |
| CI/CD | GitHub Actions |
| Infrastructure | Terraform |
| Testing | Vitest, Playwright |

---

## License

This project is proprietary software. All rights reserved.

## Contributors

- Themba Mthwesi — CTO & Lead Developer
- MthwesiDelivery Team

---

<div align="center">
  <p>Built with ❤️ in South Africa</p>
  <p>
    <a href="mailto:info@mthwesidelivery.co.za">info@mthwesidelivery.co.za</a>
  </p>
</div>
"# mthwesi-delivery" 
