export const environment = {
  production: true,
  firebase: {
    apiKey: 'YOUR_API_KEY',
    authDomain: 'mthwesidelivery.firebaseapp.com',
    projectId: 'mthwesidelivery',
    storageBucket: 'mthwesidelivery.firebasestorage.app',
    messagingSenderId: 'YOUR_SENDER_ID',
    appId: 'YOUR_APP_ID',
    measurementId: 'YOUR_MEASUREMENT_ID',
  },
  cloudflare: {
    couponWorkerUrl: 'https://mthwesidelivery.workers.dev/coupon',
    voucherWorkerUrl: 'https://mthwesidelivery.workers.dev/voucher',
  },
  n8n: {
    webhookUrl: 'https://n8n.mthwesidelivery.com/webhook',
  },
  maps: {
    osmTileUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  },
  payment: {
    payfast: {
      merchantId: 'YOUR_MERCHANT_ID',
      returnUrl: 'https://mthwesidelivery.web.app/orders',
    },
    ozow: {
      siteCode: 'YOUR_SITE_CODE',
    },
    peach: {
      publicKey: 'YOUR_PUBLIC_KEY',
    },
  },
  dialogflow: {
    agentId: 'YOUR_AGENT_ID',
  },
  sentry: {
    dsn: 'YOUR_DSN',
  },
};
