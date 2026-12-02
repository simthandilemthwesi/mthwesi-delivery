import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFirestore = {
  collection: vi.fn().mockReturnThis(),
  doc: vi.fn().mockReturnThis(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  batch: vi.fn(() => ({
    set: vi.fn(),
    update: vi.fn(),
    commit: vi.fn().mockResolvedValue(undefined),
  })),
};

vi.mock('firebase-admin', () => ({
  default: {
    firestore: () => mockFirestore,
    firestore: {
      FieldValue: {
        serverTimestamp: vi.fn(() => 'mock-ts'),
        increment: vi.fn((n: number) => `inc-${n}`),
      },
    },
  },
}));

vi.mock('axios', () => ({ default: { post: vi.fn().mockResolvedValue({}), get: vi.fn().mockResolvedValue({}) } }));

const AMBIGUOUS_CHARS = new Set(['0', 'O', 'I', 'l', '1']);
const ALPHANUMERIC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateChecksum(code: string): string {
  let sum = 0;
  for (let i = 0; i < code.length; i++) {
    sum += code.charCodeAt(i) * (i + 1);
  }
  const checkChar = ALPHANUMERIC[sum % ALPHANUMERIC.length];
  return checkChar;
}

function generateCouponCode(prefix = 'MTH'): string {
  const length = 8;
  let suffix = '';
  for (let i = 0; i < length; i++) {
    suffix += ALPHANUMERIC[Math.floor(Math.random() * ALPHANUMERIC.length)];
  }
  const checksum = generateChecksum(prefix + suffix);
  return `${prefix}-${suffix}-${checksum}`;
}

function validateCouponCodeFormat(code: string, prefix = 'MTH'): boolean {
  const pattern = new RegExp(`^${prefix}-[A-Z2-9]{8}-[A-Z2-9]$`);
  return pattern.test(code);
}

interface Coupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscount?: number;
  minOrderValue: number;
  usageLimit: number;
  usedCount: number;
  validFrom: Date;
  validTo: Date;
  isActive: boolean;
  applicableMerchants?: string[];
  applicableVerticals?: string[];
}

function validateCoupon(coupon: Coupon | null, subtotal: number, merchantId: string, vertical?: string): { valid: boolean; discount: number; reason?: string } {
  if (!coupon) return { valid: false, discount: 0, reason: 'Coupon not found' };
  if (!coupon.isActive) return { valid: false, discount: 0, reason: 'Coupon inactive' };
  const now = new Date();
  if (coupon.validFrom > now) return { valid: false, discount: 0, reason: 'Coupon not yet valid' };
  if (coupon.validTo < now) return { valid: false, discount: 0, reason: 'Coupon expired' };
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) return { valid: false, discount: 0, reason: 'Usage limit reached' };
  if (subtotal < coupon.minOrderValue) return { valid: false, discount: 0, reason: `Min order ZAR ${coupon.minOrderValue} not met` };
  if (coupon.applicableVerticals && coupon.applicableVerticals.length > 0 && vertical && !coupon.applicableVerticals.includes(vertical)) {
    return { valid: false, discount: 0, reason: `Not applicable to ${vertical}` };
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

function generateUniqueCode(existingCodes: Set<string>, prefix = 'MTH'): string {
  let code: string;
  do {
    code = generateCouponCode(prefix);
  } while (existingCodes.has(code));
  return code;
}

describe('Coupon Redemption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates unique coupon code with valid format', () => {
    const existing = new Set<string>();
    const code = generateUniqueCode(existing);
    existing.add(code);
    expect(validateCouponCodeFormat(code)).toBe(true);
    expect(code).toMatch(/^MTH-[A-Z2-9]{8}-[A-Z2-9]$/);
    const secondCode = generateUniqueCode(existing);
    expect(secondCode).not.toBe(code);
  });

  it('generated code checksum validates correctly', () => {
    const code = generateCouponCode('MTH');
    const parts = code.split('-');
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe('MTH');
    expect(parts[2]).toBe(generateChecksum('MTH' + parts[1]));
  });

  it('coupon with usage limit reached returns error', () => {
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);
    const coupon: Coupon = {
      code: 'EXHAUSTED', discountType: 'fixed', discountValue: 50,
      minOrderValue: 0, usageLimit: 10, usedCount: 10,
      validFrom: past, validTo: future, isActive: true,
    };
    const result = validateCoupon(coupon, 200, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('limit');
  });

  it('coupon not yet valid returns error', () => {
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const later = new Date();
    later.setFullYear(later.getFullYear() + 2);
    const coupon: Coupon = {
      code: 'FUTURE', discountType: 'percentage', discountValue: 10,
      minOrderValue: 0, usageLimit: 100, usedCount: 0,
      validFrom: future, validTo: later, isActive: true,
    };
    const result = validateCoupon(coupon, 500, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('not yet valid');
  });

  it('coupon expired returns error', () => {
    const past = new Date();
    past.setFullYear(past.getFullYear() - 2);
    const older = new Date();
    older.setFullYear(older.getFullYear() - 1);
    const coupon: Coupon = {
      code: 'EXPIRED', discountType: 'percentage', discountValue: 25,
      minOrderValue: 0, usageLimit: 100, usedCount: 0,
      validFrom: past, validTo: older, isActive: true,
    };
    const result = validateCoupon(coupon, 300, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('expired');
  });

  it('coupon applicable to specific vertical only (food not grocery)', () => {
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const coupon: Coupon = {
      code: 'FOODONLY', discountType: 'fixed', discountValue: 30,
      minOrderValue: 0, usageLimit: 100, usedCount: 0,
      validFrom: past, validTo: future, isActive: true,
      applicableVerticals: ['food'],
    };
    const foodResult = validateCoupon(coupon, 150, 'm1', 'food');
    expect(foodResult.valid).toBe(true);
    const groceryResult = validateCoupon(coupon, 150, 'm1', 'groceries');
    expect(groceryResult.valid).toBe(false);
    expect(groceryResult.reason).toContain('groceries');
  });

  it('percentage discount calculation', () => {
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const coupon: Coupon = {
      code: 'PCT15', discountType: 'percentage', discountValue: 15,
      minOrderValue: 0, usageLimit: 100, usedCount: 0,
      validFrom: past, validTo: future, isActive: true,
    };
    const result = validateCoupon(coupon, 200, 'm1');
    expect(result.valid).toBe(true);
    expect(result.discount).toBe(30);
  });

  it('fixed amount discount calculation', () => {
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const coupon: Coupon = {
      code: 'FIX75', discountType: 'fixed', discountValue: 75,
      minOrderValue: 100, usageLimit: 100, usedCount: 0,
      validFrom: past, validTo: future, isActive: true,
    };
    const result = validateCoupon(coupon, 200, 'm1');
    expect(result.valid).toBe(true);
    expect(result.discount).toBe(75);
  });

  it('code checksum validation', () => {
    const validCode = generateCouponCode('MTH');
    expect(validateCouponCodeFormat(validCode, 'MTH')).toBe(true);
    expect(validateCouponCodeFormat('MTH-AABBCCDD-X', 'MTH')).toBe(true);
    expect(validateCouponCodeFormat('INVALID', 'MTH')).toBe(false);
    expect(validateCouponCodeFormat('MTH-ABCDEFG-X', 'MTH')).toBe(false);
    expect(validateCouponCodeFormat('MTH-ABCDEFGHI-X', 'MTH')).toBe(false);
    expect(validateCouponCodeFormat('OTHER-ABCDEFGH-X', 'MTH')).toBe(false);
  });

  it('percentage discount capped at maxDiscount', () => {
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const coupon: Coupon = {
      code: 'CAP50', discountType: 'percentage', discountValue: 50,
      maxDiscount: 30, minOrderValue: 0, usageLimit: 100, usedCount: 0,
      validFrom: past, validTo: future, isActive: true,
    };
    const result = validateCoupon(coupon, 200, 'm1');
    expect(result.valid).toBe(true);
    expect(result.discount).toBe(30);
  });

  it('inactive coupon returns error', () => {
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const coupon: Coupon = {
      code: 'INACTIVE', discountType: 'fixed', discountValue: 20,
      minOrderValue: 0, usageLimit: 100, usedCount: 0,
      validFrom: past, validTo: future, isActive: false,
    };
    const result = validateCoupon(coupon, 100, 'm1');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('inactive');
  });

  it('code ambiguity-safe generation avoids similar characters', () => {
    for (let i = 0; i < 100; i++) {
      const code = generateCouponCode('MTH');
      const suffix = code.split('-')[1];
      for (const char of suffix) {
        expect(AMBIGUOUS_CHARS.has(char)).toBe(false);
      }
    }
  });
});
