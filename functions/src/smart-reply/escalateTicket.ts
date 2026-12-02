import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import axios from 'axios';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const EscalateTicketSchema = z.object({
  ticketId: z.string().min(1),
  reason: z.string().min(1).max(500),
  priority: z.enum(['high', 'urgent']).default('high'),
  assignTo: z.string().optional(),
});

type EscalateTicketInput = z.infer<typeof EscalateTicketSchema>;

interface TicketContext {
  ticketId: string;
  customerId: string;
  orderId: string | null;
  status: string;
  priority: string;
  messageCount: number;
  lastMessage: string | null;
  aiSuggestion: Record<string, unknown> | null;
  conversationHistory: Array<{ sender: string; text: string; timestamp: string }>;
}

async function getTicketContext(ticketId: string): Promise<TicketContext> {
  const ticketDoc = await firestore.collection('supportTickets').doc(ticketId).get();

  if (!ticketDoc.exists) {
    throw new https.HttpsError('not-found', `Support ticket ${ticketId} not found`);
  }

  const data = ticketDoc.data()!;
  const messages = data.messages || [];

  return {
    ticketId,
    customerId: data.customerId,
    orderId: data.orderId || null,
    status: data.status,
    priority: data.priority || 'normal',
    messageCount: messages.length,
    lastMessage: messages.length > 0 ? messages[messages.length - 1].text : null,
    aiSuggestion: data.aiSuggestion || null,
    conversationHistory: messages.map((m: Record<string, unknown>) => ({
      sender: m.sender as string,
      text: m.text as string,
      timestamp: m.timestamp?.toDate?.()?.toISOString() || new Date().toISOString(),
    })),
  };
}

async function notifySeniorSupport(
  context: TicketContext,
  reason: string,
  priority: string
): Promise<void> {
  try {
    const slackDoc = await firestore.collection('config').doc('slack').get();
    const slackConfig = slackDoc.data();

    if (slackConfig?.webhookUrl) {
      const emoji = priority === 'urgent' ? '🚨' : '⚠️';
      const blocks = [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `${emoji} *Ticket Escalated - ${priority.toUpperCase()} Priority*\n*Ticket:* ${context.ticketId}\n*Customer:* ${context.customerId}\n*Order:* ${context.orderId || 'N/A'}\n*Reason:* ${reason}`,
          },
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*Conversation Summary:*\n${context.conversationHistory.slice(-5).map((m) => `>*${m.sender}*: ${m.text.substring(0, 200)}`).join('\n')}`,
          },
        },
      ];

      if (context.aiSuggestion) {
        blocks.push({
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*AI Suggestion:* ${(context.aiSuggestion as Record<string, unknown>).replyText || 'N/A'}\n*Confidence:* ${(context.aiSuggestion as Record<string, unknown>).confidence || 'N/A'}`,
          },
        });
      }

      await axios.post(
        slackConfig.webhookUrl,
        { text: `Ticket Escalated: ${context.ticketId}`, blocks, priority },
        { headers: { 'Content-Type': 'application/json' }, timeout: 5000 }
      );

      logger.info('Slack notification sent for escalated ticket', {
        ticketId: context.ticketId,
        channel: slackConfig.channel || 'general',
      });
    }

    const intercomDoc = await firestore.collection('config').doc('intercom').get();
    const intercomConfig = intercomDoc.data();

    if (intercomConfig?.apiToken && priority === 'urgent') {
      const response = await axios.post(
        'https://api.intercom.io/tickets',
        {
          ticket_type: 'escalated_support',
          ticket_attributes: {
            _reason: reason,
            _priority: priority,
            _original_ticket_id: context.ticketId,
            _order_id: context.orderId || '',
            _customer_id: context.customerId,
          },
          contacts: [{ id: context.customerId }],
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${intercomConfig.apiToken}`,
          },
          timeout: 10000,
        }
      );

      logger.info('Intercom ticket created for escalation', {
        ticketId: context.ticketId,
        intercomTicketId: response.data?.id,
      });
    }

    const seniorSupportSnapshot = await firestore
      .collection('users')
      .where('role', '==', 'senior_support')
      .where('isActive', '==', true)
      .get();

    const fcmTokens: string[] = [];
    seniorSupportSnapshot.forEach((doc) => {
      const tokens = doc.data().fcmTokens || [];
      fcmTokens.push(...tokens);
    });

    if (fcmTokens.length > 0) {
      const title =
        priority === 'urgent'
          ? 'URGENT: Ticket Escalated - Immediate Action Required'
          : 'Ticket Escalated';

      const message: admin.messaging.MulticastMessage = {
        tokens: fcmTokens,
        notification: { title, body: `Ticket ${context.ticketId}: ${reason.substring(0, 100)}` },
        data: {
          type: 'ticket_escalated',
          ticketId: context.ticketId,
          priority,
        },
      };

      await admin.messaging().sendEachForMulticast(message);
    }
  } catch (error) {
    logger.error('Failed to notify senior support', { error, ticketId: context.ticketId });
  }
}

export const escalateTicket = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const callerDoc = await firestore.collection('users').doc(callerUid).get();
    const callerData = callerDoc.data();

    if (!callerData || !['agent', 'admin'].includes(callerData.role)) {
      throw new https.HttpsError(
        'permission-denied',
        'Only agents and admins can escalate tickets'
      );
    }

    const input = EscalateTicketSchema.parse(data);
    const context_ = await getTicketContext(input.ticketId);

    const updateFields: Record<string, unknown> = {
      status: 'escalated',
      escalatedAt: FieldValue.serverTimestamp(),
      escalatedBy: callerUid,
      escalationReason: input.reason,
      escalationPriority: input.priority,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (input.assignTo) {
      updateFields.assignedTo = input.assignTo;
    }

    updateFields.escalationHistory = FieldValue.arrayUnion({
      escalatedBy: callerUid,
      timestamp: FieldValue.serverTimestamp(),
      reason: input.reason,
      priority: input.priority,
    });

    await firestore.collection('supportTickets').doc(input.ticketId).update(updateFields);

    await notifySeniorSupport(context_, input.reason, input.priority);

    logger.info('Ticket escalated successfully', {
      ticketId: input.ticketId,
      escalatedBy: callerUid,
      priority: input.priority,
      reason: input.reason,
    });

    return {
      success: true,
      ticketId: input.ticketId,
      status: 'escalated',
      priority: input.priority,
      escalatedBy: callerUid,
      message: `Ticket ${input.ticketId} escalated with ${input.priority} priority`,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Unexpected error escalating ticket', { error });
    throw new https.HttpsError('internal', 'An unexpected error occurred while escalating the ticket');
  }
});
