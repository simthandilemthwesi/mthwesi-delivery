import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const PAYFAST_KNOWN_IPS = [
  '104.26.11.112',
  '104.26.10.112',
  '172.67.71.124',
];

const PayfastNotificationSchema = z.object({
  m_payment_id: z.string(),
  pf_payment_id: z.string().optional(),
  payment_status: z.string(),
  item_name: z.string().optional(),
  item_description: z.string().optional(),
  amount_gross: z.string(),
  amount_fee: z.string().optional(),
  amount_net: z.string().optional(),
  custom_str1: z.string().optional(),
  custom_str2: z.string().optional(),
  custom_str3: z.string().optional(),
  custom_int1: z.string().optional(),
  custom_int2: z.string().optional(),
  custom_int3: z.string().optional(),
  name_first: z.string().optional(),
  name_last: z.string().optional(),
  email_address: z.string().optional(),
  merchant_id: z.string(),
  signature: z.string(),
});

type PayfastNotification = z.infer<typeof PayfastNotificationSchema>;

function validatePayfastSignature(
  data: Record<string, string>,
  passphrase: string
): boolean {
  const signatureFields = [
    'm_payment_id',
    'pf_payment_id',
    'payment_status',
    'item_name',
    'item_description',
    'amount_gross',
    'amount_fee',
    'amount_net',
    'custom_str1',
    'custom_str2',
    'custom_str3',
    'custom_int1',
    'custom_int2',
    'custom_int3',
    'name_first',
    'name_last',
    'email_address',
    'merchant_id',
  ];

  const signString = signatureFields
    .filter((field) => data[field] !== undefined && data[field] !== '')
    .map((field) => `${field}=${encodeURIComponent(data[field]).replace(/%20/g, '+')}`)
    .join('&');

  const passphraseString = passphrase ? `&passphrase=${encodeURIComponent(passphrase)}` : '';
  const fullString = signString + passphraseString;

  const expectedSignature = crypto.createHash('md5').update(fullString).digest('hex');

  return expectedSignature === data.signature;
}

async function getPayfastConfig(): Promise<{
  merchantId: string;
  merchantKey: string;
  passphrase: string;
  sandboxMode: boolean;
}> {
  const configDoc = await firestore.collection('config').doc('payfast').get();
  const config = configDoc.data();

  return {
    merchantId: config?.merchantId || '',
    merchantKey: config?.merchantKey || '',
    passphrase: config?.passphrase || '',
    sandboxMode: config?.sandboxMode ?? true,
  };
}

async function checkNetworkSource(req: https.Request): Promise<boolean> {
  const ip = req.headers['x-forwarded-for'] as string || req.ip || '';
  const clientIp = ip.split(',')[0].trim();

  if (process.env.FUNCTIONS_EMULATOR === 'true') {
    return true;
  }

  return PAYFAST_KNOWN_IPS.includes(clientIp);
}

async function processPaymentSuccess(
  orderId: string,
  pfPaymentId: string,
  amountGross: number
): Promise<void> {
  const batch = firestore.batch();

  const orderRef = firestore.collection('orders').doc(orderId);
  batch.update(orderRef, {
    paymentStatus: 'completed',
    paymentProvider: 'payfast',
    pfPaymentId,
    paidAmount: amountGross,
    paidAt: FieldValue.serverTimestamp(),
    status: 'paid',
    updatedAt: FieldValue.serverTimestamp(),
    statusHistory: FieldValue.arrayUnion({
      status: 'paid',
      timestamp: FieldValue.serverTimestamp(),
      updatedBy: 'payfast_webhook',
      notes: `Payment completed via PayFast. Amount: ZAR ${amountGross}`,
    }),
  });

  const paymentRef = firestore.collection('payments').doc();
  batch.set(paymentRef, {
    orderId,
    provider: 'payfast',
    pfPaymentId,
    amount: amountGross,
    currency: 'ZAR',
    status: 'completed',
    processedAt: FieldValue.serverTimestamp(),
    metadata: {},
  });

  await batch.commit();
  logger.info('Payment processed successfully', { orderId, pfPaymentId, amount: amountGross });
}

async function processPaymentFailed(
  orderId: string,
  pfPaymentId: string | undefined,
  reason: string
): Promise<void> {
  await firestore.collection('orders').doc(orderId).update({
    paymentStatus: 'failed',
    paymentProvider: 'payfast',
    pfPaymentId: pfPaymentId || null,
    failureReason: reason,
    updatedAt: FieldValue.serverTimestamp(),
    statusHistory: FieldValue.arrayUnion({
      status: 'payment_failed',
      timestamp: FieldValue.serverTimestamp(),
      updatedBy: 'payfast_webhook',
      notes: `Payment failed via PayFast: ${reason}`,
    }),
  });

  logger.warn('Payment failed', { orderId, pfPaymentId, reason });
}

export const payfastWebhook = https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const isValidSource = await checkNetworkSource(req);
    if (!isValidSource) {
      logger.warn('Invalid source IP for PayFast webhook', { ip: req.ip });
      res.status(403).send('Forbidden');
      return;
    }

    const rawData = req.body;

    let notification: PayfastNotification;
    try {
      notification = PayfastNotificationSchema.parse(rawData);
    } catch {
      logger.error('Invalid PayFast notification payload', { rawData });
      res.status(400).send('Invalid payload');
      return;
    }

    const config = await getPayfastConfig();

    if (notification.merchant_id !== config.merchantId) {
      logger.error('Merchant ID mismatch', {
        expected: config.merchantId,
        received: notification.merchant_id,
      });
      res.status(400).send('Invalid merchant');
      return;
    }

    const isValidSignature = validatePayfastSignature(
      rawData as Record<string, string>,
      config.passphrase
    );

    if (!isValidSignature) {
      logger.error('Invalid PayFast signature');
      res.status(400).send('Invalid signature');
      return;
    }

    const orderId = notification.m_payment_id;
    const pfPaymentId = notification.pf_payment_id || '';
    const paymentStatus = notification.payment_status.toUpperCase();
    const amountGross = parseFloat(notification.amount_gross);

    const orderDoc = await firestore.collection('orders').doc(orderId).get();

    if (!orderDoc.exists) {
      logger.error('Order not found for PayFast notification', { orderId });
      res.status(404).send('Order not found');
      return;
    }

    switch (paymentStatus) {
      case 'COMPLETE':
      case 'SUCCESSFUL':
        await processPaymentSuccess(orderId, pfPaymentId, amountGross);
        break;

      case 'FAILED':
        await processPaymentFailed(orderId, pfPaymentId, 'Payment failed');
        break;

      case 'PENDING':
        logger.info('Payment pending for order', { orderId, pfPaymentId });
        await firestore.collection('orders').doc(orderId).update({
          paymentStatus: 'pending',
          pfPaymentId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        break;

      case 'CANCELLED':
        await processPaymentFailed(orderId, pfPaymentId, 'Payment cancelled by user');
        break;

      default:
        logger.warn('Unknown PayFast payment status', { paymentStatus, orderId });
        break;
    }

    res.status(200).send('OK');
  } catch (error) {
    logger.error('Error processing PayFast webhook', { error });
    res.status(500).send('Internal Server Error');
  }
});
