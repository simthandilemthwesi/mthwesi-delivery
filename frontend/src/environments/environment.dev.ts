export const environment = {
  production: false,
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
    couponWorkerUrl: 'http://localhost:8787/coupon',
    voucherWorkerUrl: 'http://localhost:8787/voucher',
  },
  n8n: {
    webhookUrl: 'http://localhost:5678/webhook',
  },
  maps: {
    osmTileUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  },
  payment: {
    payfast: {
      merchantId: 'YOUR_MERCHANT_ID',
      returnUrl: 'http://localhost:4200/orders',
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
  emulator: {
    firestore: 'localhost:8080',
    auth: 'localhost:9099',
    functions: 'localhost:5001',
    storage: 'localhost:9199',
  },
};
