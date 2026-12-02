import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const PeachWebhookEventSchema = z.object({
  id: z.string(),
  type: z.string(),
  data: z.object({
    id: z.string(),
    attributes: z.object({
      amount: z.number(),
      currency: z.string().optional(),
      description: z.string().optional(),
      reference: z.string().optional(),
      result: z.string().optional(),
      status: z.string().optional(),
      response_code: z.string().optional(),
      response_description: z.string().optional(),
      card: z.object({
        last4: z.string().optional(),
        brand: z.string().optional(),
      }).optional(),
    }),
  }),
  timestamp: z.string().optional(),
  signature: z.string().optional(),
});

type PeachWebhookEvent = z.infer<typeof PeachWebhookEventSchema>;

function validatePeachSignature(
  payload: string,
  signature: string | undefined,
  webhookSecret: string
): boolean {
  if (!signature) return false;

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(payload)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(expectedSignature),
    Buffer.from(signature)
  );
}

async function getPeachConfig(): Promise<{
  webhookSecret: string;
  entityId: string;
  bearerToken: string;
  sandboxMode: boolean;
}> {
  const configDoc = await firestore.collection('config').doc('peach').get();
  const config = configDoc.data();

  return {
    webhookSecret: config?.webhookSecret || '',
    entityId: config?.entityId || '',
    bearerToken: config?.bearerToken || '',
    sandboxMode: config?.sandboxMode ?? true,
  };
}

export const peachWebhook = https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const signature = req.headers['x-signature'] as string || req.body?.signature;

    const config = await getPeachConfig();

    if (config.webhookSecret) {
      const isValid = validatePeachSignature(rawBody, signature, config.webhookSecret);
      if (!isValid) {
        logger.error('Invalid Peach webhook signature');
        res.status(400).json({ error: 'Invalid signature' });
        return;
      }
    }

    let event: PeachWebhookEvent;
    try {
      event = PeachWebhookEventSchema.parse(
        typeof req.body === 'string' ? JSON.parse(req.body) : req.body
      );
    } catch {
      logger.error('Invalid Peach webhook payload', { body: req.body });
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    const reference = event.data.attributes.reference || event.data.attributes.description || '';
    const orderId = reference.split('_')[0]?.startsWith('ORD-')
      ? reference.split('_')[0]
      : null;

    if (!orderId) {
      logger.warn('Could not determine order ID from Peach webhook', { reference });
      res.status(200).json({ received: true });
      return;
    }

    const orderDoc = await firestore.collection('orders').doc(orderId).get();
    if (!orderDoc.exists) {
      logger.error('Order not found for Peach notification', { orderId });
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const eventType = event.type || event.data.attributes.status || '';
    const eventResult = event.data.attributes.result || '';
    const amount = event.data.attributes.amount / 100;

    if (eventType === 'payment.captured' || eventResult === '000.000.000' || eventResult === '000.100.110') {
      const batch = firestore.batch();

      const orderRef = firestore.collection('orders').doc(orderId);
      batch.update(orderRef, {
        paymentStatus: 'completed',
        paymentProvider: 'peach',
        peachPaymentId: event.data.id,
        paidAmount: amount,
        paidAt: FieldValue.serverTimestamp(),
        status: 'paid',
        updatedAt: FieldValue.serverTimestamp(),
        statusHistory: FieldValue.arrayUnion({
          status: 'paid',
          timestamp: FieldValue.serverTimestamp(),
          updatedBy: 'peach_webhook',
          notes: `Payment captured via Peach Payments. Amount: ZAR ${amount}`,
        }),
      });

      const paymentRef = firestore.collection('payments').doc();
      batch.set(paymentRef, {
        orderId,
        provider: 'peach',
        peachPaymentId: event.data.id,
        amount,
        currency: event.data.attributes.currency || 'ZAR',
        status: 'completed',
        processedAt: FieldValue.serverTimestamp(),
        metadata: {
          cardLast4: event.data.attributes.card?.last4 || null,
          cardBrand: event.data.attributes.card?.brand || null,
          responseCode: event.data.attributes.response_code || null,
        },
      });

      await batch.commit();
      logger.info('Peach payment captured successfully', { orderId, paymentId: event.data.id });
    } else if (eventType === 'payment.failed' || eventResult.startsWith('000.200') || eventResult.startsWith('800') || eventResult.startsWith('900')) {
      await firestore.collection('orders').doc(orderId).update({
        paymentStatus: 'failed',
        paymentProvider: 'peach',
        peachPaymentId: event.data.id,
        failureReason: event.data.attributes.response_description || `Payment failed with code: ${eventResult}`,
        updatedAt: FieldValue.serverTimestamp(),
        statusHistory: FieldValue.arrayUnion({
          status: 'payment_failed',
          timestamp: FieldValue.serverTimestamp(),
          updatedBy: 'peach_webhook',
          notes: `Payment failed via Peach: ${event.data.attributes.response_description || eventResult}`,
        }),
      });
      logger.warn('Peach payment failed', { orderId, result: eventResult });
    } else if (eventType === 'payment.refunded' || eventResult === '000.100.150') {
      await firestore.collection('orders').doc(orderId).update({
        paymentStatus: 'refunded',
        peachRefundId: event.data.id,
        refundAmount: amount,
        refundedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        statusHistory: FieldValue.arrayUnion({
          status: 'refunded',
          timestamp: FieldValue.serverTimestamp(),
          updatedBy: 'peach_webhook',
          notes: `Payment refunded via Peach. Amount: ZAR ${amount}`,
        }),
      });

      await firestore.collection('refunds').add({
        orderId,
        provider: 'peach',
        peachPaymentId: event.data.id,
        amount,
        currency: event.data.attributes.currency || 'ZAR',
        status: 'completed',
        processedAt: FieldValue.serverTimestamp(),
      });

      logger.info('Peach payment refunded', { orderId, amount });
    } else {
      logger.info('Unhandled Peach webhook event', { eventType, eventResult, orderId });
      await firestore.collection('orders').doc(orderId).update({
        updatedAt: FieldValue.serverTimestamp(),
        paymentProvider: 'peach',
        peachPaymentId: event.data.id,
      });
    }

    res.status(200).json({ received: true });
  } catch (error) {
    logger.error('Error processing Peach webhook', { error });
    res.status(500).json({ error: 'Internal Server Error' });
  }
});
