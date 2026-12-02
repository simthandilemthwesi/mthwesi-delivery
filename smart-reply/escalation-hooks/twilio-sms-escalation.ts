import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import * as twilio from "twilio";

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

// Twilio configuration from Firebase config
const twilioAccountSid = functions.config().twilio?.account_sid || "";
const twilioAuthToken = functions.config().twilio?.auth_token || "";
const twilioFromNumber = functions.config().twilio?.from_number || "+27112345678";

// On-call support agent numbers from Firestore config
const ON_CALL_COLLECTION = "supportOnCall";

interface OnCallAgent {
  id: string;
  name: string;
  phone: string;
  isActive: boolean;
  shiftStart: admin.firestore.Timestamp;
  shiftEnd: admin.firestore.Timestamp;
}

interface SupportTicket {
  ticketId: string;
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  subject?: string;
  description?: string;
  priority: string;
  category?: string;
  orderId?: string;
  status: string;
  createdAt: admin.firestore.Timestamp;
  source?: string;
}

/**
 * Gets the currently on-call support agent(s) from Firestore.
 * Filters by active status and current time within shift window.
 */
async function getOnCallAgents(): Promise<OnCallAgent[]> {
  try {
    const now = admin.firestore.Timestamp.now();
    const snapshot = await admin
      .firestore()
      .collection(ON_CALL_COLLECTION)
      .where("isActive", "==", true)
      .where("shiftStart", "<=", now)
      .where("shiftEnd", ">=", now)
      .get();

    if (snapshot.empty) {
      functions.logger.warn("No on-call agents found for current shift");
      return [];
    }

    return snapshot.docs.map((doc) => ({
      id: doc.id,
      ...(doc.data() as Omit<OnCallAgent, "id">),
    }));
  } catch (error) {
    functions.logger.error("Error fetching on-call agents:", error);
    return [];
  }
}

/**
 * Sends an SMS to a single phone number via Twilio.
 */
async function sendSms(
  to: string,
  message: string
): Promise<{ success: boolean; sid?: string; error?: string }> {
  try {
    if (!twilioAccountSid || !twilioAuthToken) {
      functions.logger.warn("Twilio not configured. SMS not sent.");
      return { success: false, error: "Twilio not configured" };
    }

    const client = twilio(twilioAccountSid, twilioAuthToken);
    const result = await client.messages.create({
      body: message,
      from: twilioFromNumber,
      to,
    });

    functions.logger.info(`SMS sent to ${to}: SID ${result.sid}`);
    return { success: true, sid: result.sid };
  } catch (error: any) {
    functions.logger.error(`Failed to send SMS to ${to}:`, error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Cloud Function triggered when a support ticket is created/updated
 * with priority 'urgent'. Sends SMS to on-call support agent.
 */
exports.twilioSmsEscalation = functions.firestore
  .document("supportTickets/{ticketId}")
  .onWrite(async (change, context) => {
    const { ticketId } = context.params;

    // Only process if document was created or priority changed to urgent
    const newTicket = change.after.data() as SupportTicket | undefined;
    const oldTicket = change.before.data() as SupportTicket | undefined;

    if (!newTicket) {
      return null; // Document deleted
    }

    const newPriority = (newTicket.priority || "").toLowerCase();
    const oldPriority = oldTicket ? (oldTicket.priority || "").toLowerCase() : "";

    // Only escalate if priority is 'urgent' and it's a new escalation
    if (newPriority !== "urgent") {
      return null;
    }

    // Skip if this was already urgent (avoid re-sending on non-priority updates)
    if (oldPriority === "urgent" && oldTicket?.status === newTicket.status) {
      functions.logger.info(
        `Ticket ${ticketId} was already urgent. Skipping SMS re-send.`
      );
      return null;
    }

    // Check if SMS was already sent for this escalation (idempotency)
    if (newTicket.status === "escalated_sms_sent") {
      functions.logger.info(`SMS already sent for ticket ${ticketId}. Skipping.`);
      return null;
    }

    functions.logger.info(
      `Processing urgent escalation SMS for ticket ${ticketId}`
    );

    // Get on-call agents
    const onCallAgents = await getOnCallAgents();
    if (onCallAgents.length === 0) {
      functions.logger.warn(
        `No on-call agents available for urgent ticket ${ticketId}. Falling back to all support agents.`
      );
      // Fallback: get all active support agents
      const allAgents = await admin
        .firestore()
        .collection("supportTeam")
        .where("notifyOnUrgent", "==", true)
        .get();

      if (allAgents.empty) {
        functions.logger.error(
          `No support agents configured for urgent notifications for ticket ${ticketId}`
        );
        await recordFailure(ticketId, "No on-call or support agents found");
        return null;
      }

      allAgents.docs.forEach((doc) => {
        const agent = doc.data();
        onCallAgents.push({
          id: doc.id,
          name: agent.name || "Support Agent",
          phone: agent.phone,
          isActive: true,
          shiftStart: admin.firestore.Timestamp.now(),
          shiftEnd: admin.firestore.Timestamp.now(),
        } as OnCallAgent);
      });
    }

    // Build SMS message
    const urgencyPrefix = "🚨 URGENT";
    const ticketLink = `https://admin.mthwesidelivery.co.za/support/${ticketId}`;
    const subjectPreview = (newTicket.subject || newTicket.description || "No subject").substring(
      0,
      120
    );
    const customerInfo = newTicket.customerName
      ? `Customer: ${newTicket.customerName}`
      : "Customer: Unknown";

    const messageBody = `${urgencyPrefix}\nTicket: ${ticketId}\n${customerInfo}\n${subjectPreview}\nView: ${ticketLink}`;

    // Ensure message fits in one SMS (160 chars for GSM, 70 for UCS-2)
    const truncatedMessage =
      messageBody.length > 150 ? messageBody.substring(0, 147) + "..." : messageBody;

    // Send to all on-call agents
    const results = await Promise.allSettled(
      onCallAgents.map((agent) => sendSms(agent.phone, truncatedMessage))
    );

    const successfulSids: string[] = [];
    const failures: string[] = [];

    results.forEach((result, index) => {
      if (result.status === "fulfilled" && result.value.success) {
        successfulSids.push(result.value.sid!);
        functions.logger.info(
          `SMS sent to on-call agent ${onCallAgents[index].name} (${onCallAgents[index].phone})`
        );
      } else {
        const error =
          result.status === "rejected"
            ? result.reason?.message || "Unknown error"
            : result.value?.error || "Unknown error";
        failures.push(`${onCallAgents[index].name}: ${error}`);
        functions.logger.error(
          `Failed to send SMS to ${onCallAgents[index].name}: ${error}`
        );
      }
    });

    // Update ticket status to indicate SMS was sent
    const updateData: Record<string, any> = {
      status: "escalated_sms_sent",
      escalatedAt: admin.firestore.FieldValue.serverTimestamp(),
      escalationMethod: "sms_twilio",
      smsSentTo: onCallAgents.map((a) => ({ name: a.name, phone: a.phone })),
      smsSids: successfulSids,
    };

    if (failures.length > 0) {
      updateData.escalationFailures = failures;
    }

    await change.after.ref.update(updateData);

    // Log escalation event
    await admin.firestore().collection("escalationLogs").add({
      ticketId,
      type: "sms",
      provider: "twilio",
      agentsNotified: onCallAgents.map((a) => a.name),
      successfulSids,
      failures,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return null;
  });

/**
 * Records an escalation failure to Firestore for monitoring.
 */
async function recordFailure(ticketId: string, reason: string): Promise<void> {
  try {
    await admin.firestore().collection("escalationFailures").add({
      ticketId,
      type: "sms",
      reason,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (error) {
    functions.logger.error("Failed to record escalation failure:", error);
  }
}

/**
 * HTTP-callable function to manually trigger an escalation SMS
 * (useful for admin panel or manual override).
 */
exports.manualSmsEscalation = functions.https.onCall(async (data, context) => {
  // Verify the caller is authenticated and is a support agent
  if (!context.auth) {
    throw new functions.https.HttpsError(
      "unauthenticated",
      "You must be logged in to trigger manual escalation."
    );
  }

  const { ticketId } = data;
  if (!ticketId) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "ticketId is required."
    );
  }

  // Verify the requestor has support agent role
  const callerDoc = await admin
    .firestore()
    .collection("users")
    .doc(context.auth.uid)
    .get();

  const callerData = callerDoc.data();
  if (!callerData || !callerData.roles?.includes("support_agent")) {
    throw new functions.https.HttpsError(
      "permission-denied",
      "Only support agents can trigger manual escalation."
    );
  }

  // Get the ticket
  const ticketDoc = await admin
    .firestore()
    .collection("supportTickets")
    .doc(ticketId)
    .get();

  if (!ticketDoc.exists) {
    throw new functions.https.HttpsError("not-found", "Ticket not found.");
  }

  // We need to trigger the escalation for this ticket.
  // The simplest approach is to update the priority to 'urgent'
  // which will trigger the existing onWrite function.
  await ticketDoc.ref.update({
    priority: "urgent",
    manuallyEscalatedBy: context.auth.uid,
    manuallyEscalatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { success: true, message: `Escalation triggered for ticket ${ticketId}` };
});
