# PPC Tag & Conversion Tracking Plan

## Recommended PPC Platforms

| Platform | Best For | Budget Share |
|----------|----------|--------------|
| Google Ads | Search, Shopping, Display, Discovery | 50% |
| Meta Ads (Facebook/Instagram) | Awareness, Consideration, Retargeting | 30% |
| TikTok Ads | Brand awareness, Viral campaigns, Gen Z | 20% |

## Conversion Tracking Setup

### Google Ads
- **Google Tag**: Already deployed in `index.html` via `gtag.js`
- **Conversion Actions**:
  - `signup` — User completes registration
  - `add_to_cart` — Item added to cart
  - `begin_checkout` — Checkout started
  - `purchase` — Order placed (send value + currency)
- **Enhanced Conversions**: Enable email and phone hashing for better attribution
- **Offline Conversion Import**: Use Google Ads API to import confirmed delivery events

### Meta Ads (Facebook/Instagram)
- **Pixel ID**: Already initialised in `index.html` (update `XXXXXXXXXXXXXXX`)
- **Standard Events to Track**:
  - `PageView` — Already implemented
  - `ViewContent` — Product/service page views
  - `AddToCart` — Cart additions
  - `InitiateCheckout` — Checkout start
  - `Purchase` — Completed orders (send `value` and `currency`)
- **Custom Conversions**: Set up in Meta Events Manager for `lead`, `signup`, `contact`

### TikTok Ads
- **Pixel Setup**: Add TikTok Pixel script to `index.html`
- **Events**: `ViewContent`, `AddToCart`, `InitiateCheckout`, `PlaceAnOrder`
- **Shop Ads**: Use TikTok Shop catalog feed for product listings

## UTM Parameter Strategy

All marketing campaigns must use consistent UTM tagging:

| Parameter | Convention | Example |
|-----------|------------|---------|
| `utm_source` | Platform name | `google`, `facebook`, `tiktok`, `instagram` |
| `utm_medium` | Channel type | `cpc`, `social`, `email`, `display` |
| `utm_campaign` | Campaign code | `mthwesi_launch_q2`, `winter_food_promo` |
| `utm_term` | Keyword / targeting | `food_delivery_george`, `grocery_delivery` |
| `utm_content` | Creative variant | `hero_banner_v1`, `carousel_food_v2` |

**Recommended URL Builder**:
```
https://mthwesidelivery.web.app/?utm_source={source}&utm_medium={medium}&utm_campaign={campaign}&utm_term={term}&utm_content={content}
```

## Ad Formats by Vertical

### Food Delivery
- Google: Local Search Ads, Discovery Carousel, YouTube Bumper
- Meta: Single image (menu item), Carousel (restaurants), Collection (meal deals)
- TikTok: In-feed video (meal prep/delivery), Spark Ads (UGC unboxing)

### Grocery Delivery
- Google: Shopping Ads, Local Inventory Ads, Search (price-led)
- Meta: Carousel (categories), Video (restock reminder), Offer ads
- TikTok: In-feed (haul videos), Live shopping

### Retail Delivery
- Google: Shopping Ads, Performance Max, Display retargeting
- Meta: Dynamic Product Ads, Catalog sales, Collection
- TikTok: Product Tiles, Shop Ads, Video shopping

### Parcel Delivery
- Google: Search (keyword-led: "send parcel near me"), Display
- Meta: Lead Gen (quote form), Message (WhatsApp integration)
- TikTok: In-feed (speed/price comparison)

## Budget Recommendations (ZAR)

| Monthly Spend | Expected Reach | Best For |
|---------------|----------------|----------|
| R5,000 – R15,000 | Local (George / Garden Route) | Test & learn phase |
| R15,000 – R50,000 | Regional (Western Cape) | Steady growth |
| R50,000+ | National | Full-scale rollout |

**Daily Budget Floor**: R200 per campaign to maintain delivery.

## Remarketing Pixel Setup

1. **Google Ads**: Enable "Your data" segments in Google Ads → Audience Manager → Segments
2. **Meta Pixel**: Auto-advanced matching enabled; create custom audiences (30-day, 90-day, 180-day)
3. **Cross-platform**: UTM + order ID matching via `sendToMarketingEndpoint` for unified profiles

## Conversion Funnel Tracking

```
Visit → Browse → Add to Cart → Checkout Initiated → Purchase
  |         |           |               |               |
  v         v           v               v               v
PageView  ViewContent  AddToCart   InitiateCheckout   Purchase
```

- Each step fires a GA4 event + Meta Pixel event + server-side forward
- Funnel drop-off analysis in Google Analytics Explore reports
- Abandoned cart retargeting: Meta DPA + Google Display (30 min delay)

## Server-Side Event Forwarding

Endpoint: `POST https://mthwesidelivery.web.app/api/events`

All client-side events are duplicated server-side for:
- Recovery from ad-blockers
- Offline conversion attribution
- Custom webhook forwarding (Zapier / n8n)

See `marketing/README.md` for Zapier/n8n connection details.
