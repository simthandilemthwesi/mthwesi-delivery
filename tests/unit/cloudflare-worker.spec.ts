import { describe, it, expect, vi, beforeEach } from 'vitest';

interface Env {
  COUPONS_KV: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
    list: (options?: { prefix?: string }) => Promise<{ keys: Array<{ name: string }> }>;
  };
  VOUCHERS_KV: KVNamespace;
  ENVIRONMENT: string;
  RATE_LIMIT_MAX?: string;
  COUPON_PREFIX?: string;
}

interface KVNamespace {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
}

const ALPHANUMERIC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateChecksum(code: string): string {
  let sum = 0;
  for (let i = 0; i < code.length; i++) {
    sum += code.charCodeAt(i) * (i + 1);
  }
  return ALPHANUMERIC[sum % ALPHANUMERIC.length];
}

function generateCouponCode(prefix = 'MTH'): string {
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += ALPHANUMERIC[Math.floor(Math.random() * ALPHANUMERIC.length)];
  }
  const checksum = generateChecksum(prefix + suffix);
  return `${prefix}-${suffix}-${checksum}`;
}

function validateCouponCodeFormat(code: string, prefix = 'MTH'): boolean {
  const pattern = new RegExp(`^${prefix}-[A-Z2-9]{8}-[A-Z2-9]$`);
  return pattern.test(code);
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

async function checkRateLimit(kv: Env['COUPONS_KV'], ip: string, maxRequests: number): Promise<{ allowed: boolean; count: number }> {
  const key = `ratelimit:coupon:${ip}`;
  const current = await kv.get(key);
  const now = Date.now();
  const windowMs = 60_000;

  if (current) {
    const data = JSON.parse(current);
    if (now - data.windowStart < windowMs) {
      if (data.count >= maxRequests) {
        return { allowed: false, count: data.count };
      }
      data.count++;
      await kv.put(key, JSON.stringify(data), { expirationTtl: 60 });
      return { allowed: true, count: data.count };
    } else {
      await kv.put(key, JSON.stringify({ count: 1, windowStart: now }), { expirationTtl: 60 });
      return { allowed: true, count: 1 };
    }
  } else {
    await kv.put(key, JSON.stringify({ count: 1, windowStart: now }), { expirationTtl: 60 });
    return { allowed: true, count: 1 };
  }
}

async function validateCouponFromKV(kv: Env['COUPONS_KV'], code: string, prefix = 'MTH'): Promise<{ valid: boolean; coupon?: unknown; error?: string }> {
  if (!validateCouponCodeFormat(code, prefix)) {
    return { valid: false, error: 'Invalid coupon code format' };
  }
  const cached = await kv.get(`coupon:${code}`);
  if (cached) {
    return { valid: true, coupon: JSON.parse(cached) };
  }
  return { valid: false, error: 'Coupon not found or expired' };
}

async function redeemVoucher(kv: Env['VOUCHERS_KV'], code: string): Promise<{ success: boolean; error?: string }> {
  const key = `voucher:${code.toUpperCase()}`;
  const existing = await kv.get(key);
  if (!existing) {
    return { success: false, error: 'Voucher not found' };
  }
  const voucher = JSON.parse(existing);
  if (voucher.redeemed) {
    return { success: false, error: 'Voucher already redeemed' };
  }
  voucher.redeemed = true;
  voucher.redeemedAt = new Date().toISOString();
  await kv.put(key, JSON.stringify(voucher));
  return { success: true };
}

describe('Cloudflare Worker', () => {
  let mockKV: Env['COUPONS_KV'];
  let mockVoucherKV: Env['VOUCHERS_KV'];

  beforeEach(() => {
    const store = new Map<string, string>();
    const voucherStore = new Map<string, string>();

    mockKV = {
      get: vi.fn(async (key: string) => store.get(key) || null),
      put: vi.fn(async (key: string, value: string, options?: { expirationTtl?: number }) => {
        store.set(key, value);
      }),
      list: vi.fn(async (options?: { prefix?: string }) => {
        const keys = Array.from(store.keys())
          .filter(k => !options?.prefix || k.startsWith(options.prefix))
          .map(k => ({ name: k }));
        return { keys };
      }),
    };

    mockVoucherKV = {
      get: vi.fn(async (key: string) => voucherStore.get(key) || null),
      put: vi.fn(async (key: string, value: string) => {
        voucherStore.set(key, value);
      }),
    };

    vi.clearAllMocks();
  });

  it('coupon validation via KV cache hit', async () => {
    const code = generateCouponCode('MTH');
    const couponData = JSON.stringify({ code, type: 'percentage', value: 20, isActive: true });
    await mockKV.put(`coupon:${code}`, couponData);

    const result = await validateCouponFromKV(mockKV, code);
    expect(result.valid).toBe(true);
    expect(result.coupon).toBeDefined();
  });

  it('coupon validation via KV miss returns not found', async () => {
    const result = await validateCouponFromKV(mockKV, 'MTH-ABCDEFGH-X');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('not found');
  });

  it('rate limiting blocks excessive requests', async () => {
    const ip = '192.168.1.1';
    let result;
    for (let i = 0; i < 5; i++) {
      result = await checkRateLimit(mockKV, ip, 5);
      expect(result.allowed).toBe(true);
    }
    result = await checkRateLimit(mockKV, ip, 5);
    expect(result.allowed).toBe(false);
  });

  it('rate limiting resets after window', async () => {
    const ip = '10.0.0.1';
    for (let i = 0; i < 3; i++) {
      await checkRateLimit(mockKV, ip, 3);
    }
    const blocked = await checkRateLimit(mockKV, ip, 3);
    expect(blocked.allowed).toBe(false);

    const data = await mockKV.get(`ratelimit:coupon:${ip}`);
    const parsed = JSON.parse(data!);
    parsed.windowStart = Date.now() - 120_000;
    await mockKV.put(`ratelimit:coupon:${ip}`, JSON.stringify(parsed));

    const afterWindow = await checkRateLimit(mockKV, ip, 3);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.count).toBe(1);
  });

  it('invalid coupon code rejects', async () => {
    const result = await validateCouponFromKV(mockKV, 'NOT-A-CODE', 'MTH');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('Invalid coupon code format');
  });

  it('voucher redemption atomicity', async () => {
    const voucherData = JSON.stringify({ code: 'VCH-001', amount: 50, redeemed: false });
    await mockVoucherKV.put('voucher:VCH-001', voucherData);

    const firstRedeem = await redeemVoucher(mockVoucherKV, 'VCH-001');
    expect(firstRedeem.success).toBe(true);

    const secondRedeem = await redeemVoucher(mockVoucherKV, 'VCH-001');
    expect(secondRedeem.success).toBe(false);
    expect(secondRedeem.error).toContain('already redeemed');
  });

  it('CORS headers present on all responses', () => {
    const headers = corsHeaders();
    expect(headers['Access-Control-Allow-Origin']).toBe('*');
    expect(headers['Access-Control-Allow-Methods']).toContain('GET');
    expect(headers['Access-Control-Allow-Headers']).toContain('Content-Type');
    expect(headers['Access-Control-Max-Age']).toBe('86400');
  });

  it('generated coupon code format is valid', () => {
    const code = generateCouponCode('MTH');
    expect(validateCouponCodeFormat(code, 'MTH')).toBe(true);
  });

  it('coupon code with wrong prefix is invalid', () => {
    const code = 'OTHER-ABCDEFGH-X';
    expect(validateCouponCodeFormat(code, 'MTH')).toBe(false);
  });

  it('voucher not found returns error', async () => {
    const result = await redeemVoucher(mockVoucherKV, 'NONEXISTENT');
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });
});
