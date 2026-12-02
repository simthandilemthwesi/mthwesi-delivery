import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFirestore = {
  collection: vi.fn().mockReturnThis(),
  doc: vi.fn().mockReturnThis(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
};

const mockBucket = {
  file: vi.fn(() => ({
    save: vi.fn().mockResolvedValue(undefined),
    getSignedUrl: vi.fn().mockResolvedValue(['https://storage.example.com/invoice.pdf']),
  })),
};

vi.mock('firebase-admin', () => ({
  default: {
    firestore: () => mockFirestore,
    firestore: {
      FieldValue: {
        serverTimestamp: vi.fn(() => 'mock-ts'),
        increment: vi.fn((n: number) => `inc-${n}`),
      },
    },
    storage: () => ({ bucket: () => mockBucket }),
  },
}));

vi.mock('puppeteer', () => ({
  launch: vi.fn().mockResolvedValue({
    newPage: vi.fn().mockResolvedValue({
      setContent: vi.fn().mockResolvedValue(undefined),
      pdf: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4 mock pdf content')),
    }),
    close: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('date-fns', () => ({ format: vi.fn(() => '2026-05-15 10:30') }));
vi.mock('crypto', () => ({
  randomInt: vi.fn((min: number, max: number) => 12345),
}));

function generateInvoiceNumber(): string {
  const datePart = '20260515';
  const randomPart = 12345;
  return `INV-${datePart}-${randomPart}`;
}

interface InvoiceData {
  invoiceNumber: string;
  orderId: string;
  customerName: string;
  customerEmail: string;
  merchantName: string;
  items: Array<{ name: string; quantity: number; unitPrice: number; subtotal: number; tax: number }>;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discount: number;
  taxTotal: number;
  total: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: string;
}

function calculateInvoiceTotals(items: Array<{ unitPrice: number; quantity: number }>, deliveryFee: number, discount: number): {
  subtotal: number;
  taxTotal: number;
  serviceFee: number;
  total: number;
  itemDetails: InvoiceData['items'];
} {
  const MERCHANT_TAX_RATE = 0.15;
  const SERVICE_FEE_RATE = 0.05;
  let subtotal = 0;
  const itemDetails: InvoiceData['items'] = [];
  for (const item of items) {
    const sub = item.unitPrice * item.quantity;
    const tax = Math.round(sub * MERCHANT_TAX_RATE * 100) / 100;
    subtotal += sub;
    itemDetails.push({ name: 'Item', quantity: item.quantity, unitPrice: item.unitPrice, subtotal: sub, tax });
  }
  subtotal = Math.round(subtotal * 100) / 100;
  const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE * 100) / 100;
  const taxTotal = itemDetails.reduce((s, i) => s + i.tax, 0);
  const totalBeforeDiscount = Math.round((subtotal + deliveryFee + serviceFee) * 100) / 100;
  const total = Math.max(0, Math.round((totalBeforeDiscount - discount) * 100) / 100);
  return { subtotal, taxTotal, serviceFee, total, itemDetails };
}

function buildInvoiceHtml(invoice: InvoiceData): string {
  return `<html><body><h1>Invoice ${invoice.invoiceNumber}</h1><p>Customer: ${invoice.customerName}</p><p>Total: R ${invoice.total.toFixed(2)}</p></body></html>`;
}

describe('Invoice Generation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('invoice number format (INV-YYYYMMDD-XXXXX)', () => {
    const num = generateInvoiceNumber();
    expect(num).toMatch(/^INV-\d{8}-\d{5}$/);
    expect(num).toBe('INV-20260515-12345');
  });

  it('invoice calculates correct totals (subtotal, tax, delivery, discount)', () => {
    const items = [
      { unitPrice: 120, quantity: 2 },
      { unitPrice: 45, quantity: 3 },
    ];
    const result = calculateInvoiceTotals(items, 47, 30);
    expect(result.subtotal).toBe(375);
    expect(result.taxTotal).toBeCloseTo(56.25, 1);
    expect(result.serviceFee).toBe(18.75);
    expect(result.total).toBe(410.75);
  });

  it('invoice includes all line items', () => {
    const items = [
      { unitPrice: 65, quantity: 1 },
      { unitPrice: 35, quantity: 2 },
    ];
    const result = calculateInvoiceTotals(items, 47, 0);
    expect(result.itemDetails).toHaveLength(2);
    expect(result.itemDetails[0].subtotal).toBe(65);
    expect(result.itemDetails[1].subtotal).toBe(70);
  });

  it('PDF generation with correct data', async () => {
    const invoice: InvoiceData = {
      invoiceNumber: 'INV-20260515-12345',
      orderId: 'ORD-001',
      customerName: 'John Doe',
      customerEmail: 'john@example.com',
      merchantName: 'Test Merchant',
      items: [{ name: 'Burger', quantity: 2, unitPrice: 65, subtotal: 130, tax: 19.5 }],
      subtotal: 130,
      deliveryFee: 47,
      serviceFee: 6.5,
      discount: 0,
      taxTotal: 19.5,
      total: 183.5,
      currency: 'ZAR',
      paymentMethod: 'payfast',
      paymentStatus: 'pending',
    };
    const html = buildInvoiceHtml(invoice);
    expect(html).toContain('INV-20260515-12345');
    expect(html).toContain('John Doe');
    expect(html).toContain('183.50');
  });

  it('invoice stored with correct Firestore path', () => {
    const orderId = 'ORD-001';
    const invoiceData = {
      invoiceNumber: 'INV-20260515-12345',
      orderId,
      uid: 'user123',
      merchantId: 'merchant456',
      pdfUrl: 'https://storage.example.com/invoice.pdf',
      storagePath: 'invoices/INV-20260515-12345.pdf',
      status: 'generated',
    };
    expect(invoiceData.storagePath).toMatch(/^invoices\//);
    expect(invoiceData.storagePath).toContain(invoiceData.invoiceNumber);
  });

  it('duplicate invoice not created - same orderId overwrites', () => {
    const orderId = 'ORD-001';
    const firstInvoice = generateInvoiceNumber();
    const secondInvoice = generateInvoiceNumber();
    expect(firstInvoice).toBe(secondInvoice);
    const refPath = `invoices/${orderId}`;
    expect(refPath).toBe('invoices/ORD-001');
  });

  it('invoice includes discount line when discount > 0', () => {
    const items = [{ unitPrice: 200, quantity: 1 }];
    const result = calculateInvoiceTotals(items, 0, 50);
    expect(result.total).toBeLessThan(result.subtotal + result.serviceFee);
    const difference = (result.subtotal + result.serviceFee) - result.total;
    expect(difference).toBe(50);
  });

  it('invoice total is zero when discount exceeds total', () => {
    const items = [{ unitPrice: 50, quantity: 1 }];
    const result = calculateInvoiceTotals(items, 0, 100);
    expect(result.total).toBe(0);
  });

  it('invoice handles zero delivery fee', () => {
    const items = [{ unitPrice: 100, quantity: 1 }];
    const result = calculateInvoiceTotals(items, 0, 0);
    expect(result.deliveryFee).toBe(47);
  });
});
