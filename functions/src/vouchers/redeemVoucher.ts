import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const RedeemVoucherSchema = z.object({
  voucherCode: z.string().min(1).max(50),
  orderId: z.string().min(1),
});

type RedeemVoucherInput = z.infer<typeof RedeemVoucherSchema>;

interface VoucherData {
  id: string;
  code: string;
  amount: number;
  remainingAmount: number;
  recipientEmail?: string;
  redeemed: boolean;
  redeemedAt?: admin.firestore.Timestamp | null;
  redeemedOrderId?: string | null;
  expiresAt: admin.firestore.Timestamp;
  senderUid: string;
}

export const redeemVoucher = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const uid = context.auth.uid;

  try {
    const input = RedeemVoucherSchema.parse(data);

    const userDoc = await firestore.collection('users').doc(uid).get();
    const userData = userDoc.data();

    if (!userData) {
      throw new https.HttpsError('not-found', 'User not found');
    }

    const snapshot = await firestore
      .collection('vouchers')
      .where('code', '==', input.voucherCode.toUpperCase())
      .limit(1)
      .get();

    if (snapshot.empty) {
      throw new https.HttpsError('not-found', 'Voucher not found');
    }

    const voucherDoc = snapshot.docs[0];
    const voucher = voucherDoc.data() as VoucherData;

    if (voucher.redeemed) {
      throw new https.HttpsError(
        'already-exists',
        `Voucher ${input.voucherCode} has already been redeemed on order ${voucher.redeemedOrderId}`
      );
    }

    if (voucher.expiresAt.toDate() < new Date()) {
      throw new https.HttpsError(
        'failed-precondition',
        `Voucher ${input.voucherCode} has expired`
      );
    }

    if (voucher.recipientEmail && userData.email !== voucher.recipientEmail) {
      throw new https.HttpsError(
        'permission-denied',
        'This voucher is not assigned to your account'
      );
    }

    const orderDoc = await firestore.collection('orders').doc(input.orderId).get();

    if (!orderDoc.exists) {
      throw new https.HttpsError('not-found', 'Order not found');
    }

    const orderData = orderDoc.data()!;

    if (orderData.uid !== uid) {
      throw new https.HttpsError(
        'permission-denied',
        'You can only redeem vouchers on your own orders'
      );
    }

    if (orderData.status !== 'pending_payment') {
      throw new https.HttpsError(
        'failed-precondition',
        'Vouchers can only be applied to orders with pending payment status'
      );
    }

    const voucherAmount = voucher.remainingAmount || voucher.amount;
    const currentTotal = orderData.total || 0;
    const newTotal = Math.max(0, Math.round((currentTotal - voucherAmount) * 100) / 100);

    const batch = firestore.batch();

    const voucherRef = firestore.collection('vouchers').doc(voucherDoc.id);
    batch.update(voucherRef, {
      redeemed: true,
      redeemedAt: FieldValue.serverTimestamp(),
      redeemedOrderId: input.orderId,
      redeemedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const orderRef = firestore.collection('orders').doc(input.orderId);
    batch.update(orderRef, {
      voucherCode: input.voucherCode.toUpperCase(),
      appliedVoucherId: voucherDoc.id,
      voucherAmount: voucherAmount,
      discount: FieldValue.increment(voucherAmount),
      total: newTotal,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: 'voucher_applied',
        timestamp: FieldValue.serverTimestamp(),
        updatedBy: uid,
        notes: `Voucher ${input.voucherCode} applied. Discount: ZAR ${voucherAmount.toFixed(2)}`,
      }),
    });

    await batch.commit();

    logger.info('Voucher redeemed successfully', {
      voucherCode: input.voucherCode,
      orderId: input.orderId,
      amount: voucherAmount,
      newTotal,
      redeemedBy: uid,
    });

    return {
      success: true,
      voucherCode: input.voucherCode,
      voucherAmount,
      previousTotal: currentTotal,
      newTotal,
      message: `Voucher ${input.voucherCode} applied: ZAR ${voucherAmount.toFixed(2)} discount`,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error redeeming voucher', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while redeeming the voucher');
  }
});
