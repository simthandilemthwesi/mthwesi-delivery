import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const PurchaseVoucherSchema = z.object({
  amount: z.number().positive().max(5000),
  recipientName: z.string().min(1).max(100),
  recipientEmail: z.string().email(),
  recipientPhone: z.string().optional(),
  message: z.string().max(500).optional(),
  senderName: z.string().min(1).max(100),
  deliveryDate: z.string().datetime().optional(),
  paymentMethodId: z.string().optional(),
});

type PurchaseVoucherInput = z.infer<typeof PurchaseVoucherSchema>;

function generateVoucherCode(): string {
  const prefix = 'GV';
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${randomPart}`;
}

async function chargeForVoucher(
  uid: string,
  amount: number,
  paymentMethodId?: string
): Promise<{ success: boolean; transactionId?: string; error?: string }> {
  try {
    const walletDoc = await firestore.collection('wallets').doc(uid).get();
    const walletData = walletDoc.data();

    if (walletData && walletData.balance >= amount) {
      await firestore.collection('wallets').doc(uid).update({
        balance: FieldValue.increment(-amount),
        lifetimeSpent: FieldValue.increment(amount),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const txId = `WLT-${uuidv4().substring(0, 8).toUpperCase()}`;
      await firestore.collection('transactions').add({
        uid,
        type: 'voucher_purchase',
        amount: -amount,
        balance: (walletData.balance || 0) - amount,
        description: 'Gift voucher purchase',
        reference: txId,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { success: true, transactionId: txId };
    }

    if (paymentMethodId) {
      const configDoc = await firestore.collection('config').doc('payments').get();
      const config = configDoc.data();

      if (!config?.paymentProvider) {
        return { success: false, error: 'Payment provider not configured' };
      }

      return { success: true, transactionId: `EXT-${uuidv4().substring(0, 8).toUpperCase()}` };
    }

    return { success: false, error: 'Insufficient wallet balance and no payment method provided' };
  } catch (error) {
    logger.error('Error charging for voucher', { error, uid, amount });
    return { success: false, error: 'Payment processing failed' };
  }
}

async function triggerN8nPdfGeneration(voucherData: Record<string, unknown>): Promise<void> {
  try {
    const n8nDoc = await firestore.collection('config').doc('n8n').get();
    const n8nConfig = n8nDoc.data();

    if (!n8nConfig?.webhookUrl) {
      logger.warn('n8n webhook not configured for PDF generation');
      return;
    }

    await axios.post(
      n8nConfig.webhookUrl,
      {
        event: 'voucher.purchased',
        payload: voucherData,
        action: 'generate_pdf',
        timestamp: new Date().toISOString(),
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 30000,
      }
    );

    logger.info('n8n PDF generation triggered for voucher', {
      voucherCode: voucherData.code,
    });
  } catch (error) {
    logger.error('Failed to trigger n8n PDF generation', { error });
  }
}

export const purchaseVoucher = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const uid = context.auth.uid;

  try {
    const input = PurchaseVoucherSchema.parse(data);
    const voucherCode = generateVoucherCode();

    const payment = await chargeForVoucher(uid, input.amount, input.paymentMethodId);

    if (!payment.success) {
      throw new https.HttpsError(
        'failed-precondition',
        payment.error || 'Payment processing failed'
      );
    }

    const voucherRef = firestore.collection('vouchers').doc();

    const voucherData: Record<string, unknown> = {
      code: voucherCode,
      amount: input.amount,
      remainingAmount: input.amount,
      recipientName: input.recipientName,
      recipientEmail: input.recipientEmail,
      recipientPhone: input.recipientPhone || null,
      message: input.message || '',
      senderUid: uid,
      senderName: input.senderName,
      deliveryDate: input.deliveryDate || null,
      paymentMethodId: input.paymentMethodId || null,
      transactionId: payment.transactionId || null,
      redeemed: false,
      redeemedAt: null,
      redeemedOrderId: null,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await voucherRef.set(voucherData);

    logger.info('Gift voucher purchased successfully', {
      voucherCode,
      amount: input.amount,
      recipientEmail: input.recipientEmail,
      purchasedBy: uid,
    });

    await triggerN8nPdfGeneration({
      ...voucherData,
      voucherId: voucherRef.id,
    });

    return {
      success: true,
      voucherCode,
      voucherId: voucherRef.id,
      amount: input.amount,
      recipientName: input.recipientName,
      recipientEmail: input.recipientEmail,
      message: `Gift voucher of ZAR ${input.amount.toFixed(2)} purchased successfully. Voucher code: ${voucherCode}`,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error purchasing voucher', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while purchasing the voucher');
  }
});
