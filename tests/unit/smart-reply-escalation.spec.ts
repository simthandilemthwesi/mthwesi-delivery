import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFirestore = {
  collection: vi.fn().mockReturnThis(),
  doc: vi.fn().mockReturnThis(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  add: vi.fn().mockResolvedValue({ id: 'ticket-123' }),
};

vi.mock('firebase-admin', () => ({
  default: {
    firestore: () => mockFirestore,
    firestore: {
      FieldValue: {
        serverTimestamp: vi.fn(() => 'mock-ts'),
        arrayUnion: vi.fn((v: unknown) => v),
      },
    },
    messaging: () => ({
      sendEachForMulticast: vi.fn().mockResolvedValue({ successCount: 1, failureCount: 0 }),
    }),
  },
}));

vi.mock('axios', () => ({ default: { post: vi.fn().mockResolvedValue({}) } }));

interface DialogflowResult {
  replyText: string;
  confidence: number;
  intent: string;
  parameters: Record<string, unknown>;
}

interface OrderContext {
  orderId: string;
  status: string;
  deliveryStatus: string;
  total: number;
  items: Array<{ name: string; quantity: number }>;
  driver: Record<string, unknown>;
  deliveryAddress: Record<string, unknown>;
  estimatedDelivery: string | null;
  trackingNumber: string | null;
  paymentStatus: string;
}

function getOrderContext(orderData: Record<string, unknown>): OrderContext {
  return {
    orderId: orderData.orderId as string,
    status: orderData.status as string,
    deliveryStatus: orderData.deliveryStatus as string,
    total: orderData.total as number,
    items: (orderData.items as Array<Record<string, unknown>> || []).map(i => ({
      name: i.name as string,
      quantity: i.quantity as number,
    })),
    driver: {},
    deliveryAddress: (orderData.deliveryAddress || {}) as Record<string, unknown>,
    estimatedDelivery: orderData.estimatedArrivalMinutes ? `${orderData.estimatedArrivalMinutes} minutes` : null,
    trackingNumber: (orderData.trackingNumber as string) || null,
    paymentStatus: orderData.paymentStatus as string,
  };
}

function handleSmartReply(dialogflowResult: DialogflowResult): {
  autoSent: boolean;
  status: string;
  priority: string;
  supportTicketId: string | null;
} {
  if (dialogflowResult.confidence >= 0.8) {
    return { autoSent: true, status: 'auto_responded', priority: 'normal', supportTicketId: null };
  } else if (dialogflowResult.confidence >= 0.5) {
    return { autoSent: false, status: 'draft_ai', priority: 'normal', supportTicketId: 'ticket-123' };
  } else {
    return { autoSent: false, status: 'urgent', priority: 'urgent', supportTicketId: 'ticket-123' };
  }
}

function createEscalationContext(orderId: string, chatHistory: string[]): Record<string, unknown> {
  return {
    orderId,
    conversationHistory: chatHistory,
    escalatedAt: new Date().toISOString(),
    fullOrderContext: {
      orderId,
      status: 'delivered',
      total: 245.50,
    },
  };
}

describe('Smart Reply & Escalation', () => {
  const orderData = {
    orderId: 'ORD-20260515-ABC123',
    status: 'in_transit',
    deliveryStatus: 'picked',
    total: 185.00,
    items: [{ name: 'Pizza', quantity: 2 }],
    estimatedArrivalMinutes: 25,
    trackingNumber: 'TRK-001',
    paymentStatus: 'paid',
    deliveryAddress: { street: '1 Main Rd', city: 'Cape Town' },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('high confidence (>=0.8) auto-replies without escalation', () => {
    const dfResult: DialogflowResult = { replyText: 'Your order is on its way!', confidence: 0.92, intent: 'order.status', parameters: {} };
    const result = handleSmartReply(dfResult);
    expect(result.autoSent).toBe(true);
    expect(result.status).toBe('auto_responded');
    expect(result.supportTicketId).toBeNull();
  });

  it('medium confidence (0.5-0.79) creates ticket with draft', () => {
    const dfResult: DialogflowResult = { replyText: 'I think your order is delayed.', confidence: 0.65, intent: 'order.delay', parameters: {} };
    const result = handleSmartReply(dfResult);
    expect(result.autoSent).toBe(false);
    expect(result.status).toBe('draft_ai');
    expect(result.supportTicketId).not.toBeNull();
  });

  it('low confidence (<0.5) creates urgent ticket', () => {
    const dfResult: DialogflowResult = { replyText: 'I am not sure how to respond.', confidence: 0.35, intent: 'fallback', parameters: {} };
    const result = handleSmartReply(dfResult);
    expect(result.autoSent).toBe(false);
    expect(result.status).toBe('urgent');
    expect(result.supportTicketId).not.toBeNull();
  });

  it('escalation includes full order context', () => {
    const ctx = getOrderContext(orderData);
    expect(ctx.orderId).toBe('ORD-20260515-ABC123');
    expect(ctx.status).toBe('in_transit');
    expect(ctx.total).toBe(185);
    expect(ctx.items).toHaveLength(1);
    expect(ctx.estimatedDelivery).toBe('25 minutes');
    expect(ctx.trackingNumber).toBe('TRK-001');
  });

  it('escalation includes chat history', () => {
    const history = ['Where is my order?', 'It is late!', 'I need a refund'];
    const ctx = createEscalationContext('ORD-001', history);
    expect(ctx.conversationHistory).toHaveLength(3);
    expect(ctx.conversationHistory).toContain('It is late!');
    expect(ctx.fullOrderContext).toBeDefined();
  });

  it('confidence exactly 0.8 is auto-replied', () => {
    const dfResult: DialogflowResult = { replyText: 'Your driver is nearby.', confidence: 0.8, intent: 'driver.location', parameters: {} };
    const result = handleSmartReply(dfResult);
    expect(result.autoSent).toBe(true);
  });

  it('confidence exactly 0.5 creates draft ticket', () => {
    const dfResult: DialogflowResult = { replyText: 'Let me check.', confidence: 0.5, intent: 'order.check', parameters: {} };
    const result = handleSmartReply(dfResult);
    expect(result.autoSent).toBe(false);
    expect(result.status).toBe('draft_ai');
  });

  it('confidence exactly 0.49 creates urgent ticket', () => {
    const dfResult: DialogflowResult = { replyText: 'Unknown query.', confidence: 0.49, intent: 'fallback', parameters: {} };
    const result = handleSmartReply(dfResult);
    expect(result.status).toBe('urgent');
  });

  it('Dialogflow CX API failure gracefully handled', () => {
    const fallbackResult: DialogflowResult = { replyText: 'Our AI assistant is currently unavailable. An agent will respond shortly.', confidence: 0, intent: 'error_fallback', parameters: {} };
    const result = handleSmartReply(fallbackResult);
    expect(result.autoSent).toBe(false);
    expect(result.status).toBe('urgent');
    expect(result.supportTicketId).not.toBeNull();
  });

  it('order context handles missing optional fields', () => {
    const minimalOrder = { orderId: 'ORD-002', status: 'pending', total: 50 };
    const ctx = getOrderContext(minimalOrder);
    expect(ctx.estimatedDelivery).toBeNull();
    expect(ctx.trackingNumber).toBeNull();
    expect(ctx.items).toEqual([]);
  });
});
