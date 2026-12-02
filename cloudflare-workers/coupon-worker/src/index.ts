interface Env {
  COUPONS_KV: KVNamespace;
  VOUCHERS_KV: KVNamespace;
  ENVIRONMENT: string;
  RATE_LIMIT_MAX?: string;
  COUPON_PREFIX?: string;
}

interface CouponData {
  code: string;
  type: 'percentage' | 'fixed' | 'freeDelivery';
  value: number;
  validFrom: string;
  validUntil: string;
  usageLimit: number;
  usedCount: number;
  minOrderAmount?: number;
  campaignId?: string;
  isActive: boolean;
}

interface ApiResponse {
  success: boolean;
  data?: unknown;
  error?: string;
}

function corsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(body: ApiResponse, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(),
    },
  });
}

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

async function checkRateLimit(
  request: Request,
  env: Env
): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') || 'anonymous';
  const key = `ratelimit:coupon:${ip}`;
  const maxRequests = parseInt(env.RATE_LIMIT_MAX || '100', 10);

  const current = await env.COUPONS_KV.get(key);
  const now = Date.now();
  const windowMs = 60_000;

  if (current) {
    const data = JSON.parse(current);
    if (now - data.windowStart < windowMs) {
      if (data.count >= maxRequests) {
        return false;
      }
      data.count++;
      await env.COUPONS_KV.put(key, JSON.stringify(data), {
        expirationTtl: 60,
      });
    } else {
      await env.COUPONS_KV.put(key, JSON.stringify({ count: 1, windowStart: now }), {
        expirationTtl: 60,
      });
    }
  } else {
    await env.COUPONS_KV.put(key, JSON.stringify({ count: 1, windowStart: now }), {
      expirationTtl: 60,
    });
  }
  return true;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: corsHeaders(),
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (!(await checkRateLimit(request, env))) {
        return jsonResponse(
          { success: false, error: 'Rate limit exceeded. Try again later.' },
          429
        );
      }

      if (request.method === 'GET' && path.startsWith('/coupon/validate/')) {
        const code = path.replace('/coupon/validate/', '').toUpperCase();
        return handleValidateCoupon(code, env);
      }

      if (request.method === 'POST' && path === '/coupon/generate') {
        const body = (await request.json()) as {
          prefix?: string;
          type?: CouponData['type'];
          value?: number;
          validFrom?: string;
          validUntil?: string;
          usageLimit?: number;
          minOrderAmount?: number;
          campaignId?: string;
        };
        return handleGenerateCoupon(body, env);
      }

      if (request.method === 'POST' && path === '/coupon/cache-warm') {
        return handleCacheWarm(env);
      }

      if (request.method === 'POST' && path === '/coupon/batch-generate') {
        const body = (await request.json()) as {
          count?: number;
          prefix?: string;
          type?: CouponData['type'];
          value?: number;
          validFrom?: string;
          validUntil?: string;
          usageLimit?: number;
        };
        return handleBatchGenerate(body, env);
      }

      return jsonResponse({ success: false, error: 'Not found' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      return jsonResponse({ success: false, error: message }, 500);
    }
  },
};

async function handleValidateCoupon(code: string, env: Env): Promise<Response> {
  const prefix = env.COUPON_PREFIX || 'MTH';

  if (!validateCouponCodeFormat(code, prefix)) {
    return jsonResponse({
      success: false,
      error: 'Invalid coupon code format',
    }, 400);
  }

  const cached = await env.COUPONS_KV.get(`coupon:${code}`);
  if (cached) {
    const coupon: CouponData = JSON.parse(cached);
    return jsonResponse({ success: true, data: coupon });
  }

  return jsonResponse({
    success: false,
    error: 'Coupon not found or expired',
  }, 404);
}

async function handleGenerateCoupon(body: Record<string, unknown>, env: Env): Promise<Response> {
  const prefix = (body.prefix as string) || env.COUPON_PREFIX || 'MTH';
  const code = generateCouponCode(prefix);

  const coupon: CouponData = {
    code,
    type: (body.type as CouponData['type']) || 'percentage',
    value: (body.value as number) || 0,
    validFrom: (body.validFrom as string) || new Date().toISOString(),
    validUntil: (body.validUntil as string) || new Date(Date.now() + 30 * 86400000).toISOString(),
    usageLimit: (body.usageLimit as number) || 100,
    usedCount: 0,
    minOrderAmount: body.minOrderAmount as number,
    campaignId: body.campaignId as string,
    isActive: true,
  };

  await env.COUPONS_KV.put(`coupon:${code}`, JSON.stringify(coupon), {
    expirationTtl: 90 * 86400,
  });

  return jsonResponse({ success: true, data: { code } }, 201);
}

async function handleCacheWarm(env: Env): Promise<Response> {
  const warmed = await env.COUPONS_KV.list({ prefix: 'coupon:' });
  return jsonResponse({
    success: true,
    data: { cachedCount: warmed.keys.length },
  });
}

async function handleBatchGenerate(body: Record<string, unknown>, env: Env): Promise<Response> {
  const count = Math.min((body.count as number) || 50, 500);
  const prefix = (body.prefix as string) || env.COUPON_PREFIX || 'MTH';
  const codes: string[] = [];

  for (let i = 0; i < count; i++) {
    const code = generateCouponCode(prefix);
    const coupon: CouponData = {
      code,
      type: (body.type as CouponData['type']) || 'percentage',
      value: (body.value as number) || 0,
      validFrom: (body.validFrom as string) || new Date().toISOString(),
      validUntil: (body.validUntil as string) || new Date(Date.now() + 90 * 86400000).toISOString(),
      usageLimit: (body.usageLimit as number) || 100,
      usedCount: 0,
      isActive: true,
    };

    await env.COUPONS_KV.put(`coupon:${code}`, JSON.stringify(coupon), {
      expirationTtl: 90 * 86400,
    });
    codes.push(code);
  }

  return jsonResponse({ success: true, data: { codes, count } }, 201);
}
