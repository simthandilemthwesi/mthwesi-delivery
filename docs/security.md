# MthwesiDelivery Security Documentation

## Firestore Security Rules

### Rule Structure

Firestore security rules enforce authentication and data access at the database level. Rules are evaluated on every read and write operation.

```firestore
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Helper functions
    function isAuthenticated() {
      return request.auth != null;
    }

    function isAdmin() {
      return isAuthenticated()
        && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }

    function isOwner(userId) {
      return isAuthenticated() && request.auth.uid == userId;
    }

    function isDriver() {
      return isAuthenticated()
        && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'driver';
    }

    function isMerchant() {
      return isAuthenticated()
        && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'merchant';
    }

    // Users collection
    match /users/{userId} {
      allow read: if isAuthenticated()
        && (isOwner(userId) || isAdmin()
          || (isDriver() && resource.data.role == 'driver'));
      allow create: if request.auth.uid == userId;
      allow update: if isOwner(userId) || isAdmin();
      allow delete: if isAdmin();
    }

    // Orders collection
    match /orders/{orderId} {
      allow read: if isAuthenticated()
        && (resource.data.uid == request.auth.uid
          || resource.data.merchantId == request.auth.uid
          || resource.data.driverId == request.auth.uid
          || isAdmin());
      allow create: if isAuthenticated()
        && request.resource.data.uid == request.auth.uid;
      allow update: if isAuthenticated()
        && (resource.data.merchantId == request.auth.uid
          || isDriver()
          || isAdmin());
      allow delete: if isAdmin();
    }

    // Drivers collection (only driver and admin can read)
    match /drivers/{driverId} {
      allow read: if isAuthenticated()
        && (isOwner(driverId) || isAdmin());
      allow write: if isOwner(driverId) || isAdmin();
    }

    // Coupons collection
    match /coupons/{couponId} {
      allow read: if isAuthenticated();
      allow write: if isAdmin();
    }

    // Vouchers collection
    match /vouchers/{voucherId} {
      allow read: if isAuthenticated()
        && (resource.data.purchaserId == request.auth.uid
          || resource.data.recipientEmail == get(/databases/$(database)/documents/users/$(request.auth.uid)).data.email
          || isAdmin());
      allow write: if isAdmin();
    }

    // Config collection (restricted to admin only)
    match /config/{configKey} {
      allow read, write: if isAdmin();
    }

    // Support tickets
    match /supportTickets/{ticketId} {
      allow read: if isAuthenticated()
        && (resource.data.customerId == request.auth.uid
          || resource.data.assignedAgentId == request.auth.uid
          || isAdmin());
      allow create: if isAuthenticated();
      allow update: if isAuthenticated();
      allow delete: if isAdmin();
    }

    // Notifications
    match /notifications/{notificationId} {
      allow read: if isAuthenticated()
        && resource.data.userId == request.auth.uid;
      allow write: if isAuthenticated()
        && request.resource.data.userId == request.auth.uid;
    }

    // Menus (public read for active merchants)
    match /merchants/{merchantId}/menu/{itemId} {
      allow read: if true;
      allow write: if isMerchant()
        && request.auth.uid == merchantId
        || isAdmin();
    }
  }
}
```

---

## Authentication Flows

### Email/Password
1. User submits email + password
2. Firebase Auth validates credentials
3. Returns ID token (expires in 1 hour)
4. Token sent in Authorization header for all API calls
5. Refresh token (expires in 24h) used to obtain new ID token

### OAuth (Google, Apple)
1. User taps Google/Apple sign-in button
2. OAuth provider returns credential
3. Credential exchanged for Firebase Auth token
4. First-time login creates user document in Firestore

### Phone OTP
1. User enters phone number
2. Firebase sends SMS OTP
3. User enters OTP code
4. Verification ID exchanged for Auth token
5. Used primarily for driver verification

---

## Role-Based Access Control (RBAC) Matrix

| Resource | Customer | Driver | Merchant | Support | Admin |
|----------|----------|--------|----------|---------|-------|
| Own profile | CRUD | CRUD | CRUD | R | CRUD |
| Other profiles | - | R | - | R | CRUD |
| Own orders | CRU | R | RU | R | CRUD |
| All orders | - | - | - | R | CRUD |
| Cart | CRUD | - | - | - | R |
| Menu items | R | R | CRUD | R | CRUD |
| Coupons | R | - | R | - | CRUD |
| Vouchers | RU | - | - | - | CRUD |
| Driver documents | - | CRUD | - | - | CRUD |
| Invoices | R | - | R | - | CRUD |
| Support tickets | CR | R | R | CRUD | CRUD |
| Config | - | - | - | - | CRUD |
| Payments | - | - | R | - | CRUD |
| Earnings | - | R | R | - | CRUD |
| Analytics | - | - | R | - | CRUD |
| Users management | - | - | - | - | CRUD |

C = Create, R = Read, U = Update, D = Delete

---

## Cloud Functions Least Privilege

### Service Account Roles
The Firebase Admin SDK service account is granted minimal permissions:

| Function Group | Required Permissions |
|---------------|---------------------|
| auth/onUserCreated | firestore.documents.create |
| orders/createOrder | firestore.documents.{create,read,write} |
| orders/updateOrderStatus | firestore.documents.{read,write} |
| payments/* | firestore.documents.{read,write}, cloudfunctions.functions.call |
| deliveries/* | firestore.documents.{read,write}, messaging.messages.send |
| coupons/* | firestore.documents.{read,write}, cloudfunctions.functions.call |
| vouchers/* | firestore.documents.{read,write} |
| invoices/* | firestore.documents.{read,write}, storage.objects.create |
| tracking/* | firestore.documents.{read,write} |
| smart-reply/* | firestore.documents.{read,write}, messaging.messages.send |
| webhooks/* | firestore.documents.{read,write} |
| scheduled/* | firestore.documents.{read,write} |

### Internal Function Invocation
Functions that should only be called from other functions use:
```typescript
// Marked as internal - not exposed via HTTPS
export const internalFunction = functions.runWith({
  enforceAppCheck: true,
}).firestore.document('...').onWrite(async (change) => { ... });
```

---

## API Key Management & Rotation

### Key Types
| Key | Used By | Storage Location | Rotation |
|-----|---------|-----------------|----------|
| Firebase Config | Angular app | Firebase Hosting env vars | Per release |
| PayFast Merchant Key | Cloud Functions | Firebase Secrets | 90 days |
| PayFast Passphrase | Cloud Functions | Firebase Secrets | 90 days |
| Ozow API Key | Cloud Functions | Firebase Secrets | 90 days |
| Peach Bearer Token | Cloud Functions | Firebase Secrets | 90 days |
| Courier Guy API Key | Cloud Functions | Firebase Secrets | 90 days |
| Dialogflow SA Key | Cloud Functions | Firebase Secrets | 180 days |
| Cloudflare Worker Secret | Worker env vars + Firebase | wrangler.toml (env) | 90 days |
| n8n Webhook Secret | Functions + n8n | Firebase Secrets | 90 days |
| Slack Webhook URL | Cloud Functions | Firestore config | As needed |

### Rotation Procedure
```
1. Generate new key in provider's console
2. Store in Firebase Secrets:
   firebase functions:secrets:set PAYFAST_SECRET_KEY
3. Update if referenced in Firestore config document
4. Deploy functions:
   firebase deploy --only functions
5. Verify integration tests pass
6. Revoke old key after 48h monitoring period
```

---

## POPIA Compliance Checklist

### 1. Data Collection Consent
- [ ] Consent checkbox on registration (explicit opt-in)
- [ ] Separate consent for marketing communications
- [ ] Consent records stored in Firestore (`users/{uid}/consents`)
- [ ] Withdraw consent mechanism in Settings
- [ ] Cookie consent banner on web app

### 2. Purpose Limitation
- [ ] Data collected only for specified purposes:
  - Order processing and delivery
  - Payment processing
  - Customer support
  - Service improvement analytics
- [ ] Data not used for purposes beyond original consent

### 3. Data Minimization
- [ ] Only essential data collected at registration
- [ ] Optional fields clearly marked
- [ ] Documents retained only while driver/merchant is active
- [ ] No collection of biometric or sensitive personal data

### 4. Access and Correction Rights
- [ ] Users can view all personal data via Settings > Privacy
- [ ] Users can update profile information directly
- [ ] Data access request API: `GET /privacy/data`
- [ ] Data correction request API: `POST /privacy/correct`
- [ ] Response within 21 calendar days per POPIA requirements

### 5. Data Breach Notification Procedure
```
1. DETECT: Automated monitoring flags unusual access patterns
2. ASSESS: Security team assesses scope within 1 hour
3. CONTAIN: Revoke compromised credentials, block access
4. NOTIFY: Inform Information Regulator within 72 hours
5. COMMUNICATE: Notify affected users if material risk
6. REMEDIATE: Fix vulnerability, update security measures
7. DOCUMENT: Complete breach report for regulatory review
```
- Contact: security@mthwesidelivery.co.za
- Information Regulator: inforeg@justice.gov.za

### 6. Data Retention and Deletion Policy
| Data Type | Retention Period | Deletion Method |
|-----------|-----------------|-----------------|
| User profile | Duration of account + 12 months | Soft delete, then hard delete |
| Order history | 5 years (legal requirement) | Anonymized after 5 years |
| Payment records | 5 years (SARS requirement) | Archived, not deleted |
| Chat messages | Duration of ticket + 12 months | Hard delete |
| Location data | 30 days | Aggregated, then deleted |
| Document uploads | Duration of account + 6 months | Storage deletion |
| Logs | 90 days | Automatic rotation |
| Backups | 30 days | Automatic rotation |

---

## PCI Compliance via Tokenized Payments

MthwesiDelivery does not store raw card data. All payment processing is handled by PCI DSS Level 1 compliant providers:

- **PayFast**: SA-owned PCI DSS Level 1 compliant gateway
- **Ozow**: EFT payment, no card data handled
- **Peach Payments**: PCI DSS Level 1 compliant with tokenization

### Implementation
```typescript
// Client-side: tokenize card before sending to our server
const token = await peach.payments.createToken({
  card: { number, expiry, cvv }
});

// Server-side: use token to charge
await peach.payments.charge(token, amount, currency);
// We never see or store the raw card number
```

---

## Secrets Management

### GitHub Secrets (CI/CD)
Stored in GitHub repository Settings > Secrets and variables:
- `FIREBASE_SERVICE_ACCOUNT` - Firebase deployment credentials
- `CLOUDFLARE_API_TOKEN` - Cloudflare Worker deployment
- `SENTRY_AUTH_TOKEN` - Source map uploads
- `NPM_TOKEN` - Private package access

### Firebase Secrets (Production)
Managed via Firebase CLI:
```
firebase functions:secrets:set SECRET_NAME
```
Accessed in code via:
```typescript
import { defineSecret } from 'firebase-functions/params';
export const payfastSecret = defineSecret('PAYFAST_SECRET_KEY');
```

### Cloudflare Worker Secrets
Managed via wrangler CLI:
```
npx wrangler secret put WORKER_API_SECRET
```
Accessed via `env` binding in Worker code.

---

## Rate Limiting Strategy

### Cloudflare Edge
- Per-IP rate limiting for coupon/voucher validation endpoints
- Default: 100 requests per 60-second window
- Implemented via KV store with sliding window
- Returns HTTP 429 with `Retry-After` header when exceeded

### Firebase Cloud Functions
- Firebase enforces per-function rate limits
- Additional application-level rate limiting:
  - `createOrder`: 10 requests/min per user
  - `validateCoupon`: 30 requests/min per user
  - `assignDriver`: 20 requests/min per merchant
  - Authentication endpoints: Firebase built-in protection

### Implementation
```typescript
// App-level rate limiting
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count++;
  return true;
}
```

---

## Audit Logging

### What is Logged
| Event | Logged Data | Retention |
|-------|-------------|-----------|
| User registration | uid, email, timestamp, IP | 90 days |
| Order created | orderId, uid, amount, merchantId | 90 days |
| Order status change | orderId, oldStatus, newStatus, changedBy | 90 days |
| Payment event | orderId, amount, status, provider ref | 5 years |
| Driver assignment | orderId, driverId, method | 90 days |
| Admin action | adminUid, action, target, timestamp | 1 year |
| Failed login | email, IP, timestamp, attempt count | 30 days |
| API key rotation | rotatedBy, keyType, timestamp | 1 year |
| Security rule violation | uid, resource, action, blocked reason | 90 days |

### Log Storage
- **Application logs**: Firebase Cloud Functions logs (retention: 90 days)
- **Audit logs**: Firestore `auditLogs` collection (retention: per type above)
- **Security events**: Sentry (retention: 90 days)
- **Payment events**: Archived to Cloud Storage (retention: 5 years)

### Audit Log Query
```typescript
// Query audit logs for a specific order
const logs = await firestore
  .collection('auditLogs')
  .where('orderId', '==', orderId)
  .orderBy('timestamp', 'desc')
  .limit(50)
  .get();
```
