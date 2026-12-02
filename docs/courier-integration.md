# Courier Integration Guide

## Overview

MthwesiDelivery integrates with four major South African courier partners for parcel delivery. When in-house drivers are unavailable or for longer-distance deliveries, the system automatically falls back to partner couriers via the dispatch algorithm.

---

## Supported Couriers

| Courier | API Version | Regions | Services |
|---------|-------------|---------|----------|
| The Courier Guy | v3 | National | Same-day, overnight, economy |
| Fastway | v2 | Major metros | Same-day, express |
| PAXI | v1 | National (PEP/ Ackermans) | Economy parcel delivery |
| Aramex | v2 | National + International | Express, economy, international |

---

## The Courier Guy API

### Base URL
```
Production: https://api.thecourierguy.co.za/v3
Sandbox:   https://api-sandbox.thecourierguy.co.za/v3
```

### Authentication
```
Header: x-api-key: {api_key}
Header: x-api-secret: {api_secret}
```

### Rate Card
```
POST /rates
{
  "collectionAddress": {
    "postalCode": "2196",
    "country": "ZA"
  },
  "deliveryAddress": {
    "postalCode": "8001",
    "country": "ZA"
  },
  "parcels": [
    {
      "weight": 2.5,
      "length": 30,
      "width": 20,
      "height": 15
    }
  ]
}

Response:
{
  "services": [
    {
      "serviceCode": "SD",
      "serviceName": "Same Day",
      "price": 89.00,
      "transitDays": 0,
      "estimatedDelivery": "2026-05-15T18:00:00Z"
    },
    {
      "serviceCode": "ON",
      "serviceName": "Overnight",
      "price": 65.00,
      "transitDays": 1,
      "estimatedDelivery": "2026-05-16T18:00:00Z"
    }
  ]
}
```

### Create Shipment
```
POST /shipments
{
  "reference": "ORD-20260515-A1B2C3",
  "serviceCode": "SD",
  "collectionAddress": {
    "company": "Pizza Palace",
    "contact": "John",
    "phone": "+27721234567",
    "address": "15 Peter Place",
    "suburb": "Sandton",
    "city": "Johannesburg",
    "province": "Gauteng",
    "postalCode": "2196"
  },
  "deliveryAddress": {
    "contact": "Jane Doe",
    "phone": "+27729876543",
    "address": "42 Beach Road",
    "suburb": "Sea Point",
    "city": "Cape Town",
    "province": "Western Cape",
    "postalCode": "8001"
  },
  "parcels": [{
    "weight": 2.5,
    "length": 30,
    "width": 20,
    "height": 15,
    "description": "Clothing items",
    "value": 500.00
  }]
}

Response 201:
{
  "waybill": "CG-1234567890",
  "trackingNumber": "CG-1234567890",
  "labelUrl": "https://labels.thecourierguy.co.za/CG-1234567890.pdf",
  "status": "booked"
}
```

### Tracking
```
GET /tracking/{trackingNumber}

Response:
{
  "trackingNumber": "CG-1234567890",
  "status": "in_transit",
  "events": [
    {
      "timestamp": "2026-05-15T10:00:00Z",
      "location": "Sandton Depot",
      "status": "collected",
      "description": "Parcel collected from sender"
    },
    {
      "timestamp": "2026-05-15T14:00:00Z",
      "location": "Midrand Hub",
      "status": "in_transit",
      "description": "Parcel in transit to delivery facility"
    }
  ]
}
```

### Labels
```
GET /labels/{waybill}
Response: application/pdf (ZPL also available)
```

---

## Fastway API

### Base URL
```
Production: https://api.fastway.co.za/v2
Sandbox:   https://api-sandbox.fastway.co.za/v2
```

### Authentication
```
Header: Authorization: Bearer {access_token}
```

Obtain token:
```
POST /oauth/token
{
  "client_id": "...",
  "client_secret": "...",
  "grant_type": "client_credentials"
}
```

### Rate Calculation
```
POST /rates/calculate
{
  "from_postcode": "2196",
  "to_postcode": "8001",
  "parcel_type": "parcel",
  "weight": 2.5,
  "length": 30,
  "width": 20,
  "height": 15
}
```

### Create Manifest
```
POST /manifests
{
  "reference": "ORD-20260515-A1B2C3",
  "service_level": "EXPRESS",
  "collection": {
    "location_id": "LOC-001",
    "ready_time": "2026-05-15T10:00:00Z",
    "close_time": "2026-05-15T16:00:00Z"
  },
  "consignments": [
    {
      "reference": "ORD-20260515-A1B2C3",
      "delivery": {
        "company": "Jane Doe",
        "phone": "+27729876543",
        "address_1": "42 Beach Road",
        "city": "Cape Town",
        "postcode": "8001"
      },
      "parcels": [
        {
          "weight": 2.5,
          "description": "Clothing"
        }
      ]
    }
  ]
}
```

### Tracking
```
GET /tracking/{trackingNumber}
```

---

## PAXI API

### Base URL
```
Production: https://api.paxi.co.za/v1
Sandbox:   https://api-sandbox.paxi.co.za/v1
```

### Authentication
```
Header: x-api-key: {api_key}
Header: x-api-version: 1
```

### Parcel Requirements
| Dimension | Minimum | Maximum |
|-----------|---------|---------|
| Weight | 0.1 kg | 25 kg |
| Length | 10 cm | 100 cm |
| Width | 5 cm | 50 cm |
| Height | 1 cm | 50 cm |
| Value | R1 | R5,000 |

### Create Parcel
```
POST /parcels
{
  "reference": "ORD-20260515-A1B2C3",
  "sender": {
    "name": "Pizza Palace",
    "phone": "+27721234567",
    "email": "orders@pizzapalace.co.za"
  },
  "recipient": {
    "name": "Jane Doe",
    "phone": "+27729876543",
    "email": "jane@example.com"
  },
  "origin_store": "PEP-001",
  "destination_store": "PEP-042",
  "parcel": {
    "weight": 2.5,
    "length": 30,
    "width": 20,
    "height": 15,
    "description": "Clothing",
    "value": 500.00
  }
}

Response 201:
{
  "trackingNumber": "PAXI-1234567890",
  "paxCode": "PX-ABC-123",
  "labelUrl": "https://labels.paxi.co.za/PAXI-1234567890.pdf",
  "dropoffStore": "PEP Wonderboom",
  "dropoffAddress": "Shop 1, Wonderboom Junction, Pretoria"
}
```

### Generate Label
```
GET /parcels/{trackingNumber}/label
Response: application/pdf
```

### Drop-off Process
1. Sender takes parcel to specified PEP/Ackermans store
2. Store scans PAXI code
3. Parcel enters PAXI network
4. Recipient collects from destination PEP/Ackermans
5. Recipient receives SMS notification with collection code

### Tracking
```
GET /parcels/{trackingNumber}/tracking
```

---

## Aramex API

### Base URL
```
Production: https://api.aramex.co.za/shipping/v2
Sandbox:   https://api-sandbox.aramex.co.za/shipping/v2
```

### Authentication
```
Header: x-api-key: {api_key}
Header: x-api-secret: {api_secret}
```

### Rate Quote
```
POST /rates
{
  "origin": { "country": "ZA", "postalCode": "2196" },
  "destination": { "country": "ZA", "postalCode": "8001" },
  "parcels": [{
    "weight": 2.5,
    "dimensions": { "length": 30, "width": 20, "height": 15 }
  }]
}
```

### Create Shipment
```
POST /shipments
{
  "reference": "ORD-20260515-A1B2C3",
  "service": "EXPRESS",
  "shipper": {
    "company": "Pizza Palace",
    "contact": "John",
    "phone": "+27721234567",
    "address": "15 Peter Place, Sandton, Johannesburg, 2196"
  },
  "receiver": {
    "company": "Jane Doe",
    "contact": "Jane",
    "phone": "+27729876543",
    "address": "42 Beach Road, Sea Point, Cape Town, 8001"
  },
  "parcels": [{
    "weight": 2.5,
    "dimensions": { "length": 30, "width": 20, "height": 15 },
    "description": "Clothing",
    "value": 500.00
  }]
}
```

### Tracking
```
GET /tracking/{trackingNumber}
```

### Label Printing
```
GET /labels/{waybillNumber}
Response: application/pdf (thermal label, A4 label)
```

---

## Standard Webhook Format

All courier callbacks are POSTed to:
```
POST https://api.mthwesidelivery.co.za/webhooks/courier
```

### Webhook Payload
```json
{
  "courier": "courier_guy",
  "trackingNumber": "CG-1234567890",
  "event": "in_transit",
  "timestamp": "2026-05-15T14:00:00Z",
  "location": {
    "lat": -26.2041,
    "lng": 28.0473,
    "name": "Midrand Hub"
  },
  "status": "in_transit",
  "description": "Parcel in transit to delivery facility",
  "estimatedDelivery": "2026-05-15T18:00:00Z",
  "signature": "sha256-hmac-base64-encoded"
}
```

### Verification
Webhook signatures are verified using HMAC-SHA256 with the courier's shared secret:
```typescript
import * as crypto from 'crypto';

function verifyWebhookSignature(
  payload: string,
  signature: string,
  secret: string
): boolean {
  const computed = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64');
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature));
}
```

### Response
```
HTTP 200: { "success": true }
```

---

## Error Handling & Retry Logic

### Retry Policy
| Error Type | Retry Count | Backoff | Notes |
|-----------|-------------|---------|-------|
| Network timeout | 3 | Exponential (1s, 4s, 16s) | Timeout: 10s |
| 429 Rate limit | 3 | Exponential + Retry-After | Respect Retry-After header |
| 5xx Server error | 3 | Exponential (2s, 8s, 32s) | |
| 4xx Client error | 0 | None | Likely invalid request |
| Auth failure | 1 | Immediate | Refresh token, retry once |

### Circuit Breaker
If a courier API fails 5 consecutive times, the circuit breaker opens for 5 minutes:
- All traffic routed to fallback courier
- Health check probes every 60 seconds
- Circuit resets to half-open after 5 minutes
- Single success closes the circuit

### Dead Letter Queue
Failed requests after all retries are written to:
```
Collection: failedWebhooks
{
  courier: string,
  endpoint: string,
  requestBody: object,
  error: string,
  retryCount: number,
  failedAt: Timestamp,
  status: 'pending_retry' | 'permanent_failure'
}
```
An n8n workflow processes the dead letter queue every 30 minutes.

---

## Fallback Routing Logic

```
Order requires courier
  → Check Courier Guy availability
    → Available: route to Courier Guy
    → Unavailable / Circuit open:
      → Check Fastway availability
        → Available: route to Fastway
        → Unavailable:
          → Check Aramex availability
            → Available: route to Aramex
            → Unavailable:
              → Check PAXI (if within size/weight limits)
                → Available: route to PAXI
                → Unavailable:
                  → Mark as "courier_pending"
                  → Create alert for manual intervention
                  → Notify ops team via Slack
```

---

## Testing with Sandbox Environments

| Courier | Sandbox URL | Test Credentials |
|---------|------------|------------------|
| The Courier Guy | https://api-sandbox.thecourierguy.co.za/v3 | Contact support for sandbox keys |
| Fastway | https://api-sandbox.fastway.co.za/v2 | Use test client_id/secret from portal |
| PAXI | https://api-sandbox.paxi.co.za/v1 | Register at developer.paxi.co.za |
| Aramex | https://api-sandbox.aramex.co.za/shipping/v2 | Use test keys from developer portal |

### Test Tracking Numbers
| Courier | Test Number | Behaviour |
|---------|-------------|-----------|
| The Courier Guy | CG-TEST-001 | Simulates successful delivery |
| The Courier Guy | CG-TEST-002 | Simulates delay |
| Fastway | FW-TEST-001 | Simulates overnight delivery |
| PAXI | PAXI-TEST-001 | Simulates standard delivery |
| Aramex | AR-TEST-001 | Simulates express delivery |
