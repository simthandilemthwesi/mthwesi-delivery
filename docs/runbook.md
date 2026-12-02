# MthwesiDelivery Operations Runbook

## System Architecture Overview

```
┌─────────────┐     ┌──────────────┐     ┌────────────────┐
│  Angular UI │────▶│  Firebase    │────▶│  Cloudflare    │
│  + PWA      │     │  Hosting     │     │  Workers (KV)  │
└─────────────┘     └──────────────┘     └────────────────┘
                          │
                          ▼
                   ┌──────────────┐
                   │  Cloud       │
                   │  Functions   │
                   └──────────────┘
                          │
                    ┌─────┴──────┐
                    │            │
                    ▼            ▼
             ┌──────────┐ ┌──────────┐
             │ Firestore │ │ Storage  │
             └──────────┘ └──────────┘
```

**Deployment Links**:
- Admin Console: https://console.firebase.google.com/project/mthwesi-delivery
- Cloudflare Dashboard: https://dash.cloudflare.com
- n8n Admin: http://localhost:5678 (or n8n.mthwesidelivery.co.za)
- Sentry: https://sentry.io/organizations/mthwesi-delivery
- GitHub: https://github.com/mthwesi/mthwesi-delivery

---

## Monitoring Dashboards

### Sentry (Error Tracking)
- **URL**: `https://sentry.io/organizations/mthwesi-delivery`
- **Monitors**: Cloud Function errors, frontend JS errors, API failures
- **Alerts**: Errors > 1% of requests in 5 minutes → Slack notification
- **Key metrics**: Error rate, affected users, function performance

### Firebase Performance
- **URL**: `https://console.firebase.google.com/project/mthwesi-delivery/performance`
- **Monitors**: Cloud Function latencies, Firestore read/write times
- **Key metrics**: p50/p95/p99 latencies, cold starts, function invocations

### Cloudflare Analytics
- **URL**: `https://dash.cloudflare.com/.../workers`
- **Monitors**: Worker requests, KV operations, cache hit rates, rate limit blocks
- **Key metrics**: Request count, CPU time, subrequest count, bandwidth

### Firestore Monitoring
- **URL**: `https://console.firebase.google.com/project/mthwesi-delivery/firestore`
- **Monitors**: Read/write/delete operations, active connections, quota usage
- **Alerts**: Quota usage > 80% → email to ops team

---

## Incident Response Procedures

### P0: Platform Down
**Definition**: All users cannot place orders or use the platform.

**Checklist**:
1. Check Firebase Status: https://status.firebase.google.com
2. Verify Firebase Hosting: Are static assets loading?
3. Check Cloud Functions: Are functions deploying/responding?
4. Verify Firestore: Are queries succeeding?
5. Check Cloudflare Workers: Are edge functions responding?
6. Check DNS: Is api.mthwesidelivery.co.za resolving?
7. Check n8n: Is the automation server running?

**Recovery Steps**:
```
# 1. Check Firebase Hosting
firebase hosting:channel:deploy live

# 2. Check Functions
firebase functions:log --only="createOrder,validateCoupon"

# 3. Rollback functions if needed
firebase deploy --only functions --force

# 4. Restart n8n
docker-compose restart n8n

# 5. Warm Cloudflare cache
curl -X POST https://coupon-worker.mthwesidelivery.workers.dev/coupon/cache-warm
```

**Escalation**: If not resolved in 15 minutes, page the on-call engineer via PagerDuty.

### P1: Payment Failures
**Definition**: Users cannot complete payments, or payment callbacks are failing.

**Checklist**:
1. Check payment provider status pages:
   - PayFast: https://status.payfast.co.za
   - Ozow: https://status.ozow.com
   - Peach Payments: https://status.peachpayments.com
2. Verify webhook endpoint logs in Firebase Functions
3. Check payment configuration: `config/payments` in Firestore
4. Verify merchant accounts are active with providers

**Recovery Steps**:
```
# Check recent payment function errors
firebase functions:log --only="payfastWebhook,ozowWebhook,peachWebhook"

# Manually retry failed webhooks
npx tsx scripts/retry-payment-webhooks.ts

# Verify payment config
firestore:get --collection=config --document=payments
```

### P2: Delivery Delays
**Definition**: Orders not being assigned to drivers, or drivers not picking up.

**Checklist**:
1. Check dispatch algorithm logs
2. Check driver availability in Firestore (`users` collection with `role=driver, isAvailable=true`)
3. Check FCM delivery rates for driver push notifications
4. Verify partner courier API status (Courier Guy, Fastway, etc.)
5. Check `driverAssignments` collection for pending assignments

**Recovery Steps**:
```
# Manually assign driver for stuck orders
firebase functions:call assignDriver --data '{"orderId":"ORD-...","method":"manual","driverId":"..."}'

# Restart dispatch scheduler
docker-compose restart n8n

# Check partner courier API key expiry
```

### P3: Smart Reply Not Working
**Definition**: Auto-replies not sending, or tickets not being created.

**Checklist**:
1. Check Dialogflow CX console: https://dialogflow.cloud.google.com
   - Agent health
   - Quota usage (free tier: 180 requests/min)
   - Intent training status
2. Check `config/dialogflow` document in Firestore
3. Check Cloud Function logs for `handleMessage`
4. Verify Dialogflow service account key is valid

**Recovery Steps**:
```
# Restart Dialogflow session
gcloud dialogflow agents export --agent="mthwesi-agent" --project="mthwesi-delivery"

# Check function logs
firebase functions:log --only="handleMessage"

# Reset Dialogflow config
firestore:update --collection=config --document=dialogflow --data='{"sessionId":"new-uuid-here"}'
```

---

## Daily Operations Checklist

- [ ] Review Sentry error dashboard (new issues in last 24h)
- [ ] Check Firebase Performance for latency anomalies
- [ ] Verify Cloudflare Worker metrics (requests, cache hit ratio)
- [ ] Check pending driver document approvals (>10 requires attention)
- [ ] Review merchant onboarding applications
- [ ] Verify settlement processing queue
- [ ] Check n8n workflow execution status
- [ ] Review failed payment webhooks and retry if needed
- [ ] Scan Firestore usage for unexpected quota consumption

---

## Weekly Review Items

- [ ] Review customer support ticket trends (volume, sentiment)
- [ ] Analyze driver assignment success rate vs partner courier fallback rate
- [ ] Review coupon usage and campaign performance
- [ ] Check Cloud Functions cold start times; consider keeping functions warm
- [ ] Audit Firestore indexes for slow queries
- [ ] Review and rotate API keys (see Secret Rotation below)
- [ ] Verify backup integrity (see Backup & Restore below)
- [ ] Update dependency versions if security patches are needed
- [ ] Review POPIA compliance logs

---

## Backup and Restore Procedures

### Firestore Automated Backups
- **Frequency**: Daily at 02:00 SAST
- **Retention**: 30 days
- **Location**: Cloud Storage bucket `mthwesi-backups/firestore/`
- **Verification**: Weekly restore test to staging project

### Manual Backup
```
# Export entire Firestore
gcloud firestore export gs://mthwesi-backups/manual/$(date +%Y%m%d_%H%M%S) \
  --project=mthwesi-delivery

# Export specific collection
gcloud firestore export gs://mthwesi-backups/manual/orders_$(date +%Y%m%d) \
  --collection-ids=orders \
  --project=mthwesi-delivery
```

### Restore
```
# Restore to same project (CAUTION: overwrites data)
gcloud firestore import gs://mthwesi-backups/firestore/20260515-020000 \
  --project=mthwesi-delivery

# Restore to staging project for verification
gcloud firestore import gs://mthwesi-backups/firestore/20260515-020000 \
  --project=mthwesi-delivery-staging
```

### Cloudflare KV Backup
```
# List KV namespaces
npx wrangler kv:namespace list

# Backup coupon KV
npx wrangler kv:key list --binding=COUPONS_KV > backup-coupons-$(date +%Y%m%d).json
```

---

## Scaling Guidelines

### Firestore
| Threshold | Action |
|-----------|--------|
| Reads > 50K/day | Review query patterns, add indexes |
| Writes > 20K/day | Consider batch operations |
| Storage > 10GB | Archive old orders to BigQuery |
| Active connections > 500 | Request Firebase support for limit increase |

### Cloud Functions
| Threshold | Action |
|-----------|--------|
| Cold starts > 2s | Set minInstances for critical functions |
| Concurrent invocations > 100 | Check for thundering herd patterns |
| Function timeout > 30s | Optimize logic, split into sub-functions |

### Cloudflare Workers
| Threshold | Action |
|-----------|--------|
| CPU time > 10ms | Optimize code, reduce KV operations |
| KV reads > 100K/day | Review cache strategy |
| Rate limit blocks > 5% | Consider increasing limits or optimizing client code |

---

## Secret Rotation Procedures

### Firebase Secrets
Rotate every 90 days via Firebase Console or CLI:
```
# List secrets
firebase functions:secrets:list

# Rotate a secret
firebase functions:secrets:set PAYFAST_SECRET_KEY
# Enter new value when prompted

# Redeploy functions to use new secret
firebase deploy --only functions
```

### Cloudflare Worker Secrets
```
# Update secret
npx wrangler secret put WORKER_API_SECRET
# Enter new value

# Redeploy worker
npx wrangler deploy --env production
```

### Dialogflow Service Account
1. Generate new key in GCP Console > IAM > Service Accounts
2. Upload to Firebase Secrets as `DIALOGFLOW_SERVICE_ACCOUNT`
3. Update `config/dialogflow.serviceAccountPath` in Firestore
4. Revoke old key after 48h monitoring period

### GitHub Secrets
- Update in GitHub repository Settings > Secrets and variables > Actions
- Rotate immediately if a contributor leaves the team

---

## Emergency Contacts

| Role | Name | Phone | Email |
|------|------|-------|-------|
| On-call Engineer | - | 082 123 4567 | oncall@mthwesidelivery.co.za |
| Infrastructure Lead | - | 082 234 5678 | infra@mthwesidelivery.co.za |
| CTO | - | 082 345 6789 | cto@mthwesidelivery.co.za |
| Security Officer | - | 082 456 7890 | security@mthwesidelivery.co.za |
| PayFast Support | - | 010 500 2200 | support@payfast.co.za |
| Ozow Support | - | 087 550 6500 | support@ozow.com |
| Firebase Support | - | - | https://firebase.google.com/support |
| Cloudflare Support | - | - | https://support.cloudflare.com |
