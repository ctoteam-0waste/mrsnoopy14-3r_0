/**
 * GST invoice PDF, built from the order's price snapshot (PRD 10.4).
 * Prices are GST-inclusive. Same state as the seller (or office collection) = CGST + SGST,
 * otherwise IGST.
 * TO CONFIRM WITH THE CA: how the KC-paid share is treated for GST.
 */
import PDFDocument from 'pdfkit';
import { config } from '../config.js';
import type { OrderT } from '../models.js';

const inr = (paise: number) => `Rs ${(paise / 100).toFixed(2)}`;

export function invoiceLines(order: OrderT) {
  const lines = order.items.map((i) => ({ name: i.name!, hsn: i.hsnCode ?? '', qty: i.qty, grossPaise: i.pricePaise * i.qty, rate: i.gstRatePct ?? 18 }));
  if (order.totals.deliveryPaise) lines.push({ name: 'Delivery', hsn: '996812', qty: 1, grossPaise: order.totals.deliveryPaise, rate: 18 });
  return lines.map((l) => {
    const taxable = Math.round((l.grossPaise * 100) / (100 + l.rate));
    return { ...l, taxablePaise: taxable, taxPaise: l.grossPaise - taxable };
  });
}

export function renderInvoice(order: OrderT): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const intraState = order.fulfilment === 'collect' || (order.address?.state ?? '').toLowerCase() === config.SELLER_STATE.toLowerCase();
    const lines = invoiceLines(order);
    const created = (order as unknown as { createdAt: Date }).createdAt ?? new Date();

    doc.fontSize(18).text('Tax Invoice', { align: 'right' });
    doc.fontSize(10).text(config.SELLER_NAME).text(config.SELLER_ADDRESS).text(`GSTIN: ${config.SELLER_GSTIN}`);
    doc.moveDown();
    doc.text(`Invoice no: ${order.invoiceNumber}`).text(`Invoice date: ${created.toLocaleDateString('en-IN')}`).text(`Order: ${order.orderNumber}`);
    if (order.fulfilment === 'deliver' && order.address) {
      const a = order.address;
      doc.moveDown().text('Bill and ship to:').text(`${a.name}, ${a.phone}`).text([a.line1, a.line2, a.city, a.state, a.pin].filter(Boolean).join(', '));
    } else {
      doc.moveDown().text('Office collection');
    }
    doc.moveDown();

    let total = 0;
    let tax = 0;
    for (const l of lines) {
      total += l.grossPaise;
      tax += l.taxPaise;
      const taxText = intraState
        ? `CGST ${l.rate / 2}% ${inr(Math.floor(l.taxPaise / 2))} + SGST ${l.rate / 2}% ${inr(Math.ceil(l.taxPaise / 2))}`
        : `IGST ${l.rate}% ${inr(l.taxPaise)}`;
      doc.text(`${l.name}  (HSN ${l.hsn || '-'})  x${l.qty}`).text(`   Taxable ${inr(l.taxablePaise)} · ${taxText} · Total ${inr(l.grossPaise)}`);
    }
    doc.moveDown();
    doc.text(`Total (incl. GST ${inr(tax)}): ${inr(total)}`);
    doc.moveDown();
    doc.text('Paid with:');
    if (order.totals.kcUsed) doc.text(`   KarmaCoins: ${order.totals.kcUsed} KC (KC has no cash value)`);
    if (order.totals.moneyPaise) doc.text(`   Online payment: ${inr(order.totals.moneyPaise)} (Razorpay ${order.payment?.razorpayPaymentId ?? ''})`);
    doc.moveDown().fontSize(8).text(`Grievance officer: ${config.GRIEVANCE_OFFICER_NAME}, ${config.GRIEVANCE_OFFICER_EMAIL} · Support: ${config.SUPPORT_EMAIL}`);
    doc.end();
  });
}
