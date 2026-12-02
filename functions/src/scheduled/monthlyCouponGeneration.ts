import * as admin from 'firebase-admin';
import { pubsub } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';
import axios from 'axios';
import { format, addMonths } from 'date-fns';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const MonthlyCampaignSchema = z.object({
  campaignName: z.string(),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.number(),
  maxDiscount: z.number().optional(),
  minOrderValue: z.number(),
  count: z.number(),
  codePattern: z.string(),
  usageLimit: z.number(),
  applicableVerticals: z.array(z.string()),
});

async function getMonthlyCampaignConfig(): Promise<z.infer<typeof MonthlyCampaignSchema>> {
  const configDoc = await firestore.collection('config').doc('monthlyCampaign').get();
  const config = configDoc.data();

  const defaultConfig = {
    campaignName: `Monthly Special ${format(new Date(), 'MMMM yyyy')}`,
    discountType: 'percentage' as const,
    discountValue: 10,
    maxDiscount: 50,
    minOrderValue: 100,
    count: 500,
    codePattern: 'MONTHLY-XXXX',
    usageLimit: 1,
    applicableVerticals: ['food', 'groceries'],
  };

  if (!config) {
    return defaultConfig;
  }

  return MonthlyCampaignSchema.parse({
    campaignName: config.campaignName || defaultConfig.campaignName,
    discountType: config.discountType || defaultConfig.discountType,
    discountValue: config.discountValue || defaultConfig.discountValue,
    maxDiscount: config.maxDiscount || defaultConfig.maxDiscount,
    minOrderValue: config.minOrderValue || defaultConfig.minOrderValue,
    count: config.count || defaultConfig.count,
    codePattern: config.codePattern || defaultConfig.codePattern,
    usageLimit: config.usageLimit || defaultConfig.usageLimit,
    applicableVerticals: config.applicableVerticals || defaultConfig.applicableVerticals,
  });
}

async function generateCodesViaCloudflareWorker(
  pattern: string,
  count: number
): Promise<string[]> {
  try {
    const workerDoc = await firestore.collection('config').doc('cloudflare').get();
    const workerConfig = workerDoc.data();

    if (workerConfig?.workerUrl) {
      const response = await axios.post(
        `${workerConfig.workerUrl}/generate-codes`,
        {
          pattern,
          count,
          secret: workerConfig.secret || '',
        },
        { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
      );

      if (response.data?.codes && Array.isArray(response.data.codes)) {
        logger.info('Coupon codes generated via Cloudflare Worker', {
          count: response.data.codes.length,
        });
        return response.data.codes;
      }
    }
  } catch (error) {
    logger.warn('Cloudflare Worker code generation failed, using local generation', { error });
  }

  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const codes: string[] = [];
  const usedCodes = new Set<string>();

  for (let i = 0; i < count; i++) {
    let code = pattern.replace(/X/g, () => chars.charAt(crypto.randomInt(0, chars.length)));

    while (usedCodes.has(code)) {
      code = pattern.replace(/X/g, () => chars.charAt(crypto.randomInt(0, chars.length)));
    }

    usedCodes.add(code);
    codes.push(code);
  }

  return codes;
}

async function pushToMarketingSegment(campaignData: Record<string, unknown>): Promise<void> {
  try {
    const marketingDoc = await firestore.collection('config').doc('marketing').get();
    const marketingConfig = marketingDoc.data();

    if (!marketingConfig?.fcmTopic) {
      logger.warn('Marketing FCM topic not configured');
      return;
    }

    const message: admin.messaging.Message = {
      topic: marketingConfig.fcmTopic,
      notification: {
        title: (campaignData.campaignName as string) || 'New Monthly Deals!',
        body: `We have new special offers for you this month! Use code: ${(campaignData.sampleCode as string) || 'CHECK APP'}`,
      },
      data: {
        type: 'monthly_campaign',
        campaignId: (campaignData.campaignId as string) || '',
        campaignName: (campaignData.campaignName as string) || '',
      },
    };

    await admin.messaging().send(message);
    logger.info('Marketing push sent to segment', {
      topic: marketingConfig.fcmTopic,
    });
  } catch (error) {
    logger.error('Failed to push to marketing segment', { error });
  }
}

async function notifyAdmin(campaignData: Record<string, unknown>): Promise<void> {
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
          title: 'Monthly Coupons Generated',
          body: `${campaignData.count} coupons generated for "${campaignData.campaignName}"`,
        },
        data: {
          type: 'monthly_coupon_report',
          campaignId: (campaignData.campaignId as string) || '',
        },
      };

      await admin.messaging().sendEachForMulticast(message);
    }

    const emailDoc = await firestore.collection('config').doc('email').get();
    const emailConfig = emailDoc.data();

    if (emailConfig?.sendgridApiKey) {
      const sgMail = require('@sendgrid/mail');
      sgMail.setApiKey(emailConfig.sendgridApiKey);

      await sgMail.send({
        to: emailConfig.adminEmail || 'admin@mthwesidelivery.co.za',
        from: emailConfig.fromEmail || 'noreply@mthwesidelivery.co.za',
        subject: `Monthly Coupon Report - ${format(new Date(), 'MMMM yyyy')}`,
        html: `
          <h2>Monthly Coupon Generation Report</h2>
          <p><strong>Campaign:</strong> ${campaignData.campaignName}</p>
          <p><strong>Coupons Generated:</strong> ${campaignData.count}</p>
          <p><strong>Discount:</strong> ${campaignData.discountType === 'percentage' ? `${campaignData.discountValue}%` : `R${campaignData.discountValue}`}</p>
          <p><strong>Valid Until:</strong> ${campaignData.expiresAt}</p>
          <p><strong>Sample Codes:</strong> ${(campaignData.sampleCodes as string[])?.join(', ')}</p>
          <hr>
          <p>Generated at: ${new Date().toISOString()}</p>
        `,
      });

      logger.info('Monthly coupon report emailed to admin');
    }
  } catch (error) {
    logger.error('Failed to notify admin about monthly coupons', { error });
  }
}

export const monthlyCouponGeneration = pubsub
  .schedule('0 2 1 * *')
  .timeZone('Africa/Johannesburg')
  .onRun(async () => {
    const startTime = Date.now();

    try {
      logger.info('Starting monthly coupon generation', {
        date: format(new Date(), 'yyyy-MM-dd'),
      });

      const campaignConfig = await getMonthlyCampaignConfig();

      const expiresAt = addMonths(new Date(), 1);
      expiresAt.setDate(0);
      expiresAt.setHours(23, 59, 59, 999);

      const codes = await generateCodesViaCloudflareWorker(
        campaignConfig.codePattern,
        campaignConfig.count
      );

      const batch = firestore.batch();
      const campaignRef = firestore.collection('couponCampaigns').doc();

      batch.set(campaignRef, {
        campaignName: campaignConfig.campaignName,
        type: 'monthly',
        discountType: campaignConfig.discountType,
        discountValue: campaignConfig.discountValue,
        maxDiscount: campaignConfig.maxDiscount || null,
        minOrderValue: campaignConfig.minOrderValue,
        count: campaignConfig.count,
        generatedCount: codes.length,
        codePattern: campaignConfig.codePattern,
        usageLimit: campaignConfig.usageLimit,
        applicableVerticals: campaignConfig.applicableVerticals,
        expiresAt,
        isActive: true,
        createdAt: FieldValue.serverTimestamp(),
        generatedAt: FieldValue.serverTimestamp(),
      });

      for (const code of codes) {
        const couponRef = firestore.collection('coupons').doc();
        batch.set(couponRef, {
          code,
          campaignId: campaignRef.id,
          type: 'monthly',
          discountType: campaignConfig.discountType,
          discountValue: campaignConfig.discountValue,
          maxDiscount: campaignConfig.maxDiscount || null,
          minOrderValue: campaignConfig.minOrderValue,
          usageLimit: campaignConfig.usageLimit,
          usedCount: 0,
          expiresAt,
          isActive: true,
          applicableVerticals: campaignConfig.applicableVerticals,
          createdAt: FieldValue.serverTimestamp(),
          lastUsedAt: null,
        });
      }

      await batch.commit();

      const duration = Date.now() - startTime;
      const campaignData = {
        campaignId: campaignRef.id,
        campaignName: campaignConfig.campaignName,
        count: codes.length,
        discountType: campaignConfig.discountType,
        discountValue: campaignConfig.discountValue,
        expiresAt: expiresAt.toISOString(),
        sampleCodes: codes.slice(0, 5),
        duration,
      };

      await firestore.collection('campaignAnalytics').add({
        campaignId: campaignRef.id,
        type: 'monthly',
        generatedAt: FieldValue.serverTimestamp(),
        count: codes.length,
        duration,
        config: campaignConfig,
      });

      logger.info('Monthly coupons generated successfully', {
        campaignId: campaignRef.id,
        count: codes.length,
        duration,
      });

      await Promise.allSettled([
        notifyAdmin(campaignData),
        pushToMarketingSegment(campaignData),
      ]);

      logger.info('Monthly coupon generation completed', {
        duration,
        totalCoupons: codes.length,
      });

      return null;
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('Monthly coupon generation failed', { error, duration });

      await firestore.collection('campaignAnalytics').add({
        type: 'monthly',
        status: 'failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        attemptedAt: FieldValue.serverTimestamp(),
        duration,
      }).catch((logError) => {
        logger.error('Failed to log campaign failure', { logError });
      });

      return null;
    }
  });
