import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const ProcessRefundSchema = z.object({
  orderId: z.string().min(1),
  amount: z.number().positive().optional(),
  reason: z.string().min(1).max(500),
  notifyCustomer: z.boolean().default(true),
});

type ProcessRefundInput = z.infer<typeof ProcessRefundSchema>;

interface PaymentProviderConfig {
  name: string;
  processRefund: (paymentDetails: Record<string, unknown>, amount: number, reason: string) => Promise<{ success: boolean; refundId: string }>;
}

async function getPaymentDetails(orderId: string): Promise<{
  provider: string;
  transactionId: string;
  amount: number;
  metadata: Record<string, unknown>;
}> {
  const orderDoc = await firestore.collection('orders').doc(orderId).get();

  if (!orderDoc.exists) {
    throw new https.HttpsError('not-found', `Order ${orderId} not found`);
  }

  const orderData = orderDoc.data()!;

  return {
    provider: orderData.paymentProvider || '',
    transactionId: orderData.pfPaymentId || orderData.ozowTransactionId || orderData.peachPaymentId || '',
    amount: orderData.total || 0,
    metadata: orderData.paymentMetadata || {},
  };
}

async function getPayfastConfig(): Promise<Record<string, unknown>> {
  const configDoc = await firestore.collection('config').doc('payfast').get();
  return configDoc.data() || {};
}

async function getOzowConfig(): Promise<Record<string, unknown>> {
  const configDoc = await firestore.collection('config').doc('ozow').get();
  return configDoc.data() || {};
}

async function getPeachConfig(): Promise<Record<string, unknown>> {
  const configDoc = await firestore.collection('config').doc('peach').get();
  return configDoc.data() || {};
}

async function notifyCustomer(
  uid: string,
  orderId: string,
  amount: number,
  reason: string
): Promise<void> {
  try {
    const userDoc = await firestore.collection('users').doc(uid).get();
    const userData = userDoc.data();
    const fcmTokens = userData?.fcmTokens || [];

    if (fcmTokens.length > 0) {
      const message: admin.messaging.MulticastMessage = {
        tokens: fcmTokens,
        notification: {
          title: 'Refund Processed',
          body: `Your refund of ZAR ${amount.toFixed(2)} for order ${orderId} has been processed. Reason: ${reason}`,
        },
        data: {
          orderId,
          type: 'refund',
          amount: amount.toString(),
        },
      };

      await admin.messaging().sendEachForMulticast(message);
    }
  } catch (error) {
    logger.error('Failed to notify customer of refund', { error, uid, orderId });
  }
}

async function notifyMerchant(
  merchantId: string,
  orderId: string,
  amount: number,
  reason: string
): Promise<void> {
  try {
    const merchantDoc = await firestore.collection('users').doc(merchantId).get();
    const merchantData = merchantDoc.data();
    const fcmTokens = merchantData?.fcmTokens || [];

    if (fcmTokens.length > 0) {
      const message: admin.messaging.MulticastMessage = {
        tokens: fcmTokens,
        notification: {
          title: 'Refund Issued',
          body: `A refund of ZAR ${amount.toFixed(2)} has been processed for order ${orderId}. Reason: ${reason}`,
        },
        data: {
          orderId,
          type: 'refund_merchant_notification',
          amount: amount.toString(),
        },
      };

      await admin.messaging().sendEachForMulticast(message);
    }
  } catch (error) {
    logger.error('Failed to notify merchant of refund', { error, merchantId, orderId });
  }
}

export const processRefund = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const callerDoc = await firestore.collection('users').doc(callerUid).get();
    const callerData = callerDoc.data();

    if (!callerData || callerData.role !== 'admin') {
      throw new https.HttpsError(
        'permission-denied',
        'Only admins can process refunds'
      );
    }

    const input = ProcessRefundSchema.parse(data);
    const paymentDetails = await getPaymentDetails(input.orderId);

    if (!paymentDetails.provider || !paymentDetails.transactionId) {
      throw new https.HttpsError(
        'failed-precondition',
        'No payment information found for this order'
      );
    }

    const refundAmount = input.amount || paymentDetails.amount;

    if (refundAmount > paymentDetails.amount) {
      throw new https.HttpsError(
        'invalid-argument',
        `Refund amount (${refundAmount}) cannot exceed the original payment (${paymentDetails.amount})`
      );
    }

    const orderDoc = await firestore.collection('orders').doc(input.orderId).get();
    const orderData = orderDoc.data()!;

    const providerConfigs: Record<string, PaymentProviderConfig> = {
      payfast: {
        name: 'PayFast',
        processRefund: async (paymentMeta, amount, reason) => {
          const pfConfig = await getPayfastConfig();
          const response = await axios.post(
            (pfConfig.sandboxMode
              ? 'https://sandbox.payfast.co.za'
              : 'https://www.payfast.co.za') + '/eng/process/refund',
            {
              merchant_id: pfConfig.merchantId,
              merchant_key: pfConfig.merchantKey,
              payment_id: paymentMeta.transactionId,
              amount: amount.toFixed(2),
              reason,
            },
            {
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              timeout: 15000,
            }
          );

          return {
            success: response.status === 200,
            refundId: response.data?.refund_id || `PF-REF-${Date.now()}`,
          };
        },
      },
      ozow: {
        name: 'Ozow',
        processRefund: async (paymentMeta, amount, reason) => {
          const ozConfig = await getOzowConfig();
          const response = await axios.post(
            'https://api.ozow.com/v1/refund',
            {
              transactionId: paymentMeta.transactionId,
              amount: amount.toFixed(2),
              reason,
            },
            {
              headers: {
                'Content-Type': 'application/json',
                'Api-Key': ozConfig.apiKey as string,
              },
              timeout: 15000,
            }
          );

          return {
            success: response.status === 200,
            refundId: response.data?.refundId || `OZ-REF-${Date.now()}`,
          };
        },
      },
      peach: {
        name: 'Peach Payments',
        processRefund: async (paymentMeta, amount, reason) => {
          const pConfig = await getPeachConfig();
          const response = await axios.post(
            `https://api.peachpayments.com/v1/transaction/${paymentMeta.transactionId}/refund`,
            {
              amount: amount * 100,
              currency: 'ZAR',
              reason,
            },
            {
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${pConfig.bearerToken}`,
              },
              timeout: 15000,
            }
          );

          return {
            success: response.status === 200 || response.status === 201,
            refundId: response.data?.id || `PP-REF-${Date.now()}`,
          };
        },
      },
    };

    const provider = providerConfigs[paymentDetails.provider];

    if (!provider) {
      throw new https.HttpsError(
        'failed-precondition',
        `Unsupported payment provider: ${paymentDetails.provider}`
      );
    }

    const refundResult = await provider.processRefund(
      { ...paymentDetails, transactionId: paymentDetails.transactionId },
      refundAmount,
      input.reason
    );

    const batch = firestore.batch();

    const orderRef = firestore.collection('orders').doc(input.orderId);
    batch.update(orderRef, {
      paymentStatus: 'refunded',
      refundAmount,
      refundReason: input.reason,
      refundedAt: FieldValue.serverTimestamp(),
      refundId: refundResult.refundId,
      status: 'cancelled',
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: 'refunded',
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: callerUid,
        notes: `Refund processed: ZAR ${refundAmount.toFixed(2)}. Reason: ${input.reason}`,
      }),
    });

    const refundRef = firestore.collection('refunds').doc();
    batch.set(refundRef, {
      orderId: input.orderId,
      uid: orderData.uid,
      merchantId: orderData.merchantId,
      amount: refundAmount,
      originalAmount: paymentDetails.amount,
      reason: input.reason,
      provider: paymentDetails.provider,
      providerRefundId: refundResult.refundId,
      status: 'completed',
      processedBy: callerUid,
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    logger.info('Refund processed successfully', {
      orderId: input.orderId,
      amount: refundAmount,
      provider: paymentDetails.provider,
      refundId: refundResult.refundId,
      processedBy: callerUid,
    });

    await notifyCustomer(
      orderData.uid,
      input.orderId,
      refundAmount,
      input.reason
    );

    if (orderData.merchantId) {
      await notifyMerchant(
        orderData.merchantId,
        input.orderId,
        refundAmount,
        input.reason
      );
    }

    return {
      success: true,
      refundId: refundResult.refundId,
      amount: refundAmount,
      provider: paymentDetails.provider,
      message: `Refund of ZAR ${refundAmount.toFixed(2)} processed successfully`,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error processing refund', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while processing the refund');
  }
});
