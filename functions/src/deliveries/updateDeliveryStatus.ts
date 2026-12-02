import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const UpdateDeliveryStatusSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum(['picked_up', 'in_transit', 'delivered', 'failed']),
  notes: z.string().max(500).optional(),
  location: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string().optional(),
  }).optional(),
  photos: z.array(z.string().url()).max(5).optional(),
  recipientName: z.string().optional(),
  proofOfDelivery: z.string().url().optional(),
});

type UpdateDeliveryStatusInput = z.infer<typeof UpdateDeliveryStatusSchema>;

async function sendCustomerNotification(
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

    const notifications: Record<string, { title: string; body: string }> = {
      picked_up: {
        title: 'Order Picked Up',
        body: 'Your order has been picked up and is on its way!',
      },
      in_transit: {
        title: 'Order In Transit',
        body: 'Your order is on its way to you. Track it live!',
      },
      delivered: {
        title: 'Order Delivered',
        body: 'Your order has been delivered. Enjoy!',
      },
      failed: {
        title: 'Delivery Failed',
        body: notes || 'Unfortunately, we could not complete your delivery. We will follow up shortly.',
      },
    };

    const notif = notifications[status] || {
      title: 'Delivery Update',
      body: `Delivery status for order ${orderId}: ${status}`,
    };

    const message: admin.messaging.MulticastMessage = {
      tokens: fcmTokens,
      notification: notif,
      data: {
        type: 'delivery_update',
        orderId,
        status,
        sound: 'default',
      },
    };

    await admin.messaging().sendEachForMulticast(message);
    logger.info('Customer notified of delivery update', { customerUid, orderId, status });
  } catch (error) {
    logger.error('Failed to notify customer', { error, customerUid, orderId });
  }
}

async function createSupportTicket(
  orderId: string,
  driverId: string,
  reason: string
): Promise<string> {
  const ticketRef = await firestore.collection('supportTickets').add({
    orderId,
    driverId,
    type: 'delivery_failed',
    status: 'open',
    priority: 'high',
    reason,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  logger.warn('Support ticket created for failed delivery', {
    orderId,
    driverId,
    ticketId: ticketRef.id,
    reason,
  });

  return ticketRef.id;
}

async function notifyAdminOfFailedDelivery(
  orderId: string,
  driverId: string,
  reason: string
): Promise<void> {
  try {
    const adminsSnapshot = await firestore
      .collection('users')
      .where('role', '==', 'admin')
      .get();

    const fcmTokens: string[] = [];
    adminsSnapshot.forEach((doc) => {
      const tokens = doc.data().fcmTokens || [];
      fcmTokens.push(...tokens);
    });

    if (fcmTokens.length > 0) {
      const message: admin.messaging.MulticastMessage = {
        tokens: fcmTokens,
        notification: {
          title: 'Delivery Failed - Action Required',
          body: `Order ${orderId} delivery failed by driver ${driverId}. ${reason}`,
        },
        data: {
          type: 'delivery_failed_admin',
          orderId,
          driverId,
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
          event: 'delivery.failed',
          payload: { orderId, driverId, reason },
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Content-Type': 'application/json' }, timeout: 5000 }
      );
    }
  } catch (error) {
    logger.error('Failed to notify admin of failed delivery', { error, orderId });
  }
}

async function updateDriverEarnings(
  driverId: string,
  deliveryFee: number
): Promise<void> {
  try {
    const earningsShare = Math.round(deliveryFee * 0.8 * 100) / 100;

    await firestore.collection('users').doc(driverId).update({
      'stats.totalDeliveries': FieldValue.increment(1),
      'stats.totalEarnings': FieldValue.increment(earningsShare),
      earningsBalance: FieldValue.increment(earningsShare),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await firestore.collection('earnings').add({
      driverId,
      amount: earningsShare,
      type: 'delivery',
      status: 'completed',
      createdAt: FieldValue.serverTimestamp(),
    });

    logger.info('Driver earnings updated', { driverId, earningsShare, deliveryFee });
  } catch (error) {
    logger.error('Failed to update driver earnings', { error, driverId });
  }
}

async function triggerInvoiceGeneration(orderId: string): Promise<void> {
  try {
    const n8nDoc = await firestore.collection('config').doc('n8n').get();
    const n8nConfig = n8nDoc.data();

    if (n8nConfig?.webhookUrl) {
      await axios.post(
        n8nConfig.webhookUrl,
        {
          event: 'order.delivered',
          payload: { orderId },
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Content-Type': 'application/json' }, timeout: 5000 }
      );

      logger.info('Invoice generation triggered via n8n', { orderId });
    } else {
      await firestore.collection('invoices').doc(orderId).set({
        orderId,
        status: 'pending_generation',
        createdAt: FieldValue.serverTimestamp(),
      });
    }
  } catch (error) {
    logger.error('Failed to trigger invoice generation', { error, orderId });
  }
}

export const updateDeliveryStatus = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const callerDoc = await firestore.collection('users').doc(callerUid).get();
    const callerData = callerDoc.data();

    if (!callerData || callerData.role !== 'driver') {
      throw new https.HttpsError(
        'permission-denied',
        'Only drivers can update delivery status'
      );
    }

    const input = UpdateDeliveryStatusSchema.parse(data);

    const orderDoc = await firestore.collection('orders').doc(input.orderId).get();

    if (!orderDoc.exists) {
      throw new https.HttpsError('not-found', 'Order not found');
    }

    const orderData = orderDoc.data()!;

    if (orderData.assignedDriver !== callerUid) {
      throw new https.HttpsError(
        'permission-denied',
        'You are not the assigned driver for this order'
      );
    }

    const updateFields: Record<string, unknown> = {
      deliveryStatus: input.status,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: input.status,
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: callerUid,
        notes: input.notes || null,
        location: input.location || null,
      }),
    };

    if (input.location) {
      updateFields.lastLocation = input.location;
    }

    switch (input.status) {
      case 'picked_up':
        updateFields.pickedUpAt = FieldValue.serverTimestamp();
        updateFields.status = 'picked_up';
        break;

      case 'in_transit':
        updateFields.status = 'in_transit';
        break;

      case 'delivered':
        updateFields.deliveredAt = FieldValue.serverTimestamp();
        updateFields.status = 'delivered';
        updateFields.paymentStatus = 'completed';
        updateFields.recipientName = input.recipientName || null;
        updateFields.proofOfDelivery = input.proofOfDelivery || null;
        updateFields.deliveryPhotos = input.photos || [];
        break;

      case 'failed':
        updateFields.failedAt = FieldValue.serverTimestamp();
        updateFields.status = 'failed';
        updateFields.failureNotes = input.notes || 'No reason provided';
        updateFields.failurePhotos = input.photos || [];
        break;
    }

    await firestore.collection('orders').doc(input.orderId).update(updateFields);

    await sendCustomerNotification(orderData.uid, input.orderId, input.status, input.notes);

    const trackingEvent: Record<string, unknown> = {
      orderId: input.orderId,
      status: input.status,
      timestamp: FieldValue.serverTimestamp(),
      location: input.location || null,
      notes: input.notes || null,
      updatedBy: callerUid,
      source: 'driver',
    };

    await firestore.collection('trackingEvents').add(trackingEvent);

    if (input.status === 'delivered') {
      const deliveryFee = orderData.deliveryFee || 0;
      await updateDriverEarnings(callerUid, deliveryFee);

      await triggerInvoiceGeneration(input.orderId);
    }

    if (input.status === 'failed') {
      const ticketId = await createSupportTicket(
        input.orderId,
        callerUid,
        input.notes || 'No reason provided'
      );

      await notifyAdminOfFailedDelivery(
        input.orderId,
        callerUid,
        input.notes || 'No reason provided'
      );

      return {
        success: true,
        orderId: input.orderId,
        status: input.status,
        supportTicketId: ticketId,
      };
    }

    logger.info('Delivery status updated successfully', {
      orderId: input.orderId,
      status: input.status,
      driverId: callerUid,
    });

    return {
      success: true,
      orderId: input.orderId,
      status: input.status,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error updating delivery status', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred');
  }
});
