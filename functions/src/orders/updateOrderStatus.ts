import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  pending_payment: ['paid', 'cancelled'],
  paid: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['picked_up', 'cancelled'],
  picked_up: ['in_transit'],
  in_transit: ['delivered', 'failed'],
  delivered: [],
  failed: [],
  cancelled: [],
};

const UpdateOrderStatusSchema = z.object({
  orderId: z.string().min(1),
  status: z.string().min(1),
  notes: z.string().max(500).optional(),
});

type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusSchema>;

const ALLOWED_ROLES = ['merchant', 'driver', 'admin'];

function getAllowedTargetStatuses(currentRole: string): string[] {
  switch (currentRole) {
    case 'merchant':
      return ['confirmed', 'preparing', 'ready_for_pickup', 'cancelled'];
    case 'driver':
      return ['picked_up', 'in_transit', 'delivered', 'failed'];
    case 'admin':
      return ['paid', 'confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'in_transit', 'delivered', 'failed', 'cancelled'];
    default:
      return [];
  }
}

async function sendFcmNotification(
  userId: string,
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<void> {
  try {
    const userDoc = await firestore.collection('users').doc(userId).get();
    const userData = userDoc.data();

    const fcmTokens = userData?.fcmTokens || [];

    if (fcmTokens.length === 0) {
      logger.warn('No FCM tokens found for user', { userId });
      return;
    }

    const message: admin.messaging.MulticastMessage = {
      tokens: fcmTokens,
      notification: { title, body },
      data: data || {},
    };

    const response = await admin.messaging().sendEachForMulticast(message);
    logger.info('FCM notification sent', { userId, successCount: response.successCount });
  } catch (error) {
    logger.error('Failed to send FCM notification', { error, userId });
  }
}

async function getOrderWithVerification(orderId: string): Promise<
  admin.firestore.DocumentSnapshot
> {
  const orderDoc = await firestore.collection('orders').doc(orderId).get();

  if (!orderDoc.exists) {
    throw new https.HttpsError('not-found', `Order ${orderId} not found`);
  }

  return orderDoc;
}

async function updateMerchantStats(merchantId: string): Promise<void> {
  try {
    const ordersSnapshot = await firestore
      .collection('orders')
      .where('merchantId', '==', merchantId)
      .get();

    const totalOrders = ordersSnapshot.size;
    const completedOrders = ordersSnapshot.docs.filter(
      (doc) => doc.data().status === 'delivered'
    ).length;
    const totalRevenue = ordersSnapshot.docs.reduce(
      (sum, doc) => sum + (doc.data().total || 0),
      0
    );

    await firestore.collection('users').doc(merchantId).update({
      'stats.totalOrders': totalOrders,
      'stats.completedOrders': completedOrders,
      'stats.totalRevenue': totalRevenue,
      updatedAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.error('Error updating merchant stats', { error, merchantId });
  }
}

async function updateDriverStats(driverId: string, deliveryFee: number): Promise<void> {
  try {
    await firestore.collection('users').doc(driverId).update({
      'stats.totalDeliveries': FieldValue.increment(1),
      earningsBalance: FieldValue.increment(deliveryFee * 0.8),
      updatedAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.error('Error updating driver stats', { error, driverId });
  }
}

async function triggerInvoiceGeneration(orderId: string): Promise<void> {
  try {
    const configDoc = await firestore.collection('config').doc('n8n').get();
    const config = configDoc.data();

    if (config?.webhookUrl) {
      await axios.post(
        config.webhookUrl,
        {
          event: 'order.delivered',
          payload: { orderId },
          timestamp: new Date().toISOString(),
        },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 5000,
        }
      );
    }
  } catch (error) {
    logger.error('Error triggering invoice generation', { error, orderId });
  }
}

function buildFcmPayload(
  status: string,
  orderId: string,
  notes?: string
): { title: string; body: string; data: Record<string, string> } {
  const baseData = { orderId, status: status };

  switch (status) {
    case 'paid':
      return { title: 'Payment Received', body: `Payment for order ${orderId} has been confirmed.`, data: baseData };
    case 'confirmed':
      return { title: 'Order Confirmed', body: `Your order ${orderId} has been confirmed by the merchant.`, data: baseData };
    case 'preparing':
      return { title: 'Order Being Prepared', body: `Your order ${orderId} is now being prepared.`, data: baseData };
    case 'ready_for_pickup':
      return { title: 'Ready for Pickup', body: `Order ${orderId} is ready for pickup.`, data: baseData };
    case 'picked_up':
      return { title: 'Order Picked Up', body: `Your order ${orderId} has been picked up and is on the way.`, data: baseData };
    case 'in_transit':
      return { title: 'Order In Transit', body: `Your order ${orderId} is on its way to you.`, data: baseData };
    case 'delivered':
      return { title: 'Order Delivered', body: `Your order ${orderId} has been delivered! Enjoy!`, data: baseData };
    case 'failed':
      return { title: 'Delivery Failed', body: `Delivery for order ${orderId} has failed. ${notes || 'We will follow up shortly.'}`, data: baseData };
    case 'cancelled':
      return { title: 'Order Cancelled', body: `Order ${orderId} has been cancelled.`, data: baseData };
    default:
      return { title: 'Order Update', body: `Order ${orderId} status updated to ${status}.`, data: baseData };
  }
}

export const updateOrderStatus = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const input = UpdateOrderStatusSchema.parse(data);

    const callerDoc = await firestore.collection('users').doc(callerUid).get();
    const callerData = callerDoc.data();

    if (!callerData || !ALLOWED_ROLES.includes(callerData.role)) {
      throw new https.HttpsError(
        'permission-denied',
        'You do not have permission to update order status'
      );
    }

    const orderDoc = await getOrderWithVerification(input.orderId);
    const orderData = orderDoc.data()!;

    const allowedTargetStatuses = getAllowedTargetStatuses(callerData.role);

    if (!allowedTargetStatuses.includes(input.status)) {
      throw new https.HttpsError(
        'permission-denied',
        `Role ${callerData.role} cannot set status to ${input.status}. Allowed: ${allowedTargetStatuses.join(', ')}`
      );
    }

    const currentStatus = orderData.status;
    const validTransitions = ALLOWED_TRANSITIONS[currentStatus] || [];

    if (!validTransitions.includes(input.status)) {
      throw new https.HttpsError(
        'failed-precondition',
        `Cannot transition from ${currentStatus} to ${input.status}. Allowed transitions: ${validTransitions.join(', ')}`
      );
    }

    if (callerData.role === 'driver' && orderData.assignedDriver !== callerUid) {
      throw new https.HttpsError(
        'permission-denied',
        'You are not the assigned driver for this order'
      );
    }

    const updateFields: Record<string, unknown> = {
      status: input.status,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: input.status,
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: callerUid,
        notes: input.notes || null,
      }),
    };

    switch (input.status) {
      case 'paid':
        updateFields.paymentStatus = 'completed';
        updateFields.paidAt = FieldValue.serverTimestamp();
        break;
      case 'picked_up':
        updateFields.deliveryStatus = 'picked_up';
        updateFields.pickedUpAt = FieldValue.serverTimestamp();
        break;
      case 'in_transit':
        updateFields.deliveryStatus = 'in_transit';
        break;
      case 'delivered':
        updateFields.deliveryStatus = 'delivered';
        updateFields.deliveredAt = FieldValue.serverTimestamp();
        break;
      case 'failed':
        updateFields.deliveryStatus = 'failed';
        break;
      case 'cancelled':
        updateFields.paymentStatus = 'cancelled';
        updateFields.cancelledAt = FieldValue.serverTimestamp();
        updateFields.cancellationReason = input.notes || null;
        break;
    }

    await firestore.collection('orders').doc(input.orderId).update(updateFields);

    logger.info('Order status updated', {
      orderId: input.orderId,
      from: currentStatus,
      to: input.status,
      updatedBy: callerUid,
    });

    const fcmPayload = buildFcmPayload(input.status, input.orderId, input.notes);
    await sendFcmNotification(orderData.uid, fcmPayload.title, fcmPayload.body, fcmPayload.data);

    if (orderData.merchantId && orderData.merchantId !== orderData.uid) {
      await sendFcmNotification(
        orderData.merchantId,
        fcmPayload.title,
        `Order ${input.orderId}: ${fcmPayload.body}`,
        fcmPayload.data
      );
    }

    if (input.status === 'delivered') {
      await updateMerchantStats(orderData.merchantId);

      if (orderData.assignedDriver) {
        await updateDriverStats(orderData.assignedDriver, orderData.deliveryFee || 0);
      }

      await triggerInvoiceGeneration(input.orderId);
    }

    return {
      success: true,
      orderId: input.orderId,
      status: input.status,
      previousStatus: currentStatus,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error updating order status', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred');
  }
});
