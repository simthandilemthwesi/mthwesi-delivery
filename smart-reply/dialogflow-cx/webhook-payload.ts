// Webhook Request Payload Structure (sent from Dialogflow CX to Firebase Cloud Function)
// Endpoint: https://us-central1-mthwesidelivery.cloudfunctions.net/dialogflow-webhook

interface WebhookRequest {
  detectIntentResponseId: string;
  languageCode: string;
  text: string;
  textTranscription?: string;
  triggerIntent?: string;
  sessionInfo: SessionInfo;
  pageInfo: PageInfo;
  fulfillmentInfo?: FulfillmentInfo;
  intentInfo: IntentInfo;
  messages: ResponseMessage[];
  payload: Record<string, unknown>;
  sentimentAnalysisResult?: SentimentAnalysisResult;
  diagnosticInfo: Record<string, unknown>;
}

interface SessionInfo {
  session: string; // projects/mthwesidelivery/locations/us-central1/agents/.../sessions/...
  parameters: Record<string, unknown>;
}

interface PageInfo {
  currentPage: string;
  displayName: string;
  formInfo?: FormInfo;
}

interface FormInfo {
  parameterInfo: ParameterInfo[];
}

interface ParameterInfo {
  displayName: string;
  required: boolean;
  state: string; // FILLED, INVALID, EMPTY
  value: unknown;
}

interface FulfillmentInfo {
  tag: string; // matches webhook tag defined in intent
}

interface IntentInfo {
  lastMatchedIntent: string;
  displayName: string;
  parameters: Record<string, IntentParameterValue>;
  confidence: number;
  priority: number;
}

interface IntentParameterValue {
  originalValue: string;
  resolvedValue: unknown;
}

interface ResponseMessage {
  text?: TextMessage;
  payload?: Record<string, unknown>;
  conversationSuccess?: Record<string, unknown>;
  outputAudioText?: string;
  liveAgentHandoff?: Record<string, unknown>;
  endInteraction?: boolean;
}

interface TextMessage {
  text: string[];
  allowCancellation: boolean;
  redactedText: string[];
}

interface SentimentAnalysisResult {
  score: number;
  magnitude: number;
}

// --- Webhook Response Structure ---

interface WebhookResponse {
  fulfillmentResponse?: FulfillmentResponse;
  pageInfo?: PageInfo;
  sessionInfo?: SessionInfo;
  payload?: Record<string, unknown>;
}

interface FulfillmentResponse {
  messages: ResponseMessage[];
  mergeBehavior?: 'MERGE' | 'REPLACE';
}

// Example incoming webhook payload for order status check
const exampleRequest: WebhookRequest = {
  detectIntentResponseId: "abc123-def456",
  languageCode: "en",
  text: "Where is my order ORD-001",
  sessionInfo: {
    session: "projects/mthwesidelivery/locations/us-central1/agents/abc-123/sessions/xyz-789",
    parameters: {
      orderId: "ORD-001",
      customerId: "USR-001"
    }
  },
  pageInfo: {
    currentPage: "ORDER_STATUS_PAGE",
    displayName: "Order Status Page",
    formInfo: {
      parameterInfo: [
        {
          displayName: "orderId",
          required: true,
          state: "FILLED",
          value: "ORD-001"
        }
      ]
    }
  },
  fulfillmentInfo: {
    tag: "check-order-status"
  },
  intentInfo: {
    lastMatchedIntent: "projects/mthwesidelivery/locations/us-central1/agents/abc-123/intents/order.status",
    displayName: "order.status",
    parameters: {
      orderId: {
        originalValue: "ORD-001",
        resolvedValue: "ORD-001"
      }
    },
    confidence: 0.95,
    priority: 50
  },
  messages: [
    {
      text: {
        text: ["Where is my order ORD-001"],
        allowCancellation: false,
        redactedText: ["Where is my order ORD-001"]
      }
    }
  ],
  payload: {},
  sentimentAnalysisResult: {
    score: -0.2,
    magnitude: 0.8
  },
  diagnosticInfo: {
    webhookLatencyMs: 0
  }
};

// Example response from Cloud Function back to Dialogflow
function buildOrderStatusResponse(
  orderId: string,
  status: string,
  eta: string,
  trackingUrl: string,
  sessionParams: Record<string, unknown>
): WebhookResponse {
  return {
    fulfillmentResponse: {
      messages: [
        {
          text: {
            text: [
              `Your order ${orderId} is currently: ${status}.\nEstimated delivery: ${eta}.\n\nTrack live: ${trackingUrl}\n\nIs there anything else I can help with?`
            ],
            allowCancellation: false,
            redactedText: []
          }
        }
      ],
      mergeBehavior: "REPLACE"
    },
    sessionInfo: {
      session: "",
      parameters: {
        ...sessionParams,
        lastCheckedOrder: orderId,
        lastCheckedStatus: status
      }
    },
    payload: {
      type: "order_status_response",
      orderId: orderId,
      status: status,
      eta: eta
    }
  };
}

// Example response for escalation to human agent
function buildEscalationResponse(
  ticketId: string,
  sessionParams: Record<string, unknown>
): WebhookResponse {
  return {
    fulfillmentResponse: {
      messages: [
        {
          text: {
            text: [
              `I've created a support ticket (${ticketId}) and one of our agents will be with you shortly. We've received your request and will follow up via email and SMS.`
            ],
            allowCancellation: false,
            redactedText: []
          }
        },
        {
          liveAgentHandoff: {
            handoffType: "HUMAN_AGENT"
          }
        }
      ],
      mergeBehavior: "REPLACE"
    },
    sessionInfo: {
      session: "",
      parameters: {
        ...sessionParams,
        escalated: true,
        ticketId: ticketId
      }
    }
  };
}

export {
  WebhookRequest,
  WebhookResponse,
  SessionInfo,
  IntentInfo,
  IntentParameterValue,
  ResponseMessage,
  FulfillmentResponse,
  PageInfo,
  FormInfo,
  ParameterInfo,
  SentimentAnalysisResult,
  buildOrderStatusResponse,
  buildEscalationResponse,
  exampleRequest
};
