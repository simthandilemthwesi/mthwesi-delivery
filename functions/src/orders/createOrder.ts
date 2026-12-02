import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import { v4 as uuidv4 } from 'uuid';
import { format } from 'date-fns';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const CartItemSchema = z.object({
  productId: z.string(),
  merchantId: z.string(),
  name: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().positive(),
  options: z.record(z.unknown()).optional(),
});

const AddressSchema = z.object({
  street: z.string().min(1),
  suburb: z.string().min(1),
  city: z.string().min(1),
  province: z.string().min(1),
  postalCode: z.string().min(4),
  coordinates: z.object({
    lat: z.number(),
    lng: z.number(),
  }).optional(),
  instructions: z.string().optional(),
});

const CreateOrderSchema = z.object({
  items: z.array(CartItemSchema).min(1),
  deliveryAddress: AddressSchema,
  pickupAddress: AddressSchema.optional(),
  paymentMethod: z.enum(['payfast', 'ozow', 'peach', 'wallet', 'cod']),
  couponCode: z.string().optional(),
  voucherCode: z.string().optional(),
  notes: z.string().max(500).optional(),
  scheduledTime: z.string().datetime().optional(),
});

type CreateOrderInput = z.infer<typeof CreateOrderSchema>;

const MERCHANT_TAX_RATE = 0.15;
const SERVICE_FEE_RATE = 0.05;
const DELIVERY_FEE_BASE = 35;
const DELIVERY_FEE_PER_KM = 12;

function generateOrderId(): string {
  const datePart = format(new Date(), 'yyyyMMdd');
  const randomPart = uuidv4().substring(0, 6).toUpperCase();
  return `ORD-${datePart}-${randomPart}`;
}

async function validateMerchantAvailability(
  merchantId: string
): Promise<{ available: boolean; reason?: string }> {
  try {
    const merchantDoc = await firestore.collection('users').doc(merchantId).get();
    if (!merchantDoc.exists) {
      return { available: false, reason: 'Merchant not found' };
    }

    const merchant = merchantDoc.data()!;

    if (!merchant.isActive) {
      return { available: false, reason: 'Merchant is currently inactive' };
    }

    if (merchant.operatingHours) {
      const now = new Date();
      const dayOfWeek = format(now, 'EEEE').toLowerCase();
      const currentTime = format(now, 'HH:mm');

      const todayHours = merchant.operatingHours[dayOfWeek];

      if (!todayHours) {
        return { available: false, reason: 'Merchant is closed today' };
      }

      const isWithinHours =
        todayHours.open &&
        todayHours.close &&
        currentTime >= todayHours.open &&
        currentTime <= todayHours.close;

      if (!isWithinHours) {
        return {
          available: false,
          reason: `Merchant operating hours: ${todayHours.open} - ${todayHours.close}`,
        };
      }
    }

    return { available: true };
  } catch (error) {
    logger.error('Error validating merchant availability', { error, merchantId });
    return { available: false, reason: 'Failed to validate merchant' };
  }
}

function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

async function calculateDeliveryFee(
  pickupLat: number,
  pickupLng: number,
  deliveryLat: number,
  deliveryLng: number
): Promise<number> {
  const distance = calculateDistance(pickupLat, pickupLng, deliveryLat, deliveryLng);
  const fee = DELIVERY_FEE_BASE + DELIVERY_FEE_PER_KM * Math.max(distance, 1);
  return Math.round(fee * 100) / 100;
}

async function calculateItemTotal(item: z.infer<typeof CartItemSchema>): Promise<{
  subtotal: number;
  tax: number;
  total: number;
}> {
  const subtotal = item.unitPrice * item.quantity;
  const tax = Math.round(subtotal * MERCHANT_TAX_RATE * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;

  return { subtotal, tax, total };
}

async function applyCoupon(
  couponCode: string,
  subtotal: number,
  merchantId: string
): Promise<{ discount: number; couponId: string } | null> {
  try {
    const couponsSnapshot = await firestore
      .collection('coupons')
      .where('code', '==', couponCode.toUpperCase())
      .where('isActive', '==', true)
      .limit(1)
      .get();

    if (couponsSnapshot.empty) {
      return null;
    }

    const couponDoc = couponsSnapshot.docs[0];
    const coupon = couponDoc.data();

    if (coupon.expiresAt && coupon.expiresAt.toDate() < new Date()) {
      return null;
    }

    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      return null;
    }

    if (coupon.minOrderValue && subtotal < coupon.minOrderValue) {
      return null;
    }

    if (coupon.applicableMerchants && !coupon.applicableMerchants.includes(merchantId)) {
      return null;
    }

    let discount = 0;

    if (coupon.discountType === 'percentage') {
      discount = Math.round((subtotal * coupon.discountValue) / 100 * 100) / 100;
      if (coupon.maxDiscount) {
        discount = Math.min(discount, coupon.maxDiscount);
      }
    } else if (coupon.discountType === 'fixed') {
      discount = coupon.discountValue;
    }

    await couponDoc.ref.update({
      usedCount: admin.firestore.FieldValue.increment(1),
      lastUsedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { discount, couponId: couponDoc.id };
  } catch (error) {
    logger.error('Error applying coupon', { error, couponCode });
    return null;
  }
}

async function applyVoucher(
  voucherCode: string,
  uid: string
): Promise<{ amount: number; voucherId: string } | null> {
  try {
    const vouchersSnapshot = await firestore
      .collection('vouchers')
      .where('code', '==', voucherCode.toUpperCase())
      .where('redeemed', '==', false)
      .limit(1)
      .get();

    if (vouchersSnapshot.empty) {
      return null;
    }

    const voucherDoc = vouchersSnapshot.docs[0];
    const voucher = voucherDoc.data();

    if (voucher.expiresAt && voucher.expiresAt.toDate() < new Date()) {
      return null;
    }

    if (voucher.recipientEmail) {
      const userDoc = await firestore.collection('users').doc(uid).get();
      const userData = userDoc.data();
      if (userData?.email !== voucher.recipientEmail) {
        return null;
      }
    }

    return { amount: voucher.amount, voucherId: voucherDoc.id };
  } catch (error) {
    logger.error('Error applying voucher', { error, voucherCode });
    return null;
  }
}

async function getPaymentRedirectUrl(
  paymentMethod: string,
  orderId: string,
  total: number
): Promise<string | null> {
  try {
    const paymentConfig = await firestore.collection('config').doc('payments').get();
    const config = paymentConfig.data();

    if (!config) return null;

    const baseUrl = config.baseUrl || 'https://api.mthwesidelivery.co.za';

    switch (paymentMethod) {
      case 'payfast':
        return `${baseUrl}/payment/payfast/initiate?orderId=${orderId}&amount=${total}`;
      case 'ozow':
        return `${baseUrl}/payment/ozow/initiate?orderId=${orderId}&amount=${total}`;
      case 'peach':
        return `${baseUrl}/payment/peach/initiate?orderId=${orderId}&amount=${total}`;
      default:
        return null;
    }
  } catch (error) {
    logger.error('Error generating payment redirect URL', { error, paymentMethod });
    return null;
  }
}

async function triggerN8nWebhook(
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    const configDoc = await firestore.collection('config').doc('n8n').get();
    const config = configDoc.data();

    if (!config?.webhookUrl) {
      logger.warn('n8n webhook URL not configured', { event });
      return;
    }

    await axios.post(
      config.webhookUrl,
      { event, payload, timestamp: new Date().toISOString() },
      {
        headers: {
          'Content-Type': 'application/json',
          'x-n8n-secret': config.secret || '',
        },
        timeout: 5000,
      }
    );

    logger.info('n8n webhook triggered successfully', { event });
  } catch (error) {
    logger.error('Failed to trigger n8n webhook', { error, event });
  }
}

export const createOrder = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError(
      'unauthenticated',
      'You must be logged in to create an order'
    );
  }

  const uid = context.auth.uid;

  try {
    const input = CreateOrderSchema.parse(data);

    const uniqueMerchantIds = [...new Set(input.items.map((item) => item.merchantId))];

    if (uniqueMerchantIds.length > 1) {
      throw new https.HttpsError(
        'invalid-argument',
        'Orders can only contain items from one merchant at a time'
      );
    }

    const merchantId = uniqueMerchantIds[0];
    const merchantAvailability = await validateMerchantAvailability(merchantId);

    if (!merchantAvailability.available) {
      throw new https.HttpsError(
        'failed-precondition',
        merchantAvailability.reason || 'Merchant is not available'
      );
    }

    const merchantDoc = await firestore.collection('users').doc(merchantId).get();
    const merchantData = merchantDoc.data();

    if (!merchantData) {
      throw new https.HttpsError('not-found', 'Merchant data not found');
    }

    let subtotal = 0;
    const calculatedItems: Array<Record<string, unknown>> = [];

    for (const item of input.items) {
      const calculated = await calculateItemTotal(item);
      subtotal += calculated.subtotal;

      calculatedItems.push({
        ...item,
        subtotal: calculated.subtotal,
        tax: calculated.tax,
        total: calculated.total,
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;

    let discount = 0;
    let appliedCouponId: string | null = null;
    let appliedVoucherId: string | null = null;

    if (input.couponCode) {
      const couponResult = await applyCoupon(input.couponCode, subtotal, merchantId);
      if (couponResult) {
        discount += couponResult.discount;
        appliedCouponId = couponResult.couponId;
      }
    }

    if (input.voucherCode) {
      const voucherResult = await applyVoucher(input.voucherCode, uid);
      if (voucherResult) {
        discount += voucherResult.amount;
        appliedVoucherId = voucherResult.voucherId;
      }
    }

    const merchantLat = merchantData.address?.coordinates?.lat || -26.2041;
    const merchantLng = merchantData.address?.coordinates?.lng || 28.0473;
    const deliveryLat = input.deliveryAddress.coordinates?.lat || -26.2041;
    const deliveryLng = input.deliveryAddress.coordinates?.lng || 28.0473;

    const deliveryFee = await calculateDeliveryFee(
      merchantLat,
      merchantLng,
      deliveryLat,
      deliveryLng
    );

    const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE * 100) / 100;
    const taxTotal = calculatedItems.reduce((sum, item) => sum + (item.tax as number), 0);
    const totalBeforeDiscount = Math.round((subtotal + deliveryFee + serviceFee) * 100) / 100;
    const total = Math.max(0, Math.round((totalBeforeDiscount - discount) * 100) / 100);

    const orderId = generateOrderId();

    const orderData: Record<string, unknown> = {
      orderId,
      uid,
      merchantId,
      items: calculatedItems,
      deliveryAddress: input.deliveryAddress,
      pickupAddress: input.pickupAddress || merchantData.address || null,
      paymentMethod: input.paymentMethod,
      subtotal,
      deliveryFee,
      serviceFee,
      tax: taxTotal,
      discount,
      total,
      couponCode: input.couponCode || null,
      appliedCouponId,
      voucherCode: input.voucherCode || null,
      appliedVoucherId,
      notes: input.notes || '',
      scheduledTime: input.scheduledTime || null,
      status: 'pending_payment',
      paymentStatus: 'pending',
      deliveryStatus: 'pending',
      merchantId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: [
        {
          status: 'pending_payment',
          timestamp: FieldValue.serverTimestamp(),
          updatedBy: uid,
        },
      ],
      trackingEvents: [],
    };

    await firestore.collection('orders').doc(orderId).set(orderData);

    logger.info('Order created successfully', { orderId, uid, total });

    await triggerN8nWebhook('order.created', {
      orderId,
      uid,
      merchantId,
      total,
      paymentMethod: input.paymentMethod,
    });

    const paymentRedirectUrl = await getPaymentRedirectUrl(
      input.paymentMethod,
      orderId,
      total
    );

    return {
      success: true,
      orderId,
      total,
      discount,
      deliveryFee,
      paymentRedirectUrl,
      message: 'Order created successfully',
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError(
        'invalid-argument',
        'Invalid input data',
        error.errors
      );
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error creating order', { error });
    throw new https.HttpsError(
      'internal',
      'An unexpected error occurred while creating the order'
    );
  }
});
