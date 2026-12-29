import { describe, expect, it } from 'vitest';
import { invoiceLines, renderInvoice } from '../src/services/invoice.js';
import type { OrderT } from '../src/models.js';

/** A minimal order: only the fields the invoice reads. */
function order(opts: { items: { pricePaise: number; qty?: number; gst?: number }[]; deliveryPaise?: number; moneyPaise?: number; kcUsed?: number }): OrderT {
  const items = opts.items.map((i, n) => ({ name: `Item ${n + 1}`, hsnCode: '1234', qty: i.qty ?? 1, pricePaise: i.pricePaise, kcPrice: 0, gstRatePct: i.gst ?? 18 }));
  const totalPaise = items.reduce((t, i) => t + i.pricePaise * i.qty, 0) + (opts.deliveryPaise ?? 0);
  return {
    orderNumber: 'KH-TEST',
    invoiceNumber: 'KH/2026-27/000001',
    fulfilment: 'collect',
    items,
    totals: { deliveryPaise: opts.deliveryPaise ?? 0, totalPaise, moneyPaise: opts.moneyPaise ?? totalPaise, kcUsed: opts.kcUsed ?? 0 },
    payment: {},
  } as unknown as OrderT;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('invoice lines', () => {
  it('takes GST out of a GST-inclusive price', () => {
    const [l] = invoiceLines(order({ items: [{ pricePaise: 118_00 }] }), 'full_price');
    expect(l.taxablePaise).toBe(100_00);
    expect(l.taxPaise).toBe(18_00);
  });

  it('adds delivery as its own line at 18%', () => {
    const lines = invoiceLines(order({ items: [{ pricePaise: 500_00 }], deliveryPaise: 59_00 }), 'full_price');
    expect(lines.map((l) => l.name)).toEqual(['Item 1', 'Delivery']);
    expect(lines[1].taxablePaise).toBe(50_00);
  });

  it('full_price: taxes the whole price even when KC paid part of it', () => {
    const lines = invoiceLines(order({ items: [{ pricePaise: 1000_00 }], moneyPaise: 400_00, kcUsed: 600 }), 'full_price');
    expect(lines[0].kcDiscountPaise).toBe(0);
    expect(lines[0].taxablePaise + lines[0].taxPaise).toBe(1000_00);
  });

  it('discount: taxes only the money paid, and the lines add up to it to the paisa', () => {
    const o = order({ items: [{ pricePaise: 333_33 }, { pricePaise: 777_77, qty: 2, gst: 12 }], deliveryPaise: 49_00, moneyPaise: 1000_01, kcUsed: 937 });
    const lines = invoiceLines(o, 'discount');
    expect(sum(lines.map((l) => l.taxablePaise + l.taxPaise))).toBe(1000_01);
    expect(sum(lines.map((l) => l.grossPaise - l.kcDiscountPaise))).toBe(1000_01);
    for (const l of lines) expect(l.kcDiscountPaise).toBeGreaterThanOrEqual(0);
  });

  it('discount: an order paid fully with KC has no taxable value', () => {
    const lines = invoiceLines(order({ items: [{ pricePaise: 250_00 }], moneyPaise: 0, kcUsed: 250 }), 'discount');
    expect(lines[0].taxablePaise).toBe(0);
    expect(lines[0].kcDiscountPaise).toBe(250_00);
  });

  it('both modes agree when no KC was used', () => {
    const o = order({ items: [{ pricePaise: 199_99, qty: 3 }], deliveryPaise: 40_00 });
    expect(invoiceLines(o, 'discount')).toEqual(invoiceLines(o, 'full_price'));
  });
});

describe('invoice PDF', () => {
  it('renders a PDF', async () => {
    const pdf = await renderInvoice(order({ items: [{ pricePaise: 500_00 }], moneyPaise: 200_00, kcUsed: 300 }));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
