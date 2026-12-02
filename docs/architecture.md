# MthwesiDelivery Architecture

## System Overview

```mermaid
graph TB
    subgraph Client
        ANG[Angular SPA + Vite]
        PWA[Service Worker / PWA]
        SSR[Angular Universal SSR]
    end

    subgraph Edge
        CFW[Cloudflare Workers<br/>Coupon KV + Voucher KV]
        CDN[Cloudflare CDN]
    end

    subgraph "Firebase Backend"
        FH[Firebase Hosting]
        FCT[Cloud Functions]
        FST[Firestore]
        FCM[Cloud Messaging]
        STR[Cloud Storage]
        AUTH[Firebase Auth]
    end

    subgraph Automation
        N8N[n8n Workflows]
        ZAP[Zapier Triggers]
    end

    subgraph "Third Party"
        PF[PayFast]
        OZ[Ozow]
        PP[Peach Payments]
        DF[Dialogflow CX]
        CG[Courier Guy<br/>Fastway<br/>PAXI<br/>Aramex]
    end

    subgraph Monitoring
        SENTRY[Sentry]
        FBM[Firebase Performance]
        CFAN[Cloudflare Analytics]
    end

    ANG --> FH
    ANG --> CFW
    ANG --> SSR
    SSR --> FCT
    FCT --> FST
    FCT --> STR
    FCT --> FCM
    FCT --> AUTH
    FCT --> DF
    FCT --> PF
    FCT --> OZ
    FCT --> PP
    FCT --> CG
    CFW --> FST
    N8N --> FST
    N8N --> CG
    ZAP --> FST
    ANG --> CDN
    CFW --> CDN
    FCT --> SENTRY
    FCT --> FBM
    CFW --> CFAN
```

## Component Architecture

### Frontend (Angular + Vite)
- **Framework**: Angular 19 standalone components with OnPush change detection
- **Build**: Vite 6 with `@vitejs/plugin-angular`
- **SSR**: Angular Universal via `server.ts`
- **Styling**: Tailwind CSS 3.4 + SCSS
- **State**: RxJS with service-based state management
- **PWA**: `@angular/service-worker` with `ngsw-config.json`
- **Key Modules**: Auth, Orders, Cart, Payments, Tracking, Driver, Merchant, Admin

### Backend (Firebase Cloud Functions)
- **Runtime**: Node.js 22
- **Auth**: Firebase Auth (email/password, phone OTP)
- **Database**: Firestore (NoSQL) with optimized indexes
- **Functions**: HTTPS Callable Functions + Background Triggers
- **Functions split by domain**:
  - `auth/` - User creation hooks
  - `orders/` - Order lifecycle (create, update)
  - `payments/` - Webhooks (PayFast, Ozow, Peach Payments) + refunds
  - `deliveries/` - Driver dispatch algorithm, status updates
  - `coupons/` - Generate, validate, cache
  - `vouchers/` - Purchase, redeem
  - `invoices/` - Generate PDF invoices
  - `tracking/` - Courier tracking number assignment + event updates
  - `smart-reply/` - Dialogflow CX integration, ticket escalation
  - `webhooks/` - Courier callbacks, n8n triggers
  - `scheduled/` - Monthly coupon generation

### Edge (Cloudflare Workers)
- **Coupon Worker**: KV-backed coupon validation cache, rate limiting, code generation with checksum
- **Voucher Worker**: Voucher redemption atomicity, validation
- **Benefits**: Sub-millisecond validation, reduced Firestore reads, DDoS protection

### Automation (n8n + Zapier)
- **n8n**: Self-hosted workflow automation for order processing, courier dispatch fallback
- **Zapier**: Customer notifications, merchant alerts, CRM integration
- **Triggers**: Firestore document watchers, webhook endpoints

## Data Flow Diagrams

### Order Placement
```
Customer → Angular → createOrder() → Cloud Function
  → Validate merchant availability
  → Calculate item totals (subtotal, tax)
  → Apply coupon/voucher if provided
  → Calculate delivery fee (haversine distance)
  → Calculate service fee
  → Create order document in Firestore
  → Trigger n8n webhook (order.created)
  → Return payment redirect URL
  → Customer redirected to PayFast/Ozow/Peach
```

### Delivery Tracking
```
Driver opens app → FCM push for new assignment
  → Driver accepts → Firestore update
  → Customer notified via FCM
  → Driver marks picked up → status update
  → In-app navigation to dropoff
  → Upload proof of delivery (photo + signature)
  → Mark delivered → Firestore update
  → Invoice generated → Customer notified
```

### Coupon Redemption
```
Customer enters code → validateCoupon() Cloud Function
  → Check Cloudflare Worker KV cache (sub-ms)
  → If miss: query Firestore → warm cache
  → Validate: expiry, usage limit, min order, vertical, merchant
  → Calculate discount (% or fixed, capped)
  → Return result → Apply to order total
```

### Smart Reply
```
Customer sends message → handleMessage() Cloud Function
  → Fetch order context (status, driver, ETA)
  → Query Dialogflow CX with context
  → confidence >= 0.8 → auto-reply, no escalation
  → 0.5 <= confidence < 0.8 → draft ticket + agent notification
  → confidence < 0.5 → urgent ticket + Slack notification
  → Update support ticket in Firestore
```

## Security Architecture

### RBAC Matrix
| Role | Permissions |
|------|------------|
| customer | Create orders, view own orders, manage profile |
| driver | View assigned jobs, update delivery status, view earnings |
| merchant | View received orders, update menu, manage profile |
| admin | Full access: users, orders, coupons, settlements |
| support | View tickets, reply, escalate |
| senior_support | Escalate tickets, access all tickets |

### Firestore Security Rules
- Validate authentication on every request
- Customers can only read/write their own documents
- Drivers can only update their own status and assigned deliveries
- Merchants can only manage their own menu and orders
- Admin role required for sensitive collections (users, config)
- Cross-collection security: orders linked to uid must match auth token

### HTTPS & Secrets
- All Cloud Functions triggered over HTTPS
- API keys stored in Firebase Secrets Manager
- Cloudflare Workers use environment variables bound at deploy
- Payment provider secrets never exposed to client
- Webhook signatures verified on callback endpoints

### Rate Limiting
- Cloudflare Workers: per-IP rate limiting via KV (100 req/min default)
- Firebase Functions: Firebase's built-in rate limiting
- Auth endpoints: Firebase Auth handles brute force protection

## Deployment Architecture

### Firebase Hosting + Cloud Functions
```
firebase deploy --only hosting
firebase deploy --only functions
```

### Cloudflare Workers
```
cd cloudflare-workers
npx wrangler deploy --env production
```

### Docker / n8n
```
docker-compose up -d     # Starts n8n instance
```

## Offline / PWA Strategy
- Angular Service Worker caches app shell for instant loading
- Critical API calls queued via Background Sync API
- IndexedDB for offline cart persistence
- Fallback UI when network unavailable
- Push notifications re-engage users when back online
