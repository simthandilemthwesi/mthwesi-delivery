import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const UpdateTrackingEventSchema = z.object({
  orderId: z.string().min(1),
  status: z.string().min(1).max(50),
  location: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string().optional(),
  }).optional(),
  notes: z.string().max(500).optional(),
  source: z.enum(['driver', 'courier_webhook', 'system', 'admin']).optional(),
  estimatedDelivery: z.string().datetime().optional(),
});

type UpdateTrackingEventInput = z.infer<typeof UpdateTrackingEventSchema>;

async function sendFcmToCustomer(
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

    const statusTitles: Record<string, string> = {
      registered: 'Shipment Registered',
      picked_up: 'Parcel Picked Up',
      in_transit: 'In Transit',
      out_for_delivery: 'Out for Delivery',
      delivered: 'Delivered',
      failed: 'Delivery Attempt Failed',
      exception: 'Delivery Exception',
      returned: 'Returned to Sender',
    };

    const title = statusTitles[status] || `Tracking Update: ${status}`;
    const body = notes || `Your order ${orderId} status: ${status}`;

    const message: admin.messaging.MulticastMessage = {
      tokens: fcmTokens,
      notification: { title, body },
      data: {
        type: 'tracking_update',
        orderId,
        status,
        sound: 'default',
      },
    };

    await admin.messaging().sendEachForMulticast(message);
    logger.info('Tracking FCM sent to customer', { customerUid, orderId, status });
  } catch (error) {
    logger.error('Failed to send tracking FCM', { error, customerUid, orderId });
  }
}

export const updateTrackingEvent = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const input = UpdateTrackingEventSchema.parse(data);

    const callerDoc = await firestore.collection('users').doc(callerUid).get();
    const callerData = callerDoc.data();

    if (!callerData) {
      throw new https.HttpsError('not-found', 'Caller not found');
    }

    const orderDoc = await firestore.collection('orders').doc(input.orderId).get();

    if (!orderDoc.exists) {
      throw new https.HttpsError('not-found', 'Order not found');
    }

    const orderData = orderDoc.data()!;

    const allowedRoles = ['admin', 'driver', 'merchant'];
    if (!allowedRoles.includes(callerData.role)) {
      throw new https.HttpsError(
        'permission-denied',
        'You do not have permission to update tracking events'
      );
    }

    if (callerData.role === 'driver' && orderData.assignedDriver !== callerUid) {
      throw new https.HttpsError(
        'permission-denied',
        'You are not the assigned driver for this order'
      );
    }

    const batch = firestore.batch();

    const trackingRef = firestore.collection('trackingEvents').doc();
    batch.set(trackingRef, {
      orderId: input.orderId,
      trackingNumber: orderData.trackingNumber || null,
      status: input.status,
      location: input.location || null,
      notes: input.notes || null,
      source: input.source || callerData.role,
      estimatedDelivery: input.estimatedDelivery || null,
      updatedBy: callerUid,
      timestamp: FieldValue.serverTimestamp(),
    });

    const orderRef = firestore.collection('orders').doc(input.orderId);
    batch.update(orderRef, {
      lastTrackingStatus: input.status,
      lastTrackingUpdate: FieldValue.serverTimestamp(),
      lastLocation: input.location || null,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: `tracking_${input.status}`,
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: callerUid,
        notes: input.notes || null,
        location: input.location || null,
      }),
    });

    if (input.status === 'delivered') {
      batch.update(orderRef, {
        deliveryStatus: 'delivered',
        deliveredAt: FieldValue.serverTimestamp(),
        status: 'delivered',
      });
    }

    if (input.estimatedDelivery) {
      batch.update(orderRef, {
        estimatedDelivery: input.estimatedDelivery,
      });
    }

    await batch.commit();

    await sendFcmToCustomer(orderData.uid, input.orderId, input.status, input.notes);

    logger.info('Tracking event updated successfully', {
      orderId: input.orderId,
      status: input.status,
      updatedBy: callerUid,
    });

    return {
      success: true,
      orderId: input.orderId,
      eventId: trackingRef.id,
      status: input.status,
      timestamp: new Date().toISOString(),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error updating tracking event', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while updating tracking');
  }
});
