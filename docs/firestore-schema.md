# Firestore Schema Documentation

## Collections and Documents Structure

### `users/{userId}`
```typescript
{
  uid: string;                    // Firebase Auth UID
  email: string;                  // Email address
  displayName: string;            // Full name
  phone: string;                  // Phone number (+27721234567)
  photoURL: string | null;        // Profile photo URL
  role: 'customer' | 'driver' | 'merchant' | 'admin' | 'support' | 'senior_support';
  walletBalance: number;          // Wallet balance in ZAR cents
  isActive: boolean;              // Account active status
  status: 'active' | 'suspended' | 'disabled';
  fcmTokens: string[];            // Firebase Cloud Messaging tokens
  createdAt: Timestamp;
  updatedAt: Timestamp;
  lastLoginAt: Timestamp | null;
}
```

### `drivers/{driverId}`
```typescript
{
  userId: string;                 // Reference to users/{userId}
  vehicleType: 'bicycle' | 'motorcycle' | 'car' | 'van' | 'truck';
  licenseNumber: string;
  vehicleRegistration: string;
  documents: {
    license: string;              // Storage URL
    vehicleReg: string;           // Storage URL
    id: string;                   // Storage URL
    proofOfAddress: string;       // Storage URL
    criminalCheck: string;        // Storage URL (optional)
    prdp: string;                 // Storage URL (optional)
    insurance: string;            // Storage URL (optional)
  };
  documentStatus: 'pending' | 'approved' | 'rejected';
  documentRejectionReason: string | null;
  rating: number;                 // 1.0 - 5.0
  totalDeliveries: number;
  totalRatings: number;
  earnings: {
    today: number;
    week: number;
    month: number;
    total: number;
    pending: number;              // Unsettled earnings
  };
  status: 'available' | 'busy' | 'offline';
  currentLocation: {
    lat: number;
    lng: number;
    updatedAt: Timestamp;
  } | null;
  isOnline: boolean;
  isAvailable: boolean;
  currentLoad: number;            // Active deliveries count
  maxLoad: number;                // Maximum concurrent deliveries
  earningsBalance: number;        // For fairness scoring
  assignedOrders: string[];       // Current order IDs
  completedToday: number;         // Daily delivery count
  streakCount: number;            // Consecutive days with deliveries
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `merchants/{merchantId}`
```typescript
{
  userId: string;                 // Reference to users/{userId}
  type: 'restaurant' | 'grocery' | 'retail';
  businessName: string;
  description: string;
  logo: string;                   // Storage URL
  banner: string;                 // Storage URL
  rating: number;                 // 1.0 - 5.0
  totalOrders: number;
  categories: string[];           // Menu categories
  deliveryFee: number;            // Base delivery fee in ZAR
  deliveryFeePerKm: number;       // Per-km surcharge
  deliveryTime: string;           // Estimated delivery time (e.g., "25-35 min")
  deliveryZones: Array<{
    name: string;
    minRadiusKm: number;
    maxRadiusKm: number;
    fee: number;
  }>;
  operatingHours: {
    monday: { open: string; close: string; } | null;
    tuesday: { open: string; close: string; } | null;
    wednesday: { open: string; close: string; } | null;
    thursday: { open: string; close: string; } | null;
    friday: { open: string; close: string; } | null;
    saturday: { open: string; close: string; } | null;
    sunday: { open: string; close: string; } | null;
    publicHolidays: { open: string; close: string; } | null;
  };
  status: 'pending' | 'active' | 'suspended';
  commission: number;             // Platform commission rate (0.12 = 12%)
  settlementPlan: 'starter' | 'growth' | 'premium';
  location: {
    address: string;
    lat: number;
    lng: number;
  };
  contactPhone: string;
  contactEmail: string;
  banking: {
    bankName: string;
    branchCode: string;
    accountNumber: string;
    accountType: string;
    accountHolder: string;
  } | null;
  taxId: string | null;
  vatNumber: string | null;
  isActive: boolean;
  autoAccept: boolean;            // Auto-accept incoming orders
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `merchants/{merchantId}/menu/{itemId}`
```typescript
{
  name: string;
  description: string;
  price: number;                  // Selling price in ZAR
  compareAtPrice: number | null;  // Original price for sales display
  images: string[];               // Storage URLs
  category: string;               // Menu category reference
  tags: string[];                 // Dietary tags: vegan, gluten-free, halal, etc.
  options: Array<{
    name: string;                 // Option group name (e.g., "Size")
    required: boolean;
    multiSelect: boolean;
    choices: Array<{
      name: string;               // Choice name (e.g., "Large")
      price: number;              // Additional price in ZAR
    }>;
  }>;
  stockCount: number | null;      // null = unlimited
  prepTime: number | null;        // Minutes to prepare (overrides merchant default)
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `orders/{orderId}`
```typescript
{
  orderId: string;                // ORD-YYYYMMDD-XXXXXX
  uid: string;                    // Customer user ID
  merchantId: string;             // Merchant user ID
  merchantType: 'restaurant' | 'grocery' | 'retail';
  items: Array<{
    itemId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    tax: number;
    total: number;
    options: Record<string, unknown> | null;
    imageURL: string | null;
    notes: string | null;
  }>;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discount: number;
  couponId: string | null;
  couponCode: string | null;
  voucherId: string | null;
  voucherCode: string | null;
  tax: number;
  total: number;
  currency: 'ZAR';
  paymentMethod: 'payfast' | 'ozow' | 'peach' | 'wallet' | 'cod';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded' | 'partially_refunded';
  orderStatus: 'pending_payment' | 'confirmed' | 'preparing' | 'ready' | 'picked_up' | 'in_transit' | 'delivered' | 'cancelled';
  deliveryType: 'food' | 'grocery' | 'parcel';
  deliveryAddress: {
    street: string;
    suburb: string;
    city: string;
    province: string;
    postalCode: string;
    lat: number;
    lng: number;
    instructions: string | null;
  };
  pickupAddress: {
    street: string;
    suburb: string;
    city: string;
    province: string;
    postalCode: string;
    lat: number;
    lng: number;
  } | null;
  driverId: string | null;
  dispatchMethod: 'auto_assign' | 'manual' | 'partner_courier';
  dispatchDistanceKm: number | null;
  estimatedArrivalMinutes: number | null;
  dispatchTimestamp: Timestamp | null;
  trackingId: string | null;
  invoiceId: string | null;
  notes: string;
  scheduledTime: string | null;   // ISO datetime
  timeline: Array<{
    status: string;
    timestamp: Timestamp;
    note: string | null;
    updatedBy: string;            // User ID
  }>;
  statusHistory: Array<{
    status: string;
    timestamp: Timestamp;
    updatedBy: string;
  }>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deliveredAt: Timestamp | null;
  cancelledAt: Timestamp | null;
  cancellationReason: string | null;
}
```

### `deliveries/{deliveryId}`
```typescript
{
  orderId: string;
  driverId: string;
  pickup: {
    address: string;
    lat: number;
    lng: number;
    contact: string;              // Merchant contact name
    contactPhone: string;
    instructions: string | null;
  };
  dropoff: {
    address: string;
    lat: number;
    lng: number;
    contact: string;              // Customer name
    contactPhone: string;
    instructions: string | null;
  };
  route: {
    polyline: string;             // Encoded polyline
    distance: number;             // Total distance in km
    duration: number;             // Estimated duration in minutes
  } | null;
  eta: number;                    // Minutes to dropoff
  status: 'assigned' | 'arrived_at_pickup' | 'picked' | 'in_transit' | 'arrived_at_dropoff' | 'delivered' | 'failed';
  pod: {
    photoURL: string | null;
    signatureURL: string | null;
    notes: string | null;
  };
  startedAt: Timestamp | null;
  completedAt: Timestamp | null;
  failedAt: Timestamp | null;
  failureReason: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `driverAssignments/{assignmentId}`
```typescript
{
  orderId: string;
  driverId: string;
  method: 'auto' | 'manual';
  status: 'pending' | 'accepted' | 'declined' | 'timeout';
  assignedAt: Timestamp;
  respondedAt: Timestamp | null;
  acceptanceTimeout: number;       // Seconds
  expiresAt: Timestamp;
}
```

### `coupons/{couponId}`
```typescript
{
  code: string;                    // Unique coupon code (MTH-A1B2C3D4-X)
  campaignId: string;              // Reference to couponCampaigns
  discountType: 'percentage' | 'fixed';
  discountValue: number;           // Percentage (10 = 10%) or amount in ZAR
  maxDiscount: number | null;      // Cap for percentage discounts
  minOrderValue: number;           // Minimum order subtotal
  applicableMerchants: string[];   // Empty = all merchants
  applicableVerticals: string[];   // Empty = all verticals
  validFrom: Timestamp;
  expiresAt: Timestamp;
  usageLimit: number;              // Max redemptions (0 = unlimited)
  usedCount: number;
  isActive: boolean;
  description: string;
  createdBy: string;
  createdAt: Timestamp;
  lastUsedAt: Timestamp | null;
}
```

### `couponCampaigns/{campaignId}`
```typescript
{
  campaignName: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number;
  count: number;                    // Total coupons to generate
  codePattern: string;              // e.g., "WINTER-XXXX"
  prefix: string | null;
  expiresAt: Timestamp;
  usageLimit: number;
  applicableMerchants: string[];
  applicableVerticals: string[];
  description: string;
  isActive: boolean;
  createdBy: string;
  createdAt: Timestamp;
  generatedCount: number;
  completedAt: Timestamp | null;
}
```

### `vouchers/{voucherId}`
```typescript
{
  code: string;                    // Unique voucher code
  purchaserId: string;
  recipientEmail: string | null;
  amount: number;                  // Voucher value in ZAR
  message: string | null;
  pdfRef: string | null;           // Storage URL
  redeemed: boolean;
  redeemedAt: Timestamp | null;
  redeemedBy: string | null;       // User ID
  redeemedOrderId: string | null;
  expiry: Timestamp;
  status: 'active' | 'redeemed' | 'expired' | 'voided';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `invoices/{orderId}`
```typescript
{
  invoiceNumber: string;           // INV-YYYYMMDD-XXXXX
  orderId: string;
  uid: string;
  merchantId: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    total: number;
    tax: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discount: number;
  taxTotal: number;
  total: number;
  currency: 'ZAR';
  pdfUrl: string;                  // Signed Storage URL
  storagePath: string;
  data: Record<string, unknown>;   // Full invoice data snapshot
  status: 'pending' | 'paid' | 'refunded' | 'cancelled';
  dueDate: Timestamp;
  paidAt: Timestamp | null;
  emailed: boolean;
  generatedAt: Timestamp;
}
```

### `trackingEvents/{trackingId}`
```typescript
{
  orderId: string;
  courier: 'courier_guy' | 'fastway' | 'paxi' | 'aramex';
  trackingNumber: string;
  events: Array<{
    timestamp: Timestamp;
    location: string;
    lat: number;
    lng: number;
    status: string;
    description: string;
  }>;
  currentStatus: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `supportTickets/{ticketId}`
```typescript
{
  customerId: string;
  orderId: string | null;
  subject: string;
  messages: Array<{
    sender: string;                // User ID or 'agent'
    text: string;
    timestamp: Timestamp;
    attachments: string[];
  }>;
  smartReply: {
    suggested: string;
    confidence: number;
    autoReplied: boolean;
  } | null;
  aiSuggestion: {
    replyText: string;
    confidence: number;
    intent: string;
    parameters: Record<string, unknown>;
  } | null;
  assignedAgentId: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'inProgress' | 'draft_ai' | 'auto_responded' | 'escalated' | 'resolved' | 'closed';
  escalatedAt: Timestamp | null;
  escalationReason: string | null;
  escalationHistory: Array<{
    escalatedBy: string;
    timestamp: Timestamp;
    reason: string;
    priority: string;
  }>;
  resolvedAt: Timestamp | null;
  resolution: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `notifications/{notificationId}`
```typescript
{
  userId: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  type: 'order_update' | 'delivery' | 'promotion' | 'system' | 'payment' | 'support';
  read: boolean;
  readAt: Timestamp | null;
  createdAt: Timestamp;
}
```

### `disputes/{disputeId}`
```typescript
{
  orderId: string;
  raisedBy: string;                // User ID
  reason: 'missing_items' | 'wrong_items' | 'damaged' | 'late_delivery' | 'incorrect_charge' | 'other';
  description: string;
  messages: Array<{
    from: string;                  // User ID or 'admin'
    text: string;
    timestamp: Timestamp;
  }>;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  resolution: string | null;
  resolvedBy: string | null;
  refundAmount: number | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `config/{configKey}`
```typescript
// payments
{
  payfast: {
    merchantId: string;
    merchantKey: string;
    passphrase: string;            // Secret (referenced, not stored in plaintext)
  };
  ozow: {
    siteCode: string;
    apiKey: string;                // Secret reference
  };
  peach: {
    entityId: string;
    bearerToken: string;           // Secret reference
  };
  baseUrl: string;
}

// dialogflow
{
  projectId: string;
  sessionId: string;
  serviceAccountPath: string;      // Secret reference
}

// cloudflare
{
  workerUrl: string;
  secret: string;                  // Secret reference
}

// n8n
{
  webhookUrl: string;
  secret: string;
}

// slack
{
  webhookUrl: string;
  channel: string;
}

// intercom
{
  apiToken: string;                // Secret reference
}
```

## Indexes

### Composite Indexes
```
Collection: orders
  Fields: uid ▲, createdAt ▼

Collection: orders
  Fields: merchantId ▲, createdAt ▼

Collection: orders
  Fields: driverId ▲, status ▲, createdAt ▼

Collection: orders
  Fields: orderStatus ▲, createdAt ▼

Collection: coupons
  Fields: code ▲, isActive ▲

Collection: vouchers
  Fields: code ▲, redeemed ▲

Collection: users
  Fields: role ▲, isActive ▲, isAvailable ▲

Collection: users
  Fields: role ▲, isActive ▲

Collection: driverAssignments
  Fields: driverId ▲, status ▲, createdAt ▼

Collection: supportTickets
  Fields: status ▲, priority ▲, createdAt ▼

Collection: notifications
  Fields: userId ▲, read ▲, createdAt ▼
```
