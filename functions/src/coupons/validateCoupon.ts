import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const ValidateCouponSchema = z.object({
  code: z.string().min(1).max(50),
  subtotal: z.number().positive(),
  merchantId: z.string().optional(),
  vertical: z.enum(['food', 'groceries', 'parcels', 'retail']).optional(),
});

type ValidateCouponInput = z.infer<typeof ValidateCouponSchema>;

interface CouponData {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number;
  usageLimit: number;
  usedCount: number;
  expiresAt: admin.firestore.Timestamp;
  isActive: boolean;
  applicableMerchants: string[];
  applicableVerticals: string[];
}

async function checkCloudflareCache(
  code: string
): Promise<CouponData | null> {
  try {
    const workerDoc = await firestore.collection('config').doc('cloudflare').get();
    const workerConfig = workerDoc.data();

    if (!workerConfig?.workerUrl) {
      return null;
    }

    const response = await axios.get(
      `${workerConfig.workerUrl}/coupon/${code}`,
      {
        headers: { 'x-secret': workerConfig.secret || '' },
        timeout: 3000,
      }
    );

    if (response.status === 200 && response.data?.coupon) {
      const cached = response.data.coupon;
      return {
        id: cached.id,
        code: cached.code,
        discountType: cached.discountType,
        discountValue: cached.discountValue,
        maxDiscount: cached.maxDiscount || null,
        minOrderValue: cached.minOrderValue || 0,
        usageLimit: cached.usageLimit || 1,
        usedCount: cached.usedCount || 0,
        expiresAt: new admin.firestore.Timestamp(
          Math.floor(new Date(cached.expiresAt).getTime() / 1000),
          0
        ),
        isActive: cached.isActive !== false,
        applicableMerchants: cached.applicableMerchants || [],
        applicableVerticals: cached.applicableVerticals || [],
      };
    }

    return null;
  } catch (error) {
    logger.warn('Cloudflare cache miss for coupon', { code, error });
    return null;
  }
}

async function warmCloudflareCache(couponData: CouponData): Promise<void> {
  try {
    const workerDoc = await firestore.collection('config').doc('cloudflare').get();
    const workerConfig = workerDoc.data();

    if (!workerConfig?.workerUrl) return;

    await axios.post(
      workerConfig.workerUrl,
      {
        action: 'cache_coupon',
        coupon: {
          id: couponData.id,
          code: couponData.code,
          discountType: couponData.discountType,
          discountValue: couponData.discountValue,
          maxDiscount: couponData.maxDiscount,
          minOrderValue: couponData.minOrderValue,
          usageLimit: couponData.usageLimit,
          usedCount: couponData.usedCount,
          expiresAt: couponData.expiresAt.toDate().toISOString(),
          isActive: couponData.isActive,
          applicableMerchants: couponData.applicableMerchants,
          applicableVerticals: couponData.applicableVerticals,
        },
        secret: workerConfig.secret || '',
      },
      { headers: { 'Content-Type': 'application/json' }, timeout: 5000 }
    );
  } catch (error) {
    logger.warn('Failed to warm Cloudflare cache for coupon', { code: couponData.code, error });
  }
}

async function getCouponFromFirestore(code: string): Promise<CouponData | null> {
  const snapshot = await firestore
    .collection('coupons')
    .where('code', '==', code.toUpperCase())
    .limit(1)
    .get();

  if (snapshot.empty) return null;

  const doc = snapshot.docs[0];
  const data = doc.data();

  return {
    id: doc.id,
    code: data.code,
    discountType: data.discountType,
    discountValue: data.discountValue,
    maxDiscount: data.maxDiscount || null,
    minOrderValue: data.minOrderValue || 0,
    usageLimit: data.usageLimit || 1,
    usedCount: data.usedCount || 0,
    expiresAt: data.expiresAt,
    isActive: data.isActive !== false,
    applicableMerchants: data.applicableMerchants || [],
    applicableVerticals: data.applicableVerticals || [],
  };
}

interface CouponValidationResult {
  valid: boolean;
  discount: number;
  discountType: 'percentage' | 'fixed' | null;
  discountValue: number;
  totalAfterDiscount: number;
  reason?: string;
  couponId?: string;
}

export const validateCoupon = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  try {
    const input = ValidateCouponSchema.parse(data);
    const upperCode = input.code.toUpperCase();

    let coupon = await checkCloudflareCache(upperCode);

    if (!coupon) {
      coupon = await getCouponFromFirestore(upperCode);

      if (coupon) {
        await warmCloudflareCache(coupon);
      }
    }

    if (!coupon) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: 'Coupon not found',
      } satisfies CouponValidationResult;
    }

    if (!coupon.isActive) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: 'Coupon is no longer active',
      } satisfies CouponValidationResult;
    }

    if (coupon.expiresAt.toDate() < new Date()) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: 'Coupon has expired',
      } satisfies CouponValidationResult;
    }

    if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: 'Coupon usage limit reached',
      } satisfies CouponValidationResult;
    }

    if (coupon.minOrderValue > 0 && input.subtotal < coupon.minOrderValue) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: `Minimum order value of ZAR ${coupon.minOrderValue.toFixed(2)} not met`,
      } satisfies CouponValidationResult;
    }

    if (
      input.merchantId &&
      coupon.applicableMerchants.length > 0 &&
      !coupon.applicableMerchants.includes(input.merchantId)
    ) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: 'Coupon not applicable to this merchant',
      } satisfies CouponValidationResult;
    }

    if (
      input.vertical &&
      coupon.applicableVerticals.length > 0 &&
      !coupon.applicableVerticals.includes(input.vertical)
    ) {
      return {
        valid: false,
        discount: 0,
        discountType: null,
        discountValue: 0,
        totalAfterDiscount: input.subtotal,
        reason: `Coupon not applicable to ${input.vertical} orders`,
      } satisfies CouponValidationResult;
    }

    let discount = 0;

    if (coupon.discountType === 'percentage') {
      discount = Math.round((input.subtotal * coupon.discountValue) / 100 * 100) / 100;

      if (coupon.maxDiscount && discount > coupon.maxDiscount) {
        discount = coupon.maxDiscount;
      }
    } else if (coupon.discountType === 'fixed') {
      discount = coupon.discountValue;
    }

    if (discount > input.subtotal) {
      discount = input.subtotal;
    }

    const totalAfterDiscount = Math.round((input.subtotal - discount) * 100) / 100;

    logger.info('Coupon validated successfully', {
      code: upperCode,
      discount,
      subtotal: input.subtotal,
      totalAfterDiscount,
    });

    return {
      valid: true,
      discount,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      totalAfterDiscount,
      couponId: coupon.id,
    } satisfies CouponValidationResult;
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    logger.error('Error validating coupon', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while validating the coupon');
  }
});
