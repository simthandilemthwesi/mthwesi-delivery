import couponWorker from '../coupon-worker/src/index';
import voucherWorker from '../voucher-worker/src/index';

interface Env {
  COUPONS_KV: KVNamespace;
  VOUCHERS_KV: KVNamespace;
  ENVIRONMENT: string;
  RATE_LIMIT_MAX?: string;
  COUPON_PREFIX?: string;
  LOG_LEVEL?: string;
}

function corsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Request-ID',
    'Access-Control-Max-Age': '86400',
  };
}

function log(level: string, message: string, env: Env, extra?: Record<string, unknown>) {
  const logLevel = env.LOG_LEVEL || 'info';
  const levels = ['debug', 'info', 'warn', 'error'];
  if (levels.indexOf(level) < levels.indexOf(logLevel)) {
    return;
  }
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    environment: env.ENVIRONMENT,
    ...extra,
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const requestId = crypto.randomUUID();

    log('info', `Request: ${request.method} ${path}`, env, {
      requestId,
      userAgent: request.headers.get('User-Agent'),
    });

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: corsHeaders(),
      });
    }

    try {
      let response: Response;

      if (path.startsWith('/coupon/')) {
        response = await couponWorker.fetch(request, env);
      } else if (path.startsWith('/voucher/')) {
        response = await voucherWorker.fetch(request, env);
      } else if (path === '/health') {
        response = new Response(
          JSON.stringify({
            status: 'ok',
            service: 'mthwesi-edge',
            environment: env.ENVIRONMENT,
            timestamp: new Date().toISOString(),
          }),
          {
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(),
            },
          }
        );
      } else {
        response = new Response(
          JSON.stringify({
            success: false,
            error: 'Not found. Use /coupon/* or /voucher/* endpoints.',
          }),
          {
            status: 404,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(),
            },
          }
        );
      }

      const clonedResponse = new Response(response.body, response);
      clonedResponse.headers.set('X-Request-ID', requestId);
      clonedResponse.headers.set('X-Environment', env.ENVIRONMENT);

      log('info', `Response: ${clonedResponse.status} for ${request.method} ${path}`, env, {
        requestId,
        status: clonedResponse.status,
      });

      return clonedResponse;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      log('error', `Unhandled error: ${message}`, env, {
        requestId,
        path,
        method: request.method,
        stack: err instanceof Error ? err.stack : undefined,
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: 'Internal server error',
          requestId,
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders(),
            'X-Request-ID': requestId,
          },
        }
      );
    }
  },
};
