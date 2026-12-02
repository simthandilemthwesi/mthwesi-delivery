import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const CourierGenericSchema = z.object({
  courier: z.enum(['courier_guy', 'fastway', 'paxi', 'aramex']),
  trackingNumber: z.string().min(1),
  status: z.string().min(1),
  location: z
    .object({
      lat: z.number().optional(),
      lng: z.number().optional(),
      address: z.string().optional(),
      city: z.string().optional(),
      province: z.string().optional(),
    })
    .optional(),
  timestamp: z.string().datetime().optional(),
  notes: z.string().optional(),
  signature: z.string().optional(),
  waybill: z.string().optional(),
  recipientName: z.string().optional(),
});

type CourierWebhookInput = z.infer<typeof CourierGenericSchema>;

function normalizeStatus(courier: string, status: string): string {
  const statusMap: Record<string, Record<string, string>> = {
    courier_guy: {
      collected: 'picked_up',
      'in transit': 'in_transit',
      'out for delivery': 'out_for_delivery',
      delivered: 'delivered',
      'delivery failed': 'failed',
      exception: 'exception',
      returned: 'returned',
    },
    fastway: {
      booked: 'registered',
      collected: 'picked_up',
      'in transit': 'in_transit',
      'at depot': 'at_depot',
      'out for delivery': 'out_for_delivery',
      delivered: 'delivered',
      'delivery attempted': 'failed',
      'return to sender': 'returned',
    },
    paxi: {
      'parcel received': 'picked_up',
      'in transit': 'in_transit',
      'arrived at hub': 'at_depot',
      'out for delivery': 'out_for_delivery',
      delivered: 'delivered',
      undelivered: 'failed',
    },
    aramex: {
      collected: 'picked_up',
      'in transit': 'in_transit',
      'at delivery location': 'out_for_delivery',
      delivered: 'delivered',
      'delivery failed': 'failed',
      'return to shipper': 'returned',
    },
  };

  const lowerStatus = status.toLowerCase().trim();
  return statusMap[courier]?.[lowerStatus] || lowerStatus.replace(/\s+/g, '_');
}

async function findOrderByTracking(
  trackingNumber: string
): Promise<admin.firestore.DocumentSnapshot | null> {
  const orderSnapshot = await firestore
    .collection('orders')
    .where('trackingNumber', '==', trackingNumber)
    .limit(1)
    .get();

  if (!orderSnapshot.empty) {
    return orderSnapshot.docs[0];
  }

  const trackingSnapshot = await firestore
    .collection('trackingEvents')
    .where('trackingNumber', '==', trackingNumber)
    .limit(1)
    .get();

  if (!trackingSnapshot.empty) {
    const event = trackingSnapshot.docs[0].data();
    const orderDoc = await firestore.collection('orders').doc(event.orderId).get();
    return orderDoc.exists ? orderDoc : null;
  }

  return null;
}

async function sendCustomerPushNotification(
  customerUid: string,
  orderId: string,
  status: string,
  notes?: string
): Promise<void> {
  try {
    const userDoc = await firestore.collection('users').doc(customerUid).get();
    const userData = userDoc.data();
    const fcmTokens = userData?.fcmTokens || [];

    if (fcmTokens.length === 0) return;

    const statusMessages: Record<string, string> = {
      picked_up: 'Your parcel has been collected by the courier.',
      in_transit: 'Your parcel is in transit.',
      at_depot: 'Your parcel has arrived at a depot.',
      out_for_delivery: 'Your parcel is out for delivery!',
      delivered: 'Your parcel has been delivered!',
      failed: 'A delivery attempt was unsuccessful.',
      exception: 'There is an issue with your delivery.',
      returned: 'Your parcel is being returned to the sender.',
    };

    const message: admin.messaging.MulticastMessage = {
      tokens: fcmTokens,
      notification: {
        title: `Courier Update: ${status.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}`,
        body: notes || statusMessages[status] || `Your parcel status: ${status}`,
      },
      data: {
        type: 'courier_update',
        orderId,
        status,
      },
    };

    await admin.messaging().sendEachForMulticast(message);
  } catch (error) {
    logger.error('Failed to send courier push notification', { error, customerUid });
  }
}

export const courierWebhook = https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    let input: CourierWebhookInput;
    try {
      input = CourierGenericSchema.parse(req.body);
    } catch {
      logger.error('Invalid courier webhook payload', { body: req.body });
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    const orderDoc = await findOrderByTracking(input.trackingNumber);

    if (!orderDoc) {
      logger.warn('Order not found for courier webhook', {
        trackingNumber: input.trackingNumber,
        courier: input.courier,
      });
      res.status(200).json({ received: true, warning: 'Order not found' });
      return;
    }

    const orderData = orderDoc.data()!;
    const normalizedStatus = normalizeStatus(input.courier, input.status);

    const batch = firestore.batch();

    const trackingRef = firestore.collection('trackingEvents').doc();
    batch.set(trackingRef, {
      orderId: orderDoc.id,
      trackingNumber: input.trackingNumber,
      courier: input.courier,
      courierStatus: input.status,
      status: normalizedStatus,
      location: input.location || null,
      notes: input.notes || null,
      recipientName: input.recipientName || null,
      source: `${input.courier}_webhook`,
      timestamp: input.timestamp ? new Date(input.timestamp) : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const orderRef = firestore.collection('orders').doc(orderDoc.id);
    batch.update(orderRef, {
      lastTrackingStatus: normalizedStatus,
      lastTrackingUpdate: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: `courier_${normalizedStatus}`,
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: `${input.courier}_webhook`,
        notes: input.notes || null,
        location: input.location || null,
      }),
    });

    if (normalizedStatus === 'delivered') {
      batch.update(orderRef, {
        deliveryStatus: 'delivered',
        deliveredAt: FieldValue.serverTimestamp(),
        status: 'delivered',
        recipientName: input.recipientName || orderData.recipientName || null,
      });
    }

    if (normalizedStatus === 'failed') {
      batch.update(orderRef, {
        deliveryStatus: 'failed',
        failureNotes: input.notes || 'Delivery failed per courier notification',
        failureSource: input.courier,
      });
    }

    await batch.commit();

    if (orderData.uid) {
      await sendCustomerPushNotification(
        orderData.uid,
        orderDoc.id,
        normalizedStatus,
        input.notes
      );
    }

    logger.info('Courier webhook processed successfully', {
      courier: input.courier,
      trackingNumber: input.trackingNumber,
      orderId: orderDoc.id,
      status: normalizedStatus,
    });

    res.status(200).json({ received: true, orderId: orderDoc.id });
  } catch (error) {
    logger.error('Error processing courier webhook', { error });
    res.status(500).json({ error: 'Internal Server Error' });
  }
});
