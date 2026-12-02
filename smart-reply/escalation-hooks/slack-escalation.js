const functions = require("firebase-functions");
const admin = require("firebase-admin");
const axios = require("axios");

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

const SLACK_WEBHOOK_URL = functions.config().slack?.escalation_webhook_url || "";
const SLACK_TOKEN = functions.config().slack?.bot_token || "";
const ADMIN_BASE_URL = functions.config().app?.admin_url || "https://admin.mthwesidelivery.co.za";

/**
 * Cloud Function triggered when a support ticket is created with priority 'high' or 'urgent'.
 * Sends a rich Slack message to #support-escalations channel.
 */
exports.slackEscalation = functions.firestore
  .document("supportTickets/{ticketId}")
  .onCreate(async (snap, context) => {
    const ticket = snap.data();
    const { ticketId } = context.params;

    // Only escalate high/urgent priority tickets
    const priority = (ticket.priority || "normal").toLowerCase();
    if (priority !== "high" && priority !== "urgent") {
      functions.logger.info(
        `Skipping Slack escalation for ticket ${ticketId}: priority is ${priority}`
      );
      return null;
    }

    // Look up additional context (customer, order)
    let customerName = ticket.customerName || "Unknown Customer";
    let orderContext = "";
    let suggestedReply = "";

    try {
      if (ticket.customerId) {
        const customerDoc = await admin
          .firestore()
          .collection("users")
          .doc(ticket.customerId)
          .get();
        if (customerDoc.exists) {
          const customerData = customerDoc.data();
          customerName = customerData.displayName || customerData.name || customerName;
        }
      }

      if (ticket.orderId) {
        const orderDoc = await admin
          .firestore()
          .collection("orders")
          .doc(ticket.orderId)
          .get();
        if (orderDoc.exists) {
          const orderData = orderDoc.data();
          orderContext = `Order #${ticket.orderId} | Status: ${orderData.status || "N/A"} | Total: R${orderData.total || "N/A"}`;
        }
      }

      // Check if there's a smart reply draft with a suggested response
      if (ticket.source === "rasa_smart_reply" || ticket.source === "dialogflow") {
        const draftsSnap = await admin
          .firestore()
          .collection("smartReplyDrafts")
          .where("ticketId", "==", ticketId)
          .limit(1)
          .get();

        if (!draftsSnap.empty) {
          const draft = draftsSnap.docs[0].data();
          if (draft.suggestedResponse) {
            suggestedReply = draft.suggestedResponse;
          }
        }
      }
    } catch (err) {
      functions.logger.error("Error fetching escalation context:", err);
    }

    // Build rich Slack message
    const urgencyEmoji = priority === "urgent" ? "🚨" : "⚠️";
    const blocks = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `${urgencyEmoji} Support Escalation: ${priority.toUpperCase()}`,
          emoji: true,
        },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Ticket ID:*\n<${ADMIN_BASE_URL}/support/${ticketId}|${ticketId}>` },
          { type: "mrkdwn", text: `*Priority:*\n*${priority.toUpperCase()}*` },
        ],
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Customer:*\n${customerName}` },
          { type: "mrkdwn", text: `*Source:*\n${ticket.source || "Unknown"}` },
        ],
      },
    ];

    if (orderContext) {
      blocks.push({
        type: "section",
        text: { type: "mrkdwn", text: `*Order Context:*\n${orderContext}` },
      });
    }

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Issue Description:*\n${(ticket.description || ticket.subject || "No description provided.").substring(0, 500)}`,
      },
    });

    if (suggestedReply) {
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Suggested Reply (Smart Reply):*\n> ${suggestedReply.substring(0, 300)}`,
        },
      });
    }

    // Confidence score if available
    if (ticket.confidence !== undefined) {
      const confidencePct = (ticket.confidence * 100).toFixed(0);
      const colorEmoji = ticket.confidence >= 0.8 ? "🟢" : ticket.confidence >= 0.5 ? "🟡" : "🔴";
      blocks.push({
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `${colorEmoji} Smart Reply Confidence: ${confidencePct}%`,
          },
        ],
      });
    }

    // Action buttons
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: "View Ticket", emoji: true },
          url: `${ADMIN_BASE_URL}/support/${ticketId}`,
          style: "primary",
        },
        {
          type: "button",
          text: { type: "plain_text", text: "Assign to Me", emoji: true },
          action_id: "assign_ticket",
          value: ticketId,
        },
        {
          type: "button",
          text: { type: "plain_text", text: "Mark Urgent", emoji: true },
          style: "danger",
          action_id: "mark_urgent",
          value: ticketId,
          confirm: {
            title: { type: "plain_text", text: "Mark as Urgent?" },
            text: { type: "mrkdwn", text: `Are you sure you want to mark ticket ${ticketId} as urgent?` },
            confirm: { type: "plain_text", text: "Yes, Mark Urgent" },
            deny: { type: "plain_text", text: "Cancel" },
          },
        },
      ],
    });

    blocks.push({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `🕐 Created: ${ticket.createdAt ? new Date(ticket.createdAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" }) : "N/A"} | 📍 ${ticket.customerCity || "Location unknown"}`,
        },
      ],
    });

    const slackPayload = {
      channel: "#support-escalations",
      username: "Mthwesi Escalation Bot",
      icon_emoji: ":rotating_light:",
      text: `${urgencyEmoji} ${priority.toUpperCase()} escalation: ${ticketId} - ${ticket.subject || ticket.description || "No subject"}`,
      blocks,
    };

    try {
      if (SLACK_TOKEN) {
        const response = await axios.post(
          "https://slack.com/api/chat.postMessage",
          slackPayload,
          {
            headers: {
              Authorization: `Bearer ${SLACK_TOKEN}`,
              "Content-Type": "application/json",
            },
          }
        );
        functions.logger.info(`Slack message sent for ticket ${ticketId}:`, response.data);
      } else if (SLACK_WEBHOOK_URL) {
        const response = await axios.post(SLACK_WEBHOOK_URL, slackPayload, {
          headers: { "Content-Type": "application/json" },
        });
        functions.logger.info(`Slack webhook sent for ticket ${ticketId}:`, response.status);
      } else {
        functions.logger.warn("No Slack webhook URL or bot token configured. Skipping Slack notification.");
      }
    } catch (error) {
      functions.logger.error(`Failed to send Slack notification for ticket ${ticketId}:`, error.message);
      // Attempt to log the failure to Firestore for retry
      await admin.firestore().collection("notificationFailures").add({
        type: "slack_escalation",
        ticketId,
        error: error.message,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        retryCount: 0,
      });
    }

    return null;
  });
