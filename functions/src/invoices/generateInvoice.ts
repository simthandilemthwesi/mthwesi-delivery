import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import { https } from 'firebase-functions/v1';
import { z } from 'zod';
import * as logger from 'firebase-functions/logger';
import { format } from 'date-fns';
import * as crypto from 'crypto';

const firestore = admin.firestore();
const storage = admin.storage();
const FieldValue = admin.firestore.FieldValue;

const GenerateInvoiceSchema = z.object({
  orderId: z.string().min(1),
});

type GenerateInvoiceInput = z.infer<typeof GenerateInvoiceSchema>;

function generateInvoiceNumber(): string {
  const datePart = format(new Date(), 'yyyyMMdd');
  const randomPart = crypto.randomInt(10000, 99999);
  return `INV-${datePart}-${randomPart}`;
}

interface InvoiceData {
  invoiceNumber: string;
  orderId: string;
  customerName: string;
  customerEmail: string;
  customerAddress: Record<string, unknown>;
  merchantName: string;
  merchantAddress: Record<string, unknown>;
  merchantTaxId: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    tax: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discount: number;
  taxTotal: number;
  total: number;
  currency: string;
  orderDate: string;
  deliveryDate: string;
  paymentMethod: string;
  paymentStatus: string;
  notes: string;
}

function buildInvoiceHtml(invoice: InvoiceData): string {
  const itemRows = invoice.items
    .map(
      (item) => `
    <tr>
      <td style="padding: 8px; border-bottom: 1px solid #ddd;">${item.name}</td>
      <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: center;">${item.quantity}</td>
      <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">R ${item.unitPrice.toFixed(2)}</td>
      <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">R ${item.subtotal.toFixed(2)}</td>
      <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">R ${item.tax.toFixed(2)}</td>
    </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Invoice ${invoice.invoiceNumber}</title></head>
<body style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; color: #333;">
  <div style="text-align: center; margin-bottom: 30px; padding-bottom: 20px; border-bottom: 2px solid #e74c3c;">
    <h1 style="color: #e74c3c; margin: 0;">MthwesiDelivery</h1>
    <p style="color: #666; margin: 5px 0;">Your Trusted Delivery Partner</p>
  </div>

  <h2 style="color: #333; margin-bottom: 5px;">INVOICE</h2>
  <p style="color: #666; margin-top: 0;"><strong>${invoice.invoiceNumber}</strong></p>

  <table style="width: 100%; margin-bottom: 20px;">
    <tr>
      <td style="width: 50%; vertical-align: top;">
        <h3 style="margin-bottom: 5px;">Bill To:</h3>
        <p style="margin: 2px 0;">${invoice.customerName}</p>
        <p style="margin: 2px 0;">${invoice.customerEmail}</p>
        <p style="margin: 2px 0;">${invoice.customerAddress?.street || ''}</p>
        <p style="margin: 2px 0;">${invoice.customerAddress?.suburb || ''}, ${invoice.customerAddress?.city || ''}</p>
      </td>
      <td style="width: 50%; vertical-align: top;">
        <h3 style="margin-bottom: 5px;">From:</h3>
        <p style="margin: 2px 0;">${invoice.merchantName}</p>
        <p style="margin: 2px 0;">${invoice.merchantAddress?.street || ''}</p>
        <p style="margin: 2px 0;">${invoice.merchantAddress?.city || ''}</p>
        <p style="margin: 2px 0;">Tax ID: ${invoice.merchantTaxId}</p>
      </td>
    </tr>
  </table>

  <table style="width: 100%; margin-bottom: 20px; font-size: 14px;">
    <tr>
      <td><strong>Order Date:</strong> ${invoice.orderDate}</td>
      <td><strong>Delivery Date:</strong> ${invoice.deliveryDate}</td>
    </tr>
    <tr>
      <td><strong>Payment Method:</strong> ${invoice.paymentMethod}</td>
      <td><strong>Payment Status:</strong> ${invoice.paymentStatus}</td>
    </tr>
  </table>

  <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
    <thead>
      <tr style="background-color: #f5f5f5;">
        <th style="padding: 10px; text-align: left; border-bottom: 2px solid #ddd;">Item</th>
        <th style="padding: 10px; text-align: center; border-bottom: 2px solid #ddd;">Qty</th>
        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #ddd;">Unit Price</th>
        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #ddd;">Subtotal</th>
        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #ddd;">VAT (15%)</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>

  <table style="width: 100%; max-width: 400px; margin-left: auto;">
    <tr><td style="padding: 5px;"><strong>Subtotal:</strong></td><td style="padding: 5px; text-align: right;">R ${invoice.subtotal.toFixed(2)}</td></tr>
    <tr><td style="padding: 5px;">Delivery Fee:</td><td style="padding: 5px; text-align: right;">R ${invoice.deliveryFee.toFixed(2)}</td></tr>
    <tr><td style="padding: 5px;">Service Fee:</td><td style="padding: 5px; text-align: right;">R ${invoice.serviceFee.toFixed(2)}</td></tr>
    ${invoice.discount > 0 ? `<tr><td style="padding: 5px; color: #27ae60;">Discount:</td><td style="padding: 5px; text-align: right; color: #27ae60;">-R ${invoice.discount.toFixed(2)}</td></tr>` : ''}
    <tr><td style="padding: 5px;">VAT Total:</td><td style="padding: 5px; text-align: right;">R ${invoice.taxTotal.toFixed(2)}</td></tr>
    <tr style="font-size: 18px; font-weight: bold;">
      <td style="padding: 10px; border-top: 2px solid #333;">Total Due:</td>
      <td style="padding: 10px; border-top: 2px solid #333; text-align: right;">R ${invoice.total.toFixed(2)}</td>
    </tr>
  </table>

  ${invoice.notes ? `<p style="margin-top: 30px; padding: 15px; background-color: #fff3cd; border-radius: 4px;"><strong>Notes:</strong> ${invoice.notes}</p>` : ''}

  <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #999; text-align: center;">
    <p>MthwesiDelivery (Pty) Ltd | VAT: 1234567890</p>
    <p>${invoice.invoiceNumber} | Generated on ${format(new Date(), 'yyyy-MM-dd HH:mm')}</p>
    <p>Thank you for choosing MthwesiDelivery!</p>
  </div>
</body></html>`;
}

async function uploadPdfToStorage(
  invoiceNumber: string,
  pdfBuffer: Buffer
): Promise<string> {
  const bucket = storage.bucket();
  const filePath = `invoices/${invoiceNumber}.pdf`;
  const file = bucket.file(filePath);

  await file.save(pdfBuffer, {
    contentType: 'application/pdf',
    metadata: {
      metadata: {
        invoiceNumber,
        generatedAt: new Date().toISOString(),
      },
    },
  });

  const [url] = await file.getSignedUrl({
    action: 'read',
    expires: Date.now() + 365 * 24 * 60 * 60 * 1000,
  });

  return url;
}

async function generatePdfWithPuppeteer(html: string): Promise<Buffer> {
  try {
    const puppeteer = require('puppeteer');
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      margin: { top: '20px', right: '20px', bottom: '20px', left: '20px' },
      printBackground: true,
    });

    await browser.close();
    return pdfBuffer;
  } catch (error) {
    logger.error('Puppeteer PDF generation failed, falling back to html-pdf-node', { error });

    const htmlPdf = require('html-pdf-node');
    const pdfBuffer = await htmlPdf.generatePdf({ content: html }, { format: 'A4' });
    return pdfBuffer;
  }
}

export const generateInvoice = https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new https.HttpsError('unauthenticated', 'You must be logged in');
  }

  const callerUid = context.auth.uid;

  try {
    const input = GenerateInvoiceSchema.parse(data);

    const orderDoc = await firestore.collection('orders').doc(input.orderId).get();
    if (!orderDoc.exists) {
      throw new https.HttpsError('not-found', 'Order not found');
    }

    const orderData = orderDoc.data()!;

    const userDoc = await firestore.collection('users').doc(orderData.uid).get();
    const userData = userDoc.data();

    const merchantDoc = await firestore.collection('users').doc(orderData.merchantId).get();
    const merchantData = merchantDoc.data();

    const invoiceNumber = generateInvoiceNumber();

    const invoiceData: InvoiceData = {
      invoiceNumber,
      orderId: input.orderId,
      customerName: userData?.displayName || userData?.email || 'Customer',
      customerEmail: userData?.email || '',
      customerAddress: orderData.deliveryAddress || {},
      merchantName: merchantData?.displayName || merchantData?.businessName || 'Merchant',
      merchantAddress: orderData.pickupAddress || merchantData?.address || {},
      merchantTaxId: merchantData?.taxId || merchantData?.vatNumber || 'N/A',
      items: (orderData.items || []).map((item: Record<string, unknown>) => ({
        name: item.name as string,
        quantity: item.quantity as number,
        unitPrice: item.unitPrice as number,
        subtotal: item.subtotal as number,
        tax: item.tax as number,
      })),
      subtotal: orderData.subtotal || 0,
      deliveryFee: orderData.deliveryFee || 0,
      serviceFee: orderData.serviceFee || 0,
      discount: orderData.discount || 0,
      taxTotal: orderData.tax || 0,
      total: orderData.total || 0,
      currency: 'ZAR',
      orderDate: orderData.createdAt
        ? format(orderData.createdAt.toDate(), 'yyyy-MM-dd HH:mm')
        : format(new Date(), 'yyyy-MM-dd HH:mm'),
      deliveryDate: orderData.deliveredAt
        ? format(orderData.deliveredAt.toDate(), 'yyyy-MM-dd HH:mm')
        : 'N/A',
      paymentMethod: orderData.paymentMethod || 'N/A',
      paymentStatus: orderData.paymentStatus || 'N/A',
      notes: orderData.notes || '',
    };

    const html = buildInvoiceHtml(invoiceData);
    const pdfBuffer = await generatePdfWithPuppeteer(html);
    const downloadUrl = await uploadPdfToStorage(invoiceNumber, pdfBuffer);

    const invoiceRef = firestore.collection('invoices').doc(input.orderId);
    await invoiceRef.set({
      invoiceNumber,
      orderId: input.orderId,
      uid: orderData.uid,
      merchantId: orderData.merchantId,
      pdfUrl: downloadUrl,
      storagePath: `invoices/${invoiceNumber}.pdf`,
      data: invoiceData,
      status: 'generated',
      generatedAt: FieldValue.serverTimestamp(),
      emailed: false,
    });

    logger.info('Invoice generated successfully', {
      invoiceNumber,
      orderId: input.orderId,
      pdfUrl: downloadUrl,
    });

    return {
      success: true,
      invoiceNumber,
      orderId: input.orderId,
      pdfUrl: downloadUrl,
      total: invoiceData.total,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new https.HttpsError('invalid-argument', 'Invalid input data', error.errors);
    }

    if (error instanceof https.HttpsError) {
      throw error;
    }

    logger.error('Error generating invoice', { error });
    throw new https.HttpsError('internal', 'Failed to generate invoice');
  }
});
