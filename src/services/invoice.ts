/**
 * GST invoice PDF, built from the order's price snapshot (PRD 10.4).
 * Prices are GST-inclusive. Same state as the seller (or office collection) = CGST + SGST,
 * otherwise IGST.
 * How the KC-paid share is taxed is a setting (INVOICE_KC_TREATMENT) until the CA confirms.
 */
import PDFDocument from 'pdfkit';
import { config } from '../config.js';
import type { OrderT } from '../models.js';

const inr = (paise: number) => `Rs ${(paise / 100).toFixed(2)}`;

export type KcTreatment = 'full_price' | 'discount';

export interface InvoiceLine {
  name: string;
  hsn: string;
  qty: number;
  rate: number;
  /** GST-inclusive rupee price of the line. */
  grossPaise: number;
  /** Part of the line paid with KC and treated as a discount (0 in full_price mode). */
  kcDiscountPaise: number;
  taxablePaise: number;
  taxPaise: number;
}

/**
 * One line per item plus delivery. Prices are GST-inclusive, so tax is taken out of the price:
 * taxable = value * 100 / (100 + rate).
 * In discount mode the money actually paid is spread over the lines in proportion to their price,
 * using running totals so the lines add up to the money paid exactly, to the paisa.
 */
export function invoiceLines(order: OrderT, treatment: KcTreatment = config.INVOICE_KC_TREATMENT): InvoiceLine[] {
  const raw = order.items.map((i) => ({ name: i.name!, hsn: i.hsnCode ?? '', qty: i.qty, grossPaise: i.pricePaise * i.qty, rate: i.gstRatePct ?? 18 }));
  if (order.totals.deliveryPaise) raw.push({ name: 'Delivery', hsn: '996812', qty: 1, grossPaise: order.totals.deliveryPaise, rate: 18 });

  const total = raw.reduce((t, l) => t + l.grossPaise, 0);
  const money = Math.min(order.totals.moneyPaise ?? total, total);
  let runningGross = 0;
  let runningPaid = 0;
  return raw.map((l) => {
    let value = l.grossPaise;
    if (treatment === 'discount' && total > 0) {
      runningGross += l.grossPaise;
      const paidUpToHere = Math.round((runningGross * money) / total);
      value = paidUpToHere - runningPaid;
      runningPaid = paidUpToHere;
    }
    const taxable = Math.round((value * 100) / (100 + l.rate));
    return { ...l, kcDiscountPaise: l.grossPaise - value, taxablePaise: taxable, taxPaise: value - taxable };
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

    const discountMode = lines.some((l) => l.kcDiscountPaise > 0);
    let total = 0;
    let tax = 0;
    for (const l of lines) {
      total += l.grossPaise - l.kcDiscountPaise;
      tax += l.taxPaise;
      const taxText = intraState
        ? `CGST ${l.rate / 2}% ${inr(Math.floor(l.taxPaise / 2))} + SGST ${l.rate / 2}% ${inr(Math.ceil(l.taxPaise / 2))}`
        : `IGST ${l.rate}% ${inr(l.taxPaise)}`;
      doc.text(`${l.name}  (HSN ${l.hsn || '-'})  x${l.qty}`);
      if (discountMode) doc.text(`   Price ${inr(l.grossPaise)} · KarmaCoins discount ${inr(l.kcDiscountPaise)}`);
      doc.text(`   Taxable ${inr(l.taxablePaise)} · ${taxText} · Total ${inr(l.grossPaise - l.kcDiscountPaise)}`);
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
