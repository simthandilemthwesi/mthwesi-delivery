import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const N8nWebhookSchema = z.object({
  event: z.enum([
    'firestore.update',
    'notification.send',
    'quote.generate',
    'invoice.process',
    'record.update',
    'order.update',
    'user.update',
  ]),
  payload: z.record(z.unknown()),
  timestamp: z.string().optional(),
});

type N8nWebhookInput = z.infer<typeof N8nWebhookSchema>;

async function handleFirestoreUpdate(payload: Record<string, unknown>): Promise<void> {
  const { collection, docId, data } = payload as {
    collection?: string;
    docId?: string;
    data?: Record<string, unknown>;
  };

  if (!collection || !docId || !data) {
    throw new Error('Missing required fields: collection, docId, data');
  }

  const allowedCollections = [
    'orders', 'users', 'invoices', 'coupons', 'vouchers',
    'trackingEvents', 'supportTickets', 'wallets',
  ];

  if (!allowedCollections.includes(collection)) {
    throw new Error(`Collection ${collection} is not in the allowed list`);
  }

  const ref = firestore.collection(collection).doc(docId);
  await ref.set(data, { merge: true });
  logger.info('Firestore document updated via n8n', { collection, docId });
}

async function handleSendNotification(payload: Record<string, unknown>): Promise<void> {
  const { userId, title, body, data } = payload as {
    userId?: string;
    title?: string;
    body?: string;
    data?: Record<string, string>;
  };

  if (!userId || !title || !body) {
    throw new Error('Missing required fields: userId, title, body');
  }

  const userDoc = await firestore.collection('users').doc(userId).get();
  const userData = userDoc.data();
  const fcmTokens = userData?.fcmTokens || [];

  if (fcmTokens.length === 0) {
    logger.warn('No FCM tokens for user notification via n8n', { userId });
    return;
  }

  const message: admin.messaging.MulticastMessage = {
    tokens: fcmTokens,
    notification: { title, body },
    data: data || {},
  };

  const response = await admin.messaging().sendEachForMulticast(message);
  logger.info('Notification sent via n8n webhook', {
    userId,
    successCount: response.successCount,
  });
}

async function handleGenerateQuote(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { items, deliveryPostalCode, pickupPostalCode } = payload as {
    items?: Array<Record<string, unknown>>;
    deliveryPostalCode?: string;
    pickupPostalCode?: string;
  };

  if (!items || items.length === 0) {
    throw new Error('Items are required for quote generation');
  }

  const baseRate = 35;
  const perItemRate = 15;
  const distanceRate = 0.5;

  const itemCount = items.reduce((sum, item) => sum + ((item.quantity as number) || 1), 0);
  let distanceFactor = 1;

  if (pickupPostalCode && deliveryPostalCode) {
    const postalDiff = Math.abs(
      parseInt(pickupPostalCode.substring(0, 2)) -
        parseInt(deliveryPostalCode.substring(0, 2))
    );
    distanceFactor = 1 + postalDiff * 0.1;
  }

  const deliveryFee = Math.round(
    (baseRate + perItemRate * itemCount) * distanceFactor * 100
  ) / 100;

  const vat = Math.round(deliveryFee * 0.15 * 100) / 100;
  const total = Math.round((deliveryFee + vat) * 100) / 100;

  return {
    deliveryFee,
    vat,
    total,
    currency: 'ZAR',
    estimatedDays: distanceFactor <= 1.5 ? 1 : distanceFactor <= 2.5 ? 2 : 3,
    breakdown: {
      baseRate,
      perItemRate,
      itemCount,
      distanceFactor,
    },
  };
}

async function handleInvoiceProcess(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { orderId, invoiceNumber, pdfUrl } = payload as {
    orderId?: string;
    invoiceNumber?: string;
    pdfUrl?: string;
  };

  if (!orderId || !invoiceNumber || !pdfUrl) {
    throw new Error('Missing required fields: orderId, invoiceNumber, pdfUrl');
  }

  await firestore.collection('invoices').doc(orderId).set(
    {
      invoiceNumber,
      orderId,
      pdfUrl,
      status: 'generated',
      generatedAt: FieldValue.serverTimestamp(),
      processedByN8n: true,
    },
    { merge: true }
  );

  logger.info('Invoice processed via n8n', { orderId, invoiceNumber });
  return { success: true, orderId, invoiceNumber };
}

async function handleRecordUpdate(payload: Record<string, unknown>): Promise<void> {
  const { collection, docId, updates } = payload as {
    collection?: string;
    docId?: string;
    updates?: Record<string, unknown>;
  };

  if (!collection || !docId || !updates) {
    throw new Error('Missing required fields: collection, docId, updates');
  }

  updates.updatedAt = FieldValue.serverTimestamp();
  updates.updatedByN8n = true;

  await firestore.collection(collection).doc(docId).update(updates);
  logger.info('Record updated via n8n', { collection, docId });
}

async function handleOrderUpdate(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { orderId, updates } = payload as {
    orderId?: string;
    updates?: Record<string, unknown>;
  };

  if (!orderId || !updates) {
    throw new Error('Missing required fields: orderId, updates');
  }

  updates.updatedAt = FieldValue.serverTimestamp();
  updates.updatedByN8n = true;

  if (updates.status) {
    updates.statusHistory = FieldValue.arrayUnion({
      status: updates.status,
      timestamp: FieldValue.serverTimestamp(),
      updatedBy: 'n8n_webhook',
      notes: (updates.statusNotes as string) || `Status updated via n8n to ${updates.status}`,
    });
  }

  await firestore.collection('orders').doc(orderId).update(updates);
  logger.info('Order updated via n8n', { orderId });

  return { success: true, orderId };
}

async function handleUserUpdate(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { uid, updates } = payload as {
    uid?: string;
    updates?: Record<string, unknown>;
  };

  if (!uid || !updates) {
    throw new Error('Missing required fields: uid, updates');
  }

  updates.updatedAt = FieldValue.serverTimestamp();
  updates.updatedByN8n = true;

  await firestore.collection('users').doc(uid).update(updates);
  logger.info('User updated via n8n', { uid });

  return { success: true, uid };
}

async function validateN8nSecret(req: https.Request): Promise<boolean> {
  const configDoc = await firestore.collection('config').doc('n8n').get();
  const config = configDoc.data();

  if (!config?.secret) {
    logger.warn('n8n secret not configured; skipping validation');
    return true;
  }

  const providedSecret =
    req.headers['x-n8n-secret'] as string ||
    req.headers['authorization']?.replace('Bearer ', '') ||
    '';

  return providedSecret === config.secret;
}

export const n8nWebhook = https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const isValid = await validateN8nSecret(req);
    if (!isValid) {
      logger.warn('Invalid n8n webhook secret');
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }

    let input: N8nWebhookInput;
    try {
      input = N8nWebhookSchema.parse(req.body);
    } catch {
      logger.error('Invalid n8n webhook payload', { body: req.body });
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    let result: Record<string, unknown> | undefined;

    switch (input.event) {
      case 'firestore.update':
        await handleFirestoreUpdate(input.payload);
        break;

      case 'notification.send':
        await handleSendNotification(input.payload);
        break;

      case 'quote.generate':
        result = await handleGenerateQuote(input.payload);
        break;

      case 'invoice.process':
        result = await handleInvoiceProcess(input.payload);
        break;

      case 'record.update':
        await handleRecordUpdate(input.payload);
        break;

      case 'order.update':
        result = await handleOrderUpdate(input.payload);
        break;

      case 'user.update':
        result = await handleUserUpdate(input.payload);
        break;

      default:
        logger.warn('Unhandled n8n webhook event', { event: input.event });
        break;
    }

    logger.info('n8n webhook processed successfully', { event: input.event });

    res.status(200).json({
      success: true,
      event: input.event,
      result: result || null,
    });
  } catch (error) {
    logger.error('Error processing n8n webhook', { error });

    if (error instanceof Error) {
      res.status(400).json({ success: false, error: error.message });
    } else {
      res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
});
