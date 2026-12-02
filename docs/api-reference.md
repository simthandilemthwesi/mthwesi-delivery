# MthwesiDelivery API Reference

Base URL: `https://api.mthwesidelivery.co.za`

All endpoints require authentication unless marked as public.

---

## Authentication

### Login
```
POST /auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "securePassword123"
}

Response 200:
{
  "uid": "abc123",
  "token": "firebase-id-token",
  "refreshToken": "...",
  "role": "customer"
}
```

### Register
```
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "securePassword123",
  "displayName": "John Doe",
  "phone": "+27721234567"
}

Response 201:
{
  "uid": "abc123",
  "message": "Account created successfully"
}
```

### Phone OTP
```
POST /auth/phone-otp
Content-Type: application/json

{
  "phone": "+27721234567"
}

Response 200:
{
  "verificationId": "ver-id-123",
  "message": "OTP sent"
}
```

### Password Reset
```
POST /auth/reset-password
Content-Type: application/json

{
  "email": "user@example.com"
}

Response 200:
{
  "message": "Password reset email sent"
}
```

---

## Orders

### Create Order
```
POST /orders/create
Auth: required
Rate Limit: 10/min

{
  "items": [
    {
      "productId": "prod_001",
      "merchantId": "merch_001",
      "name": "Margherita Pizza",
      "quantity": 2,
      "unitPrice": 85.00,
      "options": { "size": "large" }
    }
  ],
  "deliveryAddress": {
    "street": "15 Main Road",
    "suburb": "Sandton",
    "city": "Johannesburg",
    "province": "Gauteng",
    "postalCode": "2196",
    "coordinates": { "lat": -26.1076, "lng": 28.0567 },
    "instructions": "Gate code: 1234"
  },
  "paymentMethod": "payfast",
  "couponCode": "SAVE10",
  "notes": "Leave at door"
}

Response 200:
{
  "success": true,
  "orderId": "ORD-20260515-A1B2C3",
  "total": 214.50,
  "discount": 20.00,
  "deliveryFee": 47.00,
  "paymentRedirectUrl": "https://api.mthwesidelivery.co.za/payment/payfast/initiate?orderId=ORD-20260515-A1B2C3&amount=214.50",
  "message": "Order created successfully"
}
```

### Update Order Status
```
POST /orders/update-status
Auth: required (merchant, admin)
Rate Limit: 30/min

{
  "orderId": "ORD-20260515-A1B2C3",
  "status": "preparing"
}

Response 200:
{
  "success": true,
  "orderId": "ORD-20260515-A1B2C3",
  "status": "preparing"
}
```

### Get Order
```
GET /orders/:orderId
Auth: required

Response 200:
{
  "orderId": "ORD-20260515-A1B2C3",
  "uid": "user_abc",
  "merchantId": "merch_001",
  "items": [...],
  "subtotal": 170.00,
  "deliveryFee": 47.00,
  "serviceFee": 8.50,
  "discount": 20.00,
  "total": 205.50,
  "status": "pending_payment",
  "paymentStatus": "pending",
  "deliveryStatus": "pending",
  "timeline": [...],
  "createdAt": "2026-05-15T10:30:00Z"
}
```

### List Orders
```
GET /orders?status=pending&limit=20&offset=0
Auth: required
Rate Limit: 30/min

Response 200:
{
  "orders": [...],
  "total": 45,
  "limit": 20,
  "offset": 0
}
```

---

## Payment Webhooks

### PayFast Webhook
```
POST /payment/payfast/webhook
Public (IP-whitelisted)
Content-Type: application/x-www-form-urlencoded

{
  "m_payment_id": "ORD-20260515-A1B2C3",
  "pf_payment_id": "12345678",
  "payment_status": "COMPLETE",
  "amount_gross": 214.50,
  "signature": "abc123def456"
}

Response 200:
{
  "success": true
}
```

### Ozow Webhook
```
POST /payment/ozow/webhook
Public (IP-whitelisted)
Content-Type: application/json

{
  "TransactionId": "txn_001",
  "SiteReference": "ORD-20260515-A1B2C3",
  "Status": "Completed",
  "Hash": "sha256-hash-value",
  "CurrencyCode": "ZAR",
  "Amount": 214.50
}

Response 200:
{
  "success": true
}
```

### Peach Payments Webhook
```
POST /payment/peach/webhook
Public (IP-whitelisted)
Content-Type: application/json

{
  "id": "8ac7a4c...",
  "paymentType": "DB",
  "merchantTransactionId": "ORD-20260515-A1B2C3",
  "result": {
    "code": "000.000.000",
    "description": "Transaction succeeded"
  },
  "amount": "214.50",
  "currency": "ZAR"
}

Response 200:
{
  "success": true
}
```

---

## Deliveries

### Assign Driver
```
POST /deliveries/assign
Auth: required (admin, merchant)
Rate Limit: 20/min

{
  "orderId": "ORD-20260515-A1B2C3",
  "method": "auto",
  "maxRadiusKm": 5,
  "vehicleType": "motorcycle",
  "priority": "fairness"
}

Response 200:
{
  "success": true,
  "orderId": "ORD-20260515-A1B2C3",
  "driverId": "driver_001",
  "method": "auto_assign",
  "message": "Driver driver_001 assigned to order ORD-20260515-A1B2C3"
}
```

### Update Delivery Status
```
POST /deliveries/update-status
Auth: required (driver, admin)

{
  "deliveryId": "del_001",
  "status": "picked",
  "pod": {
    "photoURL": "https://storage.example.com/pod/photo.jpg",
    "signatureURL": "https://storage.example.com/pod/signature.png",
    "notes": "Handed to receptionist"
  }
}

Response 200:
{
  "success": true,
  "deliveryId": "del_001",
  "status": "picked"
}
```

### Get Deliveries
```
GET /deliveries?driverId=driver_001&status=assigned
Auth: required

Response 200:
{
  "deliveries": [...],
  "total": 3
}
```

---

## Coupons

### Validate Coupon
```
POST /coupons/validate
Auth: required
Rate Limit: 30/min

{
  "code": "SAVE10",
  "subtotal": 170.00,
  "merchantId": "merch_001",
  "vertical": "food"
}

Response 200:
{
  "valid": true,
  "discount": 17.00,
  "discountType": "percentage",
  "discountValue": 10,
  "totalAfterDiscount": 153.00,
  "couponId": "coup_001"
}
```

### Generate Coupons
```
POST /coupons/generate
Auth: required (admin)
Rate Limit: 5/min

{
  "campaignName": "Winter Sale 2026",
  "discountType": "percentage",
  "discountValue": 15,
  "maxDiscount": 100,
  "count": 500,
  "codePattern": "WINTER-XXXX",
  "expiresAt": "2026-08-31T23:59:59Z",
  "usageLimit": 1,
  "applicableVerticals": ["food", "groceries"]
}

Response 200:
{
  "success": true,
  "campaignId": "camp_001",
  "campaignName": "Winter Sale 2026",
  "count": 500,
  "sampleCodes": ["WINTER-A1B2", "WINTER-C3D4", ...]
}
```

### List Campaigns
```
GET /coupons/campaigns?status=active
Auth: required (admin)

Response 200:
{
  "campaigns": [...]
}
```

---

## Vouchers

### Purchase Voucher
```
POST /vouchers/purchase
Auth: required (customer)
Rate Limit: 5/min

{
  "amount": 100.00,
  "recipientEmail": "friend@example.com",
  "message": "Happy Birthday!"
}

Response 200:
{
  "success": true,
  "voucherId": "vch_001",
  "code": "VCH-A1B2C3D4",
  "pdfUrl": "https://storage.example.com/vouchers/vch_001.pdf",
  "amount": 100.00
}
```

### Redeem Voucher
```
POST /vouchers/redeem
Auth: required (customer)
Rate Limit: 10/min

{
  "code": "VCH-A1B2C3D4",
  "orderId": "ORD-20260515-A1B2C3"
}

Response 200:
{
  "success": true,
  "amount": 100.00,
  "orderId": "ORD-20260515-A1B2C3"
}
```

### Validate Voucher
```
GET /vouchers/validate/:code
Auth: required

Response 200:
{
  "valid": true,
  "amount": 100.00,
  "expiresAt": "2026-12-31T23:59:59Z"
}
```

---

## Invoices

### Get Invoice
```
GET /invoices/:orderId
Auth: required

Response 200:
{
  "invoiceNumber": "INV-20260515-12345",
  "orderId": "ORD-20260515-A1B2C3",
  "pdfUrl": "https://storage.example.com/invoices/INV-20260515-12345.pdf",
  "total": 205.50,
  "status": "generated"
}
```

### Download Invoice PDF
```
GET /invoices/:orderId/download
Auth: required

Response: application/pdf (binary)
```

---

## Tracking

### Assign Tracking Number
```
POST /tracking/assign
Auth: required (admin)
Rate Limit: 30/min

{
  "orderId": "ORD-20260515-A1B2C3",
  "courier": "courier_guy"
}

Response 200:
{
  "success": true,
  "trackingNumber": "CG-1234567890",
  "courier": "courier_guy",
  "trackingUrl": "https://track.courier.co.za/CG-1234567890"
}
```

### Update Tracking Event
```
POST /tracking/update-event
Auth: required (admin, webhook)
Rate Limit: 60/min

{
  "trackingId": "trk_001",
  "event": {
    "timestamp": "2026-05-15T14:00:00Z",
    "location": "Midrand Hub",
    "status": "in_transit",
    "description": "Parcel in transit to delivery facility"
  }
}

Response 200:
{
  "success": true,
  "currentStatus": "in_transit"
}
```

---

## Smart Reply

### Handle Message
```
POST /smart-reply/handle
Auth: required (customer, support)
Rate Limit: 20/min

{
  "ticketId": "ticket_001",
  "message": "Where is my order?",
  "customerId": "user_abc",
  "orderId": "ORD-20260515-A1B2C3"
}

Response 200:
{
  "success": true,
  "ticketId": "ticket_001",
  "suggestion": "Your order is on its way and estimated to arrive in 25 minutes.",
  "confidence": 0.92,
  "intent": "order.status",
  "autoSent": true,
  "status": "auto_responded"
}
```

### Escalate Ticket
```
POST /smart-reply/escalate
Auth: required (agent, admin)
Rate Limit: 10/min

{
  "ticketId": "ticket_001",
  "reason": "Customer requesting refund beyond AI scope",
  "priority": "urgent",
  "assignTo": "senior_agent_001"
}

Response 200:
{
  "success": true,
  "ticketId": "ticket_001",
  "status": "escalated",
  "priority": "urgent"
}
```

---

## Admin

### Manage Users
```
GET /admin/users?role=driver&limit=50
Auth: required (admin)

POST /admin/users/update
{
  "uid": "user_abc",
  "role": "driver",
  "isActive": true
}

DELETE /admin/users/:uid
```

### Manage Drivers
```
GET /admin/drivers?status=pending
Auth: required (admin)

{
  "drivers": [
    {
      "uid": "driver_001",
      "documentStatus": "pending",
      "documents": ["license", "vehicleReg", "id"]
    }
  ]
}

POST /admin/drivers/approve
{
  "driverId": "driver_001",
  "documentStatus": "approved"
}
```

### Manage Merchants
```
GET /admin/merchants?status=pending
Auth: required (admin)

POST /admin/merchants/approve
{
  "merchantId": "merch_001",
  "commission": 0.12
}
```

---

## Webhook Endpoints

### Courier Callback
```
POST /webhooks/courier
Public (IP-whitelisted + HMAC signature)

{
  "courier": "courier_guy",
  "trackingNumber": "CG-1234567890",
  "event": "in_transit",
  "timestamp": "2026-05-15T14:00:00Z",
  "location": { "lat": -26.2041, "lng": 28.0473 },
  "signature": "sha256-hmac-value"
}
```

### n8n Trigger
```
POST /webhooks/n8n
Public (x-n8n-secret header)

{
  "event": "order.created",
  "payload": { "orderId": "ORD-...", "total": 205.50 },
  "timestamp": "2026-05-15T10:30:00Z"
}
```
