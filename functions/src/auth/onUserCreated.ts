import * as admin from 'firebase-admin';
import { auth } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';

admin.initializeApp();

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const WelcomeEmailPayload = z.object({
  to: z.string().email(),
  displayName: z.string().optional(),
  uid: z.string(),
});

type WelcomeEmailPayload = z.infer<typeof WelcomeEmailPayload>;

async function sendWelcomeEmail(payload: WelcomeEmailPayload): Promise<void> {
  try {
    const validated = WelcomeEmailPayload.parse(payload);
    const db = admin.firestore();
    const configDoc = await db.collection('config').doc('email').get();
    const config = configDoc.data();

    if (!config?.sendgridApiKey) {
      logger.warn('SendGrid API key not configured; skipping welcome email', { uid: validated.uid });
      return;
    }

    const sgMail = require('@sendgrid/mail');
    sgMail.setApiKey(config.sendgridApiKey);

    const msg = {
      to: validated.to,
      from: config.fromEmail || 'noreply@mthwesidelivery.co.za',
      templateId: config.welcomeTemplateId || 'd-welcome',
      dynamicTemplateData: {
        name: validated.displayName || 'Valued Customer',
        uid: validated.uid,
      },
    };

    await sgMail.send(msg);
    logger.info('Welcome email sent successfully', { uid: validated.uid, to: validated.to });
  } catch (error) {
    logger.error('Failed to send welcome email', { error, uid: payload.uid });
  }
}

async function logAuditEvent(uid: string, event: string, metadata: Record<string, unknown>): Promise<void> {
  try {
    await firestore.collection('auditLogs').add({
      uid,
      event,
      metadata,
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.error('Failed to write audit log', { error, uid, event });
  }
}

export const onUserCreated = auth.user().onCreate(async (user) => {
  const { uid, email, displayName, phoneNumber, photoURL } = user;

  if (!email) {
    logger.warn('User created without email; skipping user document creation', { uid });
    return;
  }

  try {
    const batch = firestore.batch();

    const userRef = firestore.collection('users').doc(uid);
    batch.set(userRef, {
      uid,
      email,
      displayName: displayName || '',
      phoneNumber: phoneNumber || '',
      photoURL: photoURL || '',
      role: 'customer',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      isActive: true,
      notificationPreferences: {
        push: true,
        email: true,
        sms: false,
      },
      stats: {
        totalOrders: 0,
        totalSpent: 0,
        averageRating: 0,
      },
    });

    const walletRef = firestore.collection('wallets').doc(uid);
    batch.set(walletRef, {
      uid,
      balance: 0,
      points: 0,
      lifetimePoints: 0,
      lifetimeEarned: 0,
      lifetimeSpent: 0,
      currency: 'ZAR',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    logger.info('User document and wallet created successfully', { uid });

    await logAuditEvent(uid, 'user.created', {
      email,
      role: 'customer',
      provider: user.providerData?.[0]?.providerId || 'unknown',
    });

    await sendWelcomeEmail({
      to: email,
      displayName: displayName || undefined,
      uid,
    });
  } catch (error) {
    logger.error('Failed to create user document on signup', { error, uid });
  }
});
