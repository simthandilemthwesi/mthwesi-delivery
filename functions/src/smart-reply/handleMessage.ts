import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const HandleMessageSchema = z.object({
  ticketId: z.string().min(1),
  message: z.string().min(1).max(2000),
  customerId: z.string().min(1),
  orderId: z.string().optional(),
});

type HandleMessageInput = z.infer<typeof HandleMessageSchema>;

interface DialogflowResponse {
  replyText: string;
  confidence: number;
  intent: string;
  parameters: Record<string, unknown>;
}

async function getOrderContext(orderId: string): Promise<Record<string, unknown>> {
  const orderDoc = await firestore.collection('orders').doc(orderId).get();
  if (!orderDoc.exists) return {};

  const orderData = orderDoc.data()!;

  let driverInfo: Record<string, unknown> = {};
  if (orderData.assignedDriver) {
    const driverDoc = await firestore.collection('users').doc(orderData.assignedDriver).get();
    if (driverDoc.exists) {
      const d = driverDoc.data()!;
      driverInfo = {
        name: d.displayName,
        phone: d.phoneNumber,
        rating: d.rating,
      };
    }
  }

  return {
    orderId: orderData.orderId,
    status: orderData.status,
    deliveryStatus: orderData.deliveryStatus,
    total: orderData.total,
    items: (orderData.items || []).map((i: Record<string, unknown>) => ({
      name: i.name,
      quantity: i.quantity,
    })),
    driver: driverInfo,
    deliveryAddress: orderData.deliveryAddress,
    estimatedDelivery: orderData.estimatedArrivalMinutes
      ? `${orderData.estimatedArrivalMinutes} minutes`
      : null,
    trackingNumber: orderData.trackingNumber || null,
    paymentStatus: orderData.paymentStatus,
    createdAt: orderData.createdAt?.toDate?.()?.toISOString() || null,
  };
}

async function queryDialogflow(
  message: string,
  context: Record<string, unknown>
): Promise<DialogflowResponse> {
  try {
    const configDoc = await firestore.collection('config').doc('dialogflow').get();
    const config = configDoc.data();

    if (!config?.projectId || !config?.sessionId) {
      logger.warn('Dialogflow not configured, returning fallback');
      return {
        replyText: 'Thank you for your message. A support agent will assist you shortly.',
        confidence: 0,
        intent: 'fallback',
        parameters: {},
      };
    }

    const sessionClient = new (require('dialogflow').SessionsClient)({
      projectId: config.projectId,
      keyFilename: config.serviceAccountPath || undefined,
    });

    const sessionPath = sessionClient.projectAgentSessionPath(
      config.projectId,
      `${config.sessionId}-${Date.now()}`
    );

    const request = {
      session: sessionPath,
      queryInput: {
        text: {
          text: message,
          languageCode: 'en-ZA',
        },
      },
      queryParams: {
        contexts: [
          {
            name: `projects/${config.projectId}/agent/sessions/${config.sessionId}/contexts/order-context`,
            parameters: {
              order_info: JSON.stringify(context),
              fields: context,
            },
            lifespanCount: 5,
          },
        ],
      },
    };

    const [response] = await sessionClient.detectIntent(request);
    const result = response.queryResult;

    return {
      replyText: result.fulfillmentText || 'I am not sure how to respond to that.',
      confidence: result.intentDetectionConfidence || 0,
      intent: result.intent?.displayName || 'fallback',
      parameters: result.parameters?.fields || {},
    };
  } catch (error) {
    logger.error('Dialogflow query failed', { error });

    return {
      replyText: 'Our AI assistant is currently unavailable. An agent will respond shortly.',
      confidence: 0,
      intent: 'error_fallback',
      parameters: {},
    };
  }
}

async function createSupportTicket(
  customerId: string,
  message: string,
  orderId: string | undefined,
  dialogflowResult: DialogflowResponse,
  priority: string
): Promise<string> {
  const ticketRef = await firestore.collection('supportTickets').add({
    customerId,
    orderId: orderId || null,
    status: 'open',
    priority,
    source: 'smart_reply_auto',
    messages: [
      {
        sender: customerId,
        text: message,
        timestamp: FieldValue.serverTimestamp(),
      },
    ],
    aiSuggestion: {
      replyText: dialogflowResult.replyText,
      confidence: dialogflowResult.confidence,
      intent: dialogflowResult.intent,
    },
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return ticketRef.id;
}

async function notifyAgents(
  ticketId: string,
  priority: string,
  context: Record<string, unknown>
): Promise<void> {
  try {
    const agentsSnapshot = await firestore
      .collection('users')
      .where('role', '==', 'agent')
      .where('isActive', '==', true)
      .get();

    const fcmTokens: string[] = [];
    agentsSnapshot.forEach((doc) => {
      const tokens = doc.data().fcmTokens || [];
      fcmTokens.push(...tokens);
    });

    if (fcmTokens.length > 0) {
      const title =
        priority === 'urgent'
          ? 'URGENT: Support Ticket Requires Immediate Attention'
          : 'New Support Ticket Draft';

      const message: admin.messaging.MulticastMessage = {
        tokens: fcmTokens,
        notification: { title, body: `Ticket ${ticketId} - Priority: ${priority}` },
        data: {
          type: 'new_ticket',
          ticketId,
          priority,
          orderId: (context.orderId as string) || '',
        },
      };

      await admin.messaging().sendEachForMulticast(message);
    }

    const slackWebhook = await firestore.collection('config').doc('slack').get();
    const slackConfig = slackWebhook.data();

    if (slackConfig?.webhookUrl && priority === 'urgent') {
      await axios.post(
        slackConfig.webhookUrl,
        {
          text: `🚨 *URGENT Support Ticket*\nTicket: ${ticketId}\nPriority: ${priority}\nOrder: ${context.orderId || 'N/A'}\nCustomer: ${context.customerId || 'N/A'}`,
        },
        { headers: { 'Content-Type': 'application/json' }, timeout: 5000 }
      );
    }
  } catch (error) {
    logger.error('Failed to notify agents', { error, ticketId });
  }
}

export const handleMessage = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const input = HandleMessageSchema.parse(data);

    let orderContext: Record<string, unknown> = {};
    if (input.orderId) {
      orderContext = await getOrderContext(input.orderId);
    }

    const dialogflowResult = await queryDialogflow(input.message, orderContext);

    const ticketData: Record<string, unknown> = {
      message: {
        sender: input.customerId,
        text: input.message,
        timestamp: FieldValue.serverTimestamp(),
      },
      aiSuggestion: {
        replyText: dialogflowResult.replyText,
        confidence: dialogflowResult.confidence,
        intent: dialogflowResult.intent,
        parameters: dialogflowResult.parameters,
      },
      orderContext: orderContext,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (dialogflowResult.confidence >= 0.8) {
      ticketData.status = 'auto_responded';
      ticketData.autoReply = {
        text: dialogflowResult.replyText,
        sentAt: FieldValue.serverTimestamp(),
      };

      if (input.orderId) {
        const orderDoc = await firestore.collection('orders').doc(input.orderId).get();
        const orderData = orderDoc.data();
        if (orderData) {
          const customerUid = orderData.uid;
          const userDoc = await firestore.collection('users').doc(customerUid).get();
          const userData = userDoc.data();
          const fcmTokens = userData?.fcmTokens || [];

          if (fcmTokens.length > 0) {
            const message: admin.messaging.MulticastMessage = {
              tokens: fcmTokens,
              notification: {
                title: 'Support Response',
                body: dialogflowResult.replyText.substring(0, 100),
              },
              data: {
                type: 'auto_reply',
                ticketId: input.ticketId,
              },
            };

            await admin.messaging().sendEachForMulticast(message);
          }
        }
      }

      logger.info('Auto-reply sent (high confidence)', {
        ticketId: input.ticketId,
        confidence: dialogflowResult.confidence,
        intent: dialogflowResult.intent,
      });
    } else if (dialogflowResult.confidence >= 0.5) {
      ticketData.status = 'draft_ai';
      ticketData.priority = 'normal';

      const ticketId = await createSupportTicket(
        input.customerId,
        input.message,
        input.orderId,
        dialogflowResult,
        'normal'
      );

      await notifyAgents(ticketId, 'normal', {
        ...orderContext,
        customerId: input.customerId,
      });

      logger.info('Support ticket drafted (medium confidence)', {
        ticketId,
        confidence: dialogflowResult.confidence,
        intent: dialogflowResult.intent,
      });

      ticketData.supportTicketId = ticketId;
    } else {
      ticketData.status = 'urgent';
      ticketData.priority = 'urgent';

      const ticketId = await createSupportTicket(
        input.customerId,
        input.message,
        input.orderId,
        dialogflowResult,
        'urgent'
      );

      await notifyAgents(ticketId, 'urgent', {
        ...orderContext,
        customerId: input.customerId,
      });

      logger.warn('Urgent support ticket created (low confidence)', {
        ticketId,
        confidence: dialogflowResult.confidence,
        intent: dialogflowResult.intent,
      });

      ticketData.supportTicketId = ticketId;
    }

    const ticketRef = firestore.collection('supportTickets').doc(input.ticketId);
    const ticketDoc = await ticketRef.get();

    if (ticketDoc.exists) {
      await ticketRef.update({
        ...ticketData,
        messages: FieldValue.arrayUnion({
          sender: input.customerId,
          text: input.message,
          timestamp: FieldValue.serverTimestamp(),
        }),
      });
    } else {
      await ticketRef.set({
        ...ticketData,
        customerId: input.customerId,
        orderId: input.orderId || null,
        messages: [
          {
            sender: input.customerId,
            text: input.message,
            timestamp: FieldValue.serverTimestamp(),
          },
        ],
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    logger.info('Message handled successfully', {
      ticketId: input.ticketId,
      confidence: dialogflowResult.confidence,
      intent: dialogflowResult.intent,
    });

    return {
      success: true,
      ticketId: input.ticketId,
      suggestion: dialogflowResult.replyText,
      confidence: dialogflowResult.confidence,
      intent: dialogflowResult.intent,
      autoSent: dialogflowResult.confidence >= 0.8,
      supportTicketId: ticketData.supportTicketId || null,
      status: ticketData.status,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    logger.error('Error handling message', { error });
    throw new https.HttpsError('internal', 'Failed to process message');
  }
});
