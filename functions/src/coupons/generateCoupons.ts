import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const GenerateCouponsSchema = z.object({
  campaignName: z.string().min(1).max(100),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.number().positive(),
  maxDiscount: z.number().positive().optional(),
  minOrderValue: z.number().min(0).default(0),
  count: z.number().int().min(1).max(10000).default(100),
  codePattern: z.string().default('WELCOME-XXXX'),
  prefix: z.string().max(20).optional(),
  expiresAt: z.string().datetime(),
  usageLimit: z.number().int().positive().default(1),
  applicableMerchants: z.array(z.string()).optional(),
  applicableVerticals: z.array(z.enum(['food', 'groceries', 'parcels', 'retail'])).optional(),
  description: z.string().max(500).optional(),
  isActive: z.boolean().default(true),
});

type GenerateCouponsInput = z.infer<typeof GenerateCouponsSchema>;

function generateCouponCode(pattern: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  return pattern.replace(/X/g, () => chars.charAt(crypto.randomInt(0, chars.length)));
}

async function cacheCouponsWithCloudflareWorker(
  coupons: Array<{ code: string; discountType: string; discountValue: number; expiresAt: string }>
): Promise<void> {
  try {
    const workerDoc = await firestore.collection('config').doc('cloudflare').get();
    const workerConfig = workerDoc.data();

    if (!workerConfig?.workerUrl) {
      logger.warn('Cloudflare Worker URL not configured; skipping cache warm');
      return;
    }

    await axios.post(
      workerConfig.workerUrl,
      {
        action: 'cache_coupons',
        coupons,
        secret: workerConfig.secret || '',
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 10000,
      }
    );

    logger.info('Coupons cached in Cloudflare Worker', { count: coupons.length });
  } catch (error) {
    logger.error('Failed to cache coupons in Cloudflare Worker', { error });
  }
}

export const generateCoupons = https.onCall(async (data, context) => {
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
        'Only admins can generate coupons'
      );
    }

    const input = GenerateCouponsSchema.parse(data);
    const expiresAtDate = new Date(input.expiresAt);

    if (expiresAtDate <= new Date()) {
      throw new https.HttpsError(
        'invalid-argument',
        'Expiry date must be in the future'
      );
    }

    const batch = firestore.batch();
    const generatedCodes: Array<{
      code: string;
      discountType: string;
      discountValue: number;
      expiresAt: string;
    }> = [];
    const usedCodes = new Set<string>();

    let campaignRef = firestore.collection('couponCampaigns').doc();

    const campaignData: Record<string, unknown> = {
      campaignName: input.campaignName,
      discountType: input.discountType,
      discountValue: input.discountValue,
      maxDiscount: input.maxDiscount || null,
      minOrderValue: input.minOrderValue,
      count: input.count,
      codePattern: input.codePattern,
      prefix: input.prefix || null,
      expiresAt: expiresAtDate,
      usageLimit: input.usageLimit,
      applicableMerchants: input.applicableMerchants || [],
      applicableVerticals: input.applicableVerticals || [],
      description: input.description || '',
      isActive: input.isActive,
      createdBy: callerUid,
      createdAt: FieldValue.serverTimestamp(),
      generatedCount: 0,
    };

  campaignRef.set(campaignData);

    for (let i = 0; i < input.count; i++) {
      let code = input.prefix
        ? `${input.prefix}-${generateCouponCode(input.codePattern)}`
        : generateCouponCode(input.codePattern);

      while (usedCodes.has(code)) {
        code = input.prefix
          ? `${input.prefix}-${generateCouponCode(input.codePattern)}`
          : generateCouponCode(input.codePattern);
      }

      usedCodes.add(code);

      const couponRef = firestore.collection('coupons').doc();
      batch.set(couponRef, {
        code,
        campaignId: campaignRef.id,
        discountType: input.discountType,
        discountValue: input.discountValue,
        maxDiscount: input.maxDiscount || null,
        minOrderValue: input.minOrderValue,
        usageLimit: input.usageLimit,
        usedCount: 0,
        expiresAt: expiresAtDate,
        isActive: input.isActive,
        applicableMerchants: input.applicableMerchants || [],
        applicableVerticals: input.applicableVerticals || [],
        description: input.description || '',
        createdBy: callerUid,
        createdAt: FieldValue.serverTimestamp(),
        lastUsedAt: null,
      });

      generatedCodes.push({
        code,
        discountType: input.discountType,
        discountValue: input.discountValue,
        expiresAt: expiresAtDate.toISOString(),
      });
    }

    batch.update(campaignRef, {
      generatedCount: generatedCodes.length,
      completedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    logger.info('Coupons generated successfully', {
      campaignId: campaignRef.id,
      count: generatedCodes.length,
      campaignName: input.campaignName,
    });

    await cacheCouponsWithCloudflareWorker(generatedCodes);

    return {
      success: true,
      campaignId: campaignRef.id,
      campaignName: input.campaignName,
      count: generatedCodes.length,
      message: `${generatedCodes.length} coupons generated successfully for campaign "${input.campaignName}"`,
      sampleCodes: generatedCodes.slice(0, 5).map((c) => c.code),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error generating coupons', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while generating coupons');
  }
});
