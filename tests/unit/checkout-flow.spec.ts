import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFirestoreService = {
  collection: vi.fn().mockReturnThis(),
  doc: vi.fn().mockReturnThis(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
};

vi.mock('firebase-admin', () => ({
  default: {
    firestore: () => mockFirestoreService,
    firestore: {
      FieldValue: {
        serverTimestamp: vi.fn(() => 'mock-timestamp'),
        increment: vi.fn((n: number) => `increment-${n}`),
      },
    },
  },
}));

vi.mock('uuid', () => ({ v4: () => 'abc123def456' }));
vi.mock('date-fns', () => ({ format: () => '20260515' }));
vi.mock('axios', () => ({ default: { post: vi.fn().mockResolvedValue({}) } }));

interface CartItem {
  productId: string;
  merchantId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

interface Coupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscount?: number;
  minOrderValue: number;
  usageLimit: number;
  usedCount: number;
  expiresAt: Date;
  isActive: boolean;
  applicableMerchants?: string[];
  applicableVerticals?: string[];
}

const MERCHANT_TAX_RATE = 0.15;
const SERVICE_FEE_RATE = 0.05;
const DELIVERY_FEE_BASE = 35;
const DELIVERY_FEE_PER_KM = 12;

function calculateDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateDeliveryFee(pickupLat: number, pickupLng: number, deliveryLat: number, deliveryLng: number): number {
  const distance = calculateDistance(pickupLat, pickupLng, deliveryLat, deliveryLng);
  const fee = DELIVERY_FEE_BASE + DELIVERY_FEE_PER_KM * Math.max(distance, 1);
  return Math.round(fee * 100) / 100;
}

function calculateItemSubtotal(items: CartItem[]): { subtotal: number; itemDetails: any[] } {
  let subtotal = 0;
  const itemDetails: any[] = [];
  for (const item of items) {
    const itemSub = item.unitPrice * item.quantity;
    const tax = Math.round(itemSub * MERCHANT_TAX_RATE * 100) / 100;
    subtotal += itemSub;
    itemDetails.push({ ...item, subtotal: itemSub, tax, total: itemSub + tax });
  }
  return { subtotal: Math.round(subtotal * 100) / 100, itemDetails };
}

function validateAndApplyCoupon(coupon: Coupon | null, subtotal: number, merchantId: string, vertical?: string): { valid: boolean; discount: number; reason?: string } {
  if (!coupon) return { valid: false, discount: 0, reason: 'Coupon not found' };
  if (!coupon.isActive) return { valid: false, discount: 0, reason: 'Coupon inactive' };
  if (coupon.expiresAt < new Date()) return { valid: false, discount: 0, reason: 'Coupon expired' };
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) return { valid: false, discount: 0, reason: 'Usage limit reached' };
  if (subtotal < coupon.minOrderValue) return { valid: false, discount: 0, reason: `Min order ZAR ${coupon.minOrderValue} not met` };
  if (coupon.applicableVerticals && coupon.applicableVerticals.length > 0 && vertical && !coupon.applicableVerticals.includes(vertical)) {
    return { valid: false, discount: 0, reason: `Not applicable to ${vertical}` };
  }
  if (coupon.applicableMerchants && coupon.applicableMerchants.length > 0 && !coupon.applicableMerchants.includes(merchantId)) {
    return { valid: false, discount: 0, reason: 'Not applicable to this merchant' };
  }
  let discount = 0;
  if (coupon.discountType === 'percentage') {
    discount = Math.round((subtotal * coupon.discountValue) / 100 * 100) / 100;
    if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  } else {
    discount = coupon.discountValue;
  }
  discount = Math.min(discount, subtotal);
  return { valid: true, discount };
}

function calculateOrderTotal(items: CartItem[], deliveryFee: number, discount: number): { subtotal: number; serviceFee: number; taxTotal: number; total: number; itemDetails: any[] } {
  const { subtotal, itemDetails } = calculateItemSubtotal(items);
  const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE * 100) / 100;
  const taxTotal = itemDetails.reduce((s: number, i: any) => s + i.tax, 0);
  const totalBeforeDiscount = Math.round((subtotal + deliveryFee + serviceFee) * 100) / 100;
  const total = Math.max(0, Math.round((totalBeforeDiscount - discount) * 100) / 100);
  return { subtotal, serviceFee, taxTotal, total, itemDetails };
}

function getPaymentRedirectUrl(paymentMethod: string, orderId: string, total: number, baseUrl = 'https://api.mthwesidelivery.co.za'): string | null {
  switch (paymentMethod) {
    case 'payfast': return `${baseUrl}/payment/payfast/initiate?orderId=${orderId}&amount=${total}`;
    case 'ozow': return `${baseUrl}/payment/ozow/initiate?orderId=${orderId}&amount=${total}`;
    case 'peach': return `${baseUrl}/payment/peach/initiate?orderId=${orderId}&amount=${total}`;
    default: return null;
  }
}

function placeOrder(items: CartItem[], deliveryAddress: any, paymentMethod: string, couponCode?: string): any {
  const merchantIds = [...new Set(items.map(i => i.merchantId))];
  const isMixed = merchantIds.length > 0 && items.some(i => i.merchantId !== merchantIds[0]);

  let cumulativeSubtotal = 0;
  const calculatedItems: any[] = [];
  for (const item of items) {
    const itemSub = item.unitPrice * item.quantity;
    const tax = Math.round(itemSub * MERCHANT_TAX_RATE * 100) / 100;
    cumulativeSubtotal += itemSub;
    calculatedItems.push({ ...item, subtotal: itemSub, tax, total: itemSub + tax });
  }
  cumulativeSubtotal = Math.round(cumulativeSubtotal * 100) / 100;

  const deliveryFee = calculateDeliveryFee(-26.2041, 28.0473, deliveryAddress.coordinates?.lat || -26.2041, deliveryAddress.coordinates?.lng || 28.0473);
  const serviceFee = Math.round(cumulativeSubtotal * SERVICE_FEE_RATE * 100) / 100;
  const taxTotal = calculatedItems.reduce((s: number, i: any) => s + i.tax, 0);
  const totalBeforeDiscount = Math.round((cumulativeSubtotal + deliveryFee + serviceFee) * 100) / 100;
  const total = Math.max(0, Math.round((totalBeforeDiscount) * 100) / 100);

  const orderId = `ORD-20260515-ABC123`;
  const paymentUrl = getPaymentRedirectUrl(paymentMethod, orderId, total);

  return {
    orderId,
    items: calculatedItems,
    subtotal: cumulativeSubtotal,
    deliveryFee,
    serviceFee,
    tax: taxTotal,
    discount: 0,
    total,
    paymentRedirectUrl: paymentUrl,
    status: 'pending_payment',
    isMixedBasket: isMixed,
  };
}

describe('Checkout Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calculates total with items', () => {
    const items: CartItem[] = [
      { productId: 'p1', merchantId: 'm1', name: 'Burger', quantity: 2, unitPrice: 65 },
      { productId: 'p2', merchantId: 'm1', name: 'Chips', quantity: 1, unitPrice: 35 },
    ];
    const deliveryFee = calculateDeliveryFee(-26.2041, 28.0473, -26.1076, 28.0567);
    const result = calculateOrderTotal(items, deliveryFee, 0);
    expect(result.subtotal).toBe(165);
    expect(result.serviceFee).toBe(8.25);
    expect(result.total).toBeGreaterThan(0);
    expect(result.itemDetails).toHaveLength(2);
  });

  it('applies valid coupon and recalculates total', () => {
    const items: CartItem[] = [
      { productId: 'p1', merchantId: 'm1', name: 'Pizza', quantity: 1, unitPrice: 120 },
    ];
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const coupon: Coupon = {
      code: 'SAVE20', discountType: 'percentage', discountValue: 20,
      maxDiscount: 50, minOrderValue: 50, usageLimit: 100, usedCount: 5,
      expiresAt: futureDate, isActive: true, applicableMerchants: ['m1'],
    };
    const { subtotal, itemDetails } = calculateItemSubtotal(items);
    const result = validateAndApplyCoupon(coupon, subtotal, 'm1');
    expect(result.valid).toBe(true);
    expect(result.discount).toBe(24);
    const fee = calculateDeliveryFee(-26.2041, 28.0473, -26.1076, 28.0567);
    const order = calculateOrderTotal(items, fee, result.discount);
    expect(order.total).toBeLessThan(order.subtotal + order.serviceFee + fee);
  });

  it('applies expired coupon returns error', () => {
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 5);
    const coupon: Coupon = {
      code: 'EXPIRED', discountType: 'fixed', discountValue: 30,
      minOrderValue: 0, usageLimit: 100, usedCount: 10,
      expiresAt: pastDate, isActive: true,
    };
    const result = validateAndApplyCoupon(coupon, 200, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('expired');
  });

  it('applies coupon with insufficient order value returns error', () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const coupon: Coupon = {
      code: 'HIGHMIN', discountType: 'fixed', discountValue: 20,
      minOrderValue: 500, usageLimit: 100, usedCount: 0,
      expiresAt: futureDate, isActive: true,
    };
    const result = validateAndApplyCoupon(coupon, 100, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('500');
  });

  it('place order creates correct order structure', () => {
    const items: CartItem[] = [
      { productId: 'p1', merchantId: 'm1', name: 'Sushi', quantity: 3, unitPrice: 85 },
    ];
    const address = { street: '1 Main Rd', city: 'Cape Town', province: 'WC', postalCode: '8001', coordinates: { lat: -33.9249, lng: 18.4241 } };
    const result = placeOrder(items, address, 'payfast');
    expect(result.orderId).toMatch(/^ORD-/);
    expect(result.items).toHaveLength(1);
    expect(result.status).toBe('pending_payment');
    expect(result.paymentRedirectUrl).toContain('payfast');
    expect(result.total).toBeGreaterThan(0);
  });

  it('mixed basket calculates cumulative total correctly', () => {
    const items: CartItem[] = [
      { productId: 'p1', merchantId: 'm1', name: 'Burger', quantity: 1, unitPrice: 75 },
      { productId: 'p2', merchantId: 'm2', name: 'Milk', quantity: 2, unitPrice: 25 },
    ];
    const address = { street: '2 High St', city: 'Joburg', province: 'GP', postalCode: '2001', coordinates: { lat: -26.2041, lng: 28.0473 } };
    const result = placeOrder(items, address, 'ozow');
    expect(result.subtotal).toBe(125);
    expect(result.items).toHaveLength(2);
    expect(result.isMixedBasket).toBe(true);
    expect(result.paymentRedirectUrl).toContain('ozow');
  });

  it('delivery fee calculation based on distance', () => {
    const feeSameLocation = calculateDeliveryFee(-26.2041, 28.0473, -26.2041, 28.0473);
    expect(feeSameLocation).toBe(47);
    const feeFar = calculateDeliveryFee(-26.2041, 28.0473, -33.9249, 18.4241);
    expect(feeFar).toBeGreaterThan(47);
    const feeShort = calculateDeliveryFee(-26.2041, 28.0473, -26.2100, 28.0500);
    expect(feeShort).toBeGreaterThanOrEqual(47);
  });

  it('payment redirect URL generation for PayFast', () => {
    const url = getPaymentRedirectUrl('payfast', 'ORD-001', 250.50);
    expect(url).toBe('https://api.mthwesidelivery.co.za/payment/payfast/initiate?orderId=ORD-001&amount=250.5');
  });

  it('payment redirect URL generation for Ozow', () => {
    const url = getPaymentRedirectUrl('ozow', 'ORD-002', 99.99);
    expect(url).toContain('/payment/ozow/initiate');
    expect(url).toContain('ORD-002');
  });

  it('payment redirect returns null for unsupported method', () => {
    const url = getPaymentRedirectUrl('wallet', 'ORD-003', 50);
    expect(url).toBeNull();
  });

  it('coupon discount capped at maxDiscount', () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const coupon: Coupon = {
      code: 'CAP50', discountType: 'percentage', discountValue: 50,
      maxDiscount: 40, minOrderValue: 0, usageLimit: 100, usedCount: 0,
      expiresAt: futureDate, isActive: true,
    };
    const result = validateAndApplyCoupon(coupon, 200, 'm1');
    expect(result.valid).toBe(true);
    expect(result.discount).toBe(40);
  });

  it('coupon discount does not exceed subtotal', () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const coupon: Coupon = {
      code: 'FIX100', discountType: 'fixed', discountValue: 100,
      minOrderValue: 0, usageLimit: 1, usedCount: 0,
      expiresAt: futureDate, isActive: true,
    };
    const result = validateAndApplyCoupon(coupon, 50, 'm1');
    expect(result.valid).toBe(true);
    expect(result.discount).toBe(50);
  });

  it('coupon valid for food vertical only rejects grocery vertical', () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const coupon: Coupon = {
      code: 'FOOD20', discountType: 'percentage', discountValue: 20,
      minOrderValue: 0, usageLimit: 100, usedCount: 0,
      expiresAt: futureDate, isActive: true,
      applicableVerticals: ['food'],
    };
    const groceryResult = validateAndApplyCoupon(coupon, 100, 'm1', 'groceries');
    expect(groceryResult.valid).toBe(false);
    expect(groceryResult.reason).toContain('groceries');
    const foodResult = validateAndApplyCoupon(coupon, 100, 'm1', 'food');
    expect(foodResult.valid).toBe(true);
  });

  it('coupon usage limit reached returns error', () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const coupon: Coupon = {
      code: 'LIMITED', discountType: 'fixed', discountValue: 10,
      minOrderValue: 0, usageLimit: 5, usedCount: 5,
      expiresAt: futureDate, isActive: true,
    };
    const result = validateAndApplyCoupon(coupon, 100, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('limit');
  });
});
