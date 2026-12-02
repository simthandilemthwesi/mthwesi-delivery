interface Env {
  VOUCHERS_KV: KVNamespace;
  COUPONS_KV: KVNamespace;
  ENVIRONMENT: string;
  RATE_LIMIT_MAX?: string;
}

interface VoucherData {
  code: string;
  type: 'delivery' | 'discount';
  value: number;
  validFrom: string;
  validUntil: string;
  usageLimit: number;
  usedCount: number;
  minOrderAmount?: number;
  isActive: boolean;
  redeemed: boolean;
  redeemedAt?: string;
  redeemedBy?: string;
  campaignId?: string;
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

const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateVoucherCode(): string {
  let code = 'VCH-';
  for (let i = 0; i < 8; i++) {
    code += ALPHANUMERIC[Math.floor(Math.random() * ALPHANUMERIC.length)];
  }
  return code;
}

async function checkRateLimit(
  request: Request,
  env: Env
): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') || 'anonymous';
  const key = `ratelimit:voucher:${ip}`;
  const maxRequests = parseInt(env.RATE_LIMIT_MAX || '100', 10);

  const current = await env.VOUCHERS_KV.get(key);
  const now = Date.now();
  const windowMs = 60_000;

  if (current) {
    const data = JSON.parse(current);
    if (now - data.windowStart < windowMs) {
      if (data.count >= maxRequests) {
        return false;
      }
      data.count++;
      await env.VOUCHERS_KV.put(key, JSON.stringify(data), {
        expirationTtl: 60,
      });
    } else {
      await env.VOUCHERS_KV.put(key, JSON.stringify({ count: 1, windowStart: now }), {
        expirationTtl: 60,
      });
    }
  } else {
    await env.VOUCHERS_KV.put(key, JSON.stringify({ count: 1, windowStart: now }), {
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

      if (request.method === 'GET' && path.startsWith('/voucher/validate/')) {
        const code = path.replace('/voucher/validate/', '').toUpperCase();
        return handleValidateVoucher(code, env);
      }

      if (request.method === 'POST' && path === '/voucher/redeem') {
        const body = (await request.json()) as {
          code: string;
          userId?: string;
        };
        return handleRedeemVoucher(body, env);
      }

      if (request.method === 'POST' && path === '/voucher/generate') {
        const body = (await request.json()) as {
          type?: VoucherData['type'];
          value?: number;
          validFrom?: string;
          validUntil?: string;
          usageLimit?: number;
          minOrderAmount?: number;
          campaignId?: string;
        };
        return handleGenerateVoucher(body, env);
      }

      return jsonResponse({ success: false, error: 'Not found' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      return jsonResponse({ success: false, error: message }, 500);
    }
  },
};

async function handleValidateVoucher(code: string, env: Env): Promise<Response> {
  if (!code.startsWith('VCH-') || code.length !== 12) {
    return jsonResponse({
      success: false,
      error: 'Invalid voucher code format',
    }, 400);
  }

  const cached = await env.VOUCHERS_KV.get(`voucher:${code}`);
  if (!cached) {
    return jsonResponse({
      success: false,
      error: 'Voucher not found or expired',
    }, 404);
  }

  const voucher: VoucherData = JSON.parse(cached);
  const now = new Date();
  const validFrom = new Date(voucher.validFrom);
  const validUntil = new Date(voucher.validUntil);

  if (now < validFrom || now > validUntil) {
    return jsonResponse({
      success: false,
      error: 'Voucher is expired or not yet valid',
    }, 400);
  }

  if (voucher.redeemed) {
    return jsonResponse({
      success: false,
      error: 'Voucher has already been redeemed',
    }, 400);
  }

  if (voucher.usedCount >= voucher.usageLimit) {
    return jsonResponse({
      success: false,
      error: 'Voucher usage limit reached',
    }, 400);
  }

  return jsonResponse({ success: true, data: voucher });
}

async function handleRedeemVoucher(
  body: { code: string; userId?: string },
  env: Env
): Promise<Response> {
  const code = body.code?.toUpperCase();
  if (!code || !code.startsWith('VCH-')) {
    return jsonResponse({ success: false, error: 'Invalid voucher code' }, 400);
  }

  const cached = await env.VOUCHERS_KV.get(`voucher:${code}`);
  if (!cached) {
    return jsonResponse({ success: false, error: 'Voucher not found' }, 404);
  }

  const voucher: VoucherData = JSON.parse(cached);

  if (voucher.redeemed) {
    return jsonResponse({ success: false, error: 'Voucher already redeemed' }, 400);
  }

  voucher.redeemed = true;
  voucher.redeemedAt = new Date().toISOString();
  voucher.redeemedBy = body.userId || 'anonymous';
  voucher.usedCount += 1;

  await env.VOUCHERS_KV.put(`voucher:${code}`, JSON.stringify(voucher));

  return jsonResponse({ success: true, data: voucher });
}

async function handleGenerateVoucher(body: Record<string, unknown>, env: Env): Promise<Response> {
  const code = generateVoucherCode();

  const voucher: VoucherData = {
    code,
    type: (body.type as VoucherData['type']) || 'delivery',
    value: (body.value as number) || 0,
    validFrom: (body.validFrom as string) || new Date().toISOString(),
    validUntil: (body.validUntil as string) || new Date(Date.now() + 30 * 86400000).toISOString(),
    usageLimit: (body.usageLimit as number) || 1,
    usedCount: 0,
    isActive: true,
    redeemed: false,
    minOrderAmount: body.minOrderAmount as number,
    campaignId: body.campaignId as string,
  };

  await env.VOUCHERS_KV.put(`voucher:${code}`, JSON.stringify(voucher), {
    expirationTtl: 90 * 86400,
  });

  return jsonResponse({ success: true, data: { code } }, 201);
}
