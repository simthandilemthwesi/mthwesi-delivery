import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const OzowNotificationSchema = z.object({
  TransactionId: z.string(),
  TransactionReference: z.string(),
  Hash: z.string(),
  Status: z.string(),
  Amount: z.string(),
  CurrencyCode: z.string().optional(),
  Optional1: z.string().optional(),
  Optional2: z.string().optional(),
  Optional3: z.string().optional(),
  Optional4: z.string().optional(),
  Optional5: z.string().optional(),
  ErrorCode: z.string().optional(),
  ErrorDescription: z.string().optional(),
});

type OzowNotification = z.infer<typeof OzowNotificationSchema>;

function validateOzowSignature(
  data: OzowNotification,
  siteCode: string,
  apiKey: string
): boolean {
  const hashString = `${data.TransactionId}${data.TransactionReference}${data.Status}${data.Amount}${data.CurrencyCode || 'ZAR'}${siteCode}${apiKey}`;
  const expectedHash = crypto.createHash('sha512').update(hashString).digest('hex');

  return expectedHash === data.Hash;
}

async function getOzowConfig(): Promise<{
  siteCode: string;
  apiKey: string;
  sandboxMode: boolean;
}> {
  const configDoc = await firestore.collection('config').doc('ozow').get();
  const config = configDoc.data();

  return {
    siteCode: config?.siteCode || '',
    apiKey: config?.apiKey || '',
    sandboxMode: config?.sandboxMode ?? true,
  };
}

function getOrderIdFromReference(reference: string): string | null {
  if (reference.startsWith('ORD-')) {
    return reference;
  }

  if (reference.includes('-')) {
    const parts = reference.split('-');
    const ordPart = parts.find((p) => p.startsWith('ORD'));
    return ordPart || null;
  }

  return null;
}

export const ozowWebhook = https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    let notification: OzowNotification;
    try {
      notification = OzowNotificationSchema.parse(req.body);
    } catch {
      logger.error('Invalid Ozow notification payload', { body: req.body });
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    const config = await getOzowConfig();

    const isValidSignature = validateOzowSignature(notification, config.siteCode, config.apiKey);

    if (!isValidSignature) {
      logger.error('Invalid Ozow signature');
      res.status(400).json({ error: 'Invalid signature' });
      return;
    }

    const orderId = getOrderIdFromReference(notification.TransactionReference);
    if (!orderId) {
      logger.error('Could not extract order ID from reference', {
        reference: notification.TransactionReference,
      });
      res.status(400).json({ error: 'Invalid transaction reference' });
      return;
    }

    const orderDoc = await firestore.collection('orders').doc(orderId).get();

    if (!orderDoc.exists) {
      logger.error('Order not found for Ozow notification', { orderId });
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const status = notification.Status.toUpperCase();
    const amount = parseFloat(notification.Amount);

    switch (status) {
      case 'COMPLETE':
      case 'SUCCESSFUL': {
        const batch = firestore.batch();

        const orderRef = firestore.collection('orders').doc(orderId);
        batch.update(orderRef, {
          paymentStatus: 'completed',
          paymentProvider: 'ozow',
          ozowTransactionId: notification.TransactionId,
          paidAmount: amount,
          paidAt: FieldValue.serverTimestamp(),
          status: 'paid',
          updatedAt: FieldValue.serverTimestamp(),
          statusHistory: FieldValue.arrayUnion({
            status: 'paid',
            timestamp: FieldValue.serverTimestamp(),
            updatedBy: 'ozow_webhook',
            notes: `Payment completed via Ozow. Amount: ZAR ${amount}`,
          }),
        });

        const paymentRef = firestore.collection('payments').doc();
        batch.set(paymentRef, {
          orderId,
          provider: 'ozow',
          ozowTransactionId: notification.TransactionId,
          amount,
          currency: notification.CurrencyCode || 'ZAR',
          status: 'completed',
          processedAt: FieldValue.serverTimestamp(),
          metadata: {},
        });

        await batch.commit();
        logger.info('Ozow payment successful', { orderId, transactionId: notification.TransactionId });
        break;
      }

      case 'FAILED':
      case 'CANCELLED': {
        await firestore.collection('orders').doc(orderId).update({
          paymentStatus: 'failed',
          paymentProvider: 'ozow',
          ozowTransactionId: notification.TransactionId,
          failureReason: notification.ErrorDescription || `Payment ${status.toLowerCase()}`,
          updatedAt: FieldValue.serverTimestamp(),
          statusHistory: FieldValue.arrayUnion({
            status: 'payment_failed',
            timestamp: FieldValue.serverTimestamp(),
            updatedBy: 'ozow_webhook',
            notes: `Payment ${status.toLowerCase()} via Ozow: ${notification.ErrorDescription || ''}`,
          }),
        });
        logger.warn('Ozow payment failed', { orderId, status, error: notification.ErrorDescription });
        break;
      }

      case 'PENDING':
        logger.info('Ozow payment pending', { orderId });
        await firestore.collection('orders').doc(orderId).update({
          paymentStatus: 'pending',
          ozowTransactionId: notification.TransactionId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        break;

      default:
        logger.warn('Unknown Ozow payment status', { status, orderId });
        break;
    }

    res.status(200).json({ success: true });
  } catch (error) {
    logger.error('Error processing Ozow webhook', { error });
    res.status(500).json({ error: 'Internal Server Error' });
  }
});
