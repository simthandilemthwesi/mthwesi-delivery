import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import { format } from 'date-fns';
import * as crypto from 'crypto';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const AssignTrackingSchema = z.object({
  orderId: z.string().min(1),
  courier: z.enum(['courier_guy', 'fastway', 'paxi', 'aramex', 'internal']).optional(),
});

type AssignTrackingInput = z.infer<typeof AssignTrackingSchema>;

function generateTrackingNumber(courier: string): string {
  const prefix = courier === 'internal' ? 'TC' : courier.substring(0, 2).toUpperCase();
  const datePart = format(new Date(), 'yyyyMMdd');
  const randomPart = crypto.randomInt(10000, 99999);
  const checksum = crypto
    .createHash('md5')
    .update(`${prefix}${datePart}${randomPart}`)
    .digest('hex')
    .substring(0, 2)
    .toUpperCase();

  return `${prefix}-${datePart}-${randomPart}${checksum}`;
}

async function registerWithCourierGuy(
  trackingNumber: string,
  orderData: Record<string, unknown>
): Promise<{ success: boolean; waybill?: string }> {
  try {
    const configDoc = await firestore.collection('config').doc('courier_guy').get();
    const config = configDoc.data();

    if (!config?.apiKey || !config?.apiUrl) {
      logger.warn('Courier Guy API not configured');
      return { success: false };
    }

    const response = await axios.post(
      `${config.apiUrl}/api/waybills`,
      {
        reference: orderData.orderId,
        collection_address: {
          address1: (orderData.pickupAddress as Record<string, unknown>)?.street || '',
          city: (orderData.pickupAddress as Record<string, unknown>)?.city || '',
          postal_code: (orderData.pickupAddress as Record<string, unknown>)?.postalCode || '',
        },
        delivery_address: {
          address1: (orderData.deliveryAddress as Record<string, unknown>)?.street || '',
          city: (orderData.deliveryAddress as Record<string, unknown>)?.city || '',
          postal_code: (orderData.deliveryAddress as Record<string, unknown>)?.postalCode || '',
        },
        parcels: (orderData.items as Array<Record<string, unknown>>)?.map((item) => ({
          qty: item.quantity || 1,
          description: item.name || 'Item',
        })),
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': config.apiKey,
        },
        timeout: 15000,
      }
    );

    if (response.data?.waybill_number) {
      logger.info('Shipment registered with Courier Guy', {
        trackingNumber,
        waybill: response.data.waybill_number,
      });
      return { success: true, waybill: response.data.waybill_number };
    }

    return { success: false };
  } catch (error) {
    logger.error('Failed to register with Courier Guy', { error });
    return { success: false };
  }
}

async function registerWithExternalCourier(
  courier: string,
  trackingNumber: string,
  orderData: Record<string, unknown>
): Promise<{ success: boolean; waybill?: string }> {
  switch (courier) {
    case 'courier_guy':
      return registerWithCourierGuy(trackingNumber, orderData);
    default:
      logger.info(`External courier registration not implemented for ${courier}`, {
        trackingNumber,
      });
      return { success: false };
  }
}

async function sendTrackingNotification(
  uid: string,
  orderId: string,
  trackingNumber: string
): Promise<void> {
  try {
    const userDoc = await firestore.collection('users').doc(uid).get();
    const userData = userDoc.data();
    const fcmTokens = userData?.fcmTokens || [];

    if (fcmTokens.length > 0) {
      const message: admin.messaging.MulticastMessage = {
        tokens: fcmTokens,
        notification: {
          title: 'Tracking Number Assigned',
          body: `Your order ${orderId} tracking number is: ${trackingNumber}`,
        },
        data: {
          type: 'tracking_assigned',
          orderId,
          trackingNumber,
        },
      };

      await admin.messaging().sendEachForMulticast(message);
    }

    const n8nDoc = await firestore.collection('config').doc('n8n').get();
    const n8nConfig = n8nDoc.data();

    if (n8nConfig?.webhookUrl) {
      await axios.post(
        n8nConfig.webhookUrl,
        {
          event: 'tracking.assigned',
          payload: { orderId, trackingNumber, uid },
          action: 'send_email',
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Content-Type': 'application/json' }, timeout: 5000 }
      );
    }
  } catch (error) {
    logger.error('Failed to send tracking notification', { error, uid, orderId });
  }
}

export const assignTrackingNumber = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const callerDoc = await firestore.collection('users').doc(callerUid).get();
    const callerData = callerDoc.data();

    if (!callerData || !['admin', 'merchant'].includes(callerData.role)) {
      throw new https.HttpsError(
        'permission-denied',
        'Only admins and merchants can assign tracking numbers'
      );
    }

    const input = AssignTrackingSchema.parse(data);

    const orderDoc = await firestore.collection('orders').doc(input.orderId).get();

    if (!orderDoc.exists) {
      throw new https.HttpsError('not-found', 'Order not found');
    }

    const orderData = orderDoc.data()!;

    if (orderData.trackingNumber) {
      throw new https.HttpsError(
        'already-exists',
        `Tracking number already assigned: ${orderData.trackingNumber}`
      );
    }

    const courier = input.courier || 'internal';
    const trackingNumber = generateTrackingNumber(courier);

    const courierResult = await registerWithExternalCourier(
      courier,
      trackingNumber,
      orderData
    );

    const now = new Date();

    await firestore.collection('orders').doc(input.orderId).update({
      trackingNumber,
      courier,
      courierWaybill: courierResult.waybill || null,
      courierRegistered: courierResult.success,
      trackingUrl: courier === 'internal'
        ? `https://track.mthwesidelivery.co.za/${trackingNumber}`
        : null,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: 'tracking_assigned',
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: callerUid,
        notes: `Tracking number ${trackingNumber} assigned via ${courier}`,
      }),
    });

    const trackingEventRef = firestore.collection('trackingEvents').doc();
    await trackingEventRef.set({
      orderId: input.orderId,
      trackingNumber,
      courier,
      waybill: courierResult.waybill || null,
      status: 'registered',
      timestamp: FieldValue.serverTimestamp(),
      location: null,
      notes: 'Shipment registered',
      source: 'system',
    });

    await sendTrackingNotification(orderData.uid, input.orderId, trackingNumber);

    logger.info('Tracking number assigned successfully', {
      orderId: input.orderId,
      trackingNumber,
      courier,
      courierRegistered: courierResult.success,
    });

    return {
      success: true,
      orderId: input.orderId,
      trackingNumber,
      courier,
      waybill: courierResult.waybill || null,
      trackingUrl: `https://track.mthwesidelivery.co.za/${trackingNumber}`,
      message: `Tracking number ${trackingNumber} assigned to order ${input.orderId}`,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error assigning tracking number', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while assigning tracking number');
  }
});
