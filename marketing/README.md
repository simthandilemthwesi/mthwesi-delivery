# Marketing Integration — MthwesiDelivery

## Available Analytics Events

All events are fired via the `AnalyticsService`. Import and call from any Angular component:

```typescript
import { inject } from '@angular/core';
import { AnalyticsService } from '@shared/services/analytics.service';

const analytics = inject(AnalyticsService);

// Page view (fires automatically on route change)
analytics.trackPageView('Home', '/');

// Custom event
analytics.trackEvent('add_to_cart', { item_id: '123', value: 99.99 });

// Facebook Pixel event
analytics.trackPixelEvent('ViewContent', { content_name: 'Burger Meal' });

// Conversion tracking (GA4 + Meta + server-side)
analytics.trackConversion('purchase', 149.99, 'ORD-001');

// Server-side only
analytics.sendToMarketingEndpoint({ event: 'lead', source: 'whatsapp' });
```

### Event Reference

| Method | GA4 | Meta Pixel | Server-Side |
|--------|-----|------------|-------------|
| `trackPageView` | `page_view` | — | — |
| `trackEvent` | custom event | — | — |
| `trackPixelEvent` | — | custom event | — |
| `trackConversion` | `conversion` | `Purchase`/`Lead` | forwarded |
| `sendToMarketingEndpoint` | — | — | custom payload |

## Zapier / n8n Connection

### Events Webhook Endpoint

```
POST https://mthwesidelivery.web.app/api/events
Content-Type: application/json
```

**Payload format**:
```json
{
  "event": "purchase",
  "value": 149.99,
  "currency": "ZAR",
  "order_id": "ORD-001",
  "conversion_type": "purchase",
  "timestamp": "2026-05-15T10:30:00.000Z",
  "url": "https://mthwesidelivery.web.app/checkout/success",
  "user_agent": "Mozilla/5.0 ..."
}
```

### Zapier Setup
1. Create a new Zap with **Webhooks by Zapier** trigger
2. Select **Catch Hook**
3. Copy the generated webhook URL
4. Update `marketingEndpoint` in `analytics.service.ts` → `ZAPIER_WEBHOOK_URL`
5. Add action steps: Google Sheets row, Slack notification, Mailchimp subscriber, etc.

### n8n Setup
1. Create a **Webhook** node: `POST /events`
2. Connect nodes: **HTTP Request** → **Firestore** (log) → **Slack** (notify) → **Brevo** (email)
3. Deploy as workflow
4. Point `marketingEndpoint` to your n8n webhook URL

## Facebook Pixel Setup

1. Go to **Meta Events Manager** → Connect data sources → Web
2. Copy the Pixel ID (format: `123456789012345`)
3. Replace `XXXXXXXXXXXXXXX` in `frontend/src/index.html`:
   ```html
   fbq('init', 'YOUR_PIXEL_ID');
   ```
4. Verify with **Meta Pixel Helper** Chrome extension

### Events Tracked
- `PageView` — automatic on every page
- `ViewContent` — product/service detail pages
- `AddToCart` — cart additions
- `InitiateCheckout` — checkout begun
- `Purchase` — order confirmed (value + currency)

## GA4 Configuration Guide

1. Create a GA4 property in **Google Analytics** → Admin
2. Copy the **Measurement ID** (format: `G-XXXXXXXXXX`)
3. Replace `G-XXXXXXXXXX` in `frontend/src/index.html`:
   ```html
   gtag('config', 'G-XXXXXXXXXX');
   ```

### Recommended GA4 Events
- `page_view` — automatic with gtag config
- `view_item` — product/service detail
- `add_to_cart` — cart addition
- `begin_checkout` — checkout initiation
- `purchase` — completed order
- `sign_up` — user registration
- `login` — user login

### Custom Dimensions
Register in GA4 Admin → Custom Definitions:
- `user_type` (customer / driver / merchant)
- `delivery_vertical` (food / grocery / retail / parcel)
- `order_value_tier` (low / medium / high)

## Server-Side Event Forwarding

The `sendToMarketingEndpoint()` method POSTs events to the configured endpoint.
This enables:

- **Ad-blocker recovery**: Server-side track bypasses client-side blockers
- **Offline conversion import**: Import into Google Ads / Meta via API
- **Custom webhooks**: Forward to CRM, email marketing, or analytics warehouse

### Endpoint Configuration

In `analytics.service.ts`, update `marketingEndpoint`:

```typescript
private marketingEndpoint = environment.marketingEndpoint;
```

Then set per-environment in `environments/environment*.ts`:

```typescript
export const environment = {
  production: true,
  firebase: { ... },
  marketingEndpoint: 'https://mthwesidelivery.web.app/api/events',
};
```

### Viewing Server Events
- Firestore collection: `marketing_events` (auto-created by Cloud Function)
- n8n workflow: `marketing-event-logger` (see `n8n-workflows/`)
- BigQuery: Real-time export for advanced analytics
