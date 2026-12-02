import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import { dispatchDriver } from './dispatchLogic';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const AssignDriverSchema = z.object({
  orderId: z.string().min(1),
  driverId: z.string().optional(),
  method: z.enum(['auto', 'manual']).default('auto'),
  maxRadiusKm: z.number().positive().optional(),
  vehicleType: z.enum(['car', 'motorcycle', 'bicycle', 'truck', 'van']).optional(),
  priority: z.enum(['speed', 'cost', 'fairness']).optional(),
});

type AssignDriverInput = z.infer<typeof AssignDriverSchema>;

async function sendPushNotificationToDriver(
  driverId: string,
  orderId: string,
  pickupAddress: Record<string, unknown>
): Promise<void> {
  try {
    const driverDoc = await firestore.collection('users').doc(driverId).get();
    const driverData = driverDoc.data();

    const fcmTokens = driverData?.fcmTokens || [];

    if (fcmTokens.length === 0) {
      logger.warn('No FCM tokens for driver', { driverId });
      return;
    }

    const message: admin.messaging.MulticastMessage = {
      tokens: fcmTokens,
      notification: {
        title: 'New Delivery Assignment',
        body: `You have been assigned to order ${orderId}. Please review and accept.`,
      },
      data: {
        type: 'delivery_assignment',
        orderId,
        pickupAddress: JSON.stringify(pickupAddress),
        timeoutSeconds: '120',
        action: 'accept_delivery',
      },
    };

    const response = await admin.messaging().sendEachForMulticast(message);
    logger.info('Driver push notification sent', {
      driverId,
      successCount: response.successCount,
      failureCount: response.failureCount,
    });
  } catch (error) {
    logger.error('Failed to send push notification to driver', { error, driverId });
  }
}

async function createDriverAssignmentRecord(
  orderId: string,
  driverId: string,
  method: string
): Promise<void> {
  await firestore.collection('driverAssignments').add({
    orderId,
    driverId,
    method,
    status: 'pending',
    assignedAt: FieldValue.serverTimestamp(),
    acceptanceTimeout: 120,
    expiresAt: new Date(Date.now() + 120 * 1000),
  });
}

async function assignDriverManually(
  orderId: string,
  driverId: string,
  callerUid: string
): Promise<{ driverId: string; method: string }> {
  const driverDoc = await firestore.collection('users').doc(driverId).get();

  if (!driverDoc.exists) {
    throw new https.HttpsError('not-found', 'Driver not found');
  }

  const driverData = driverDoc.data();

  if (driverData?.role !== 'driver') {
    throw new https.HttpsError('invalid-argument', 'Specified user is not a driver');
  }

  if (!driverData?.isAvailable) {
    throw new https.HttpsError('failed-precondition', 'Driver is not available');
  }

  const orderDoc = await firestore.collection('orders').doc(orderId).get();

  if (!orderDoc.exists) {
    throw new https.HttpsError('not-found', 'Order not found');
  }

  const orderData = orderDoc.data()!;

  await firestore.collection('orders').doc(orderId).update({
    assignedDriver: driverId,
    dispatchMethod: 'manual',
    dispatchTimestamp: FieldValue.serverTimestamp(),
    assignedBy: callerUid,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await createDriverAssignmentRecord(orderId, driverId, 'manual');

  await sendPushNotificationToDriver(driverId, orderId, orderData.pickupAddress || {});

  logger.info('Driver manually assigned', { orderId, driverId, assignedBy: callerUid });

  return { driverId, method: 'manual' };
}

async function assignDriverAuto(
  orderId: string,
  options: { maxRadiusKm?: number; vehicleType?: string; priority?: string },
  callerUid: string
): Promise<{ driverId: string | null; method: string }> {
  const orderDoc = await firestore.collection('orders').doc(orderId).get();

  if (!orderDoc.exists) {
    throw new https.HttpsError('not-found', 'Order not found');
  }

  const orderData = orderDoc.data()!;

  const pickupAddress = orderData.pickupAddress || orderData.deliveryAddress;
  const deliveryAddress = orderData.deliveryAddress;

  const pickupLat = pickupAddress?.coordinates?.lat || -26.2041;
  const pickupLng = pickupAddress?.coordinates?.lng || 28.0473;
  const deliveryLat = deliveryAddress?.coordinates?.lat || -26.2041;
  const deliveryLng = deliveryAddress?.coordinates?.lng || 28.0473;

  const dispatchResult = await dispatchDriver({
    orderId,
    pickupLat,
    pickupLng,
    deliveryLat,
    deliveryLng,
    maxRadiusKm: options.maxRadiusKm || 5,
    vehicleType: options.vehicleType as DispatchConfig['vehicleType'],
    priority: options.priority as DispatchConfig['priority'] || 'fairness',
  });

  if (dispatchResult.driverId) {
    await createDriverAssignmentRecord(orderId, dispatchResult.driverId, 'auto');

    await sendPushNotificationToDriver(
      dispatchResult.driverId,
      orderId,
      pickupAddress || {}
    );
  }

  logger.info('Auto dispatch completed', {
    orderId,
    result: dispatchResult,
    triggeredBy: callerUid,
  });

  return {
    driverId: dispatchResult.driverId,
    method: dispatchResult.driverId ? 'auto' : dispatchResult.method,
  };
}

export const assignDriver = https.onCall(async (data, context) => {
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
        'Only admins and merchants can assign drivers'
      );
    }

    const input = AssignDriverSchema.parse(data);
    const { orderId, driverId, method } = input;

    if (method === 'manual' && !driverId) {
      throw new https.HttpsError(
        'invalid-argument',
        'driverId is required for manual assignment'
      );
    }

    let result: { driverId: string | null; method: string };

    if (method === 'manual' && driverId) {
      result = await assignDriverManually(orderId, driverId, callerUid);
    } else {
      result = await assignDriverAuto(orderId, input, callerUid);
    }

    return {
      success: true,
      orderId,
      driverId: result.driverId,
      method: result.method,
      message: result.driverId
        ? `Driver ${result.driverId} assigned to order ${orderId}`
        : 'No driver available. Order queued for partner courier dispatch.',
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error assigning driver', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while assigning a driver');
  }
});
