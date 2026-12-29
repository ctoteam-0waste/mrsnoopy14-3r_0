import { Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { karmaverse } from '../integrations/karmaverse.js';
import { Order, PinCode, Product, getSettings } from '../models.js';
import { MIN_ONLINE_PAYMENT_PAISE, moneyForKc, payMode, rupees, type PayMode } from '../lib/pricing.js';

export const CartInput = z.object({
  items: z
    .array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(10) }))
    .min(1)
    .max(20),
  fulfilment: z.enum(['collect', 'deliver']),
  pin: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  /** Omit to use as much KC as the balance allows. */
  kcToUse: z.number().int().min(0).optional(),
});
export type CartInputT = z.infer<typeof CartInput>;

export interface QuoteIssue {
  code: string;
  message: string;
  productId?: string;
  blocking: boolean;
}

export interface QuoteLine {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  qty: number;
  kcPrice: number;
  pricePaise: number;
  gstRatePct: number;
  hsnCode: string;
  requiresApproval: boolean;
}

export interface Quote {
  lines: QuoteLine[];
  fulfilment: 'collect' | 'deliver';
  delivery: { chargeKc: number; chargePaise: number; serviceable: boolean | null; freeForSubscriber: boolean };
  totals: {
    itemsKc: number;
    itemsPaise: number;
    deliveryKc: number;
    deliveryPaise: number;
    totalKc: number;
    totalPaise: number;
    kcUsed: number;
    moneyPaise: number;
  };
  payMode: PayMode;
  balanceKc: number;
  maxKcUsable: number;
  requiresApproval: boolean;
  issues: QuoteIssue[];
}

const LIVE_ORDER_STATUSES = ['pending_payment', 'placed', 'confirmed', 'packed', 'ready_for_collection', 'shipped', 'collected', 'delivered'];

export async function boughtQty(userId: string, productId: string) {
  const rows = await Order.aggregate<{ n: number }>([
    { $match: { userId, status: { $in: LIVE_ORDER_STATUSES } } },
    { $unwind: '$items' },
    { $match: { 'items.productId': new Types.ObjectId(productId) } },
    { $group: { _id: null, n: { $sum: '$items.qty' } } },
  ]);
  return rows[0]?.n ?? 0;
}

export async function isServiceable(pin: string) {
  const p = await PinCode.findOne({ pin }).lean();
  return !!p?.serviceable;
}

export function mergeLines(items: CartInputT['items']) {
  const m = new Map<string, number>();
  for (const i of items) m.set(i.productId, (m.get(i.productId) ?? 0) + i.qty);
  return [...m.entries()].map(([productId, qty]) => ({ productId, qty })).sort((a, b) => a.productId.localeCompare(b.productId));
}

/** Server-side price check for cart and checkout. The app never decides prices. */
export async function buildQuote(userId: string, input: CartInputT): Promise<Quote> {
  const merged = mergeLines(input.items);
  const ids = merged.map((l) => l.productId).filter((id) => isValidObjectId(id));
  const products = await Product.find({ _id: { $in: ids } }).lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const issues: QuoteIssue[] = [];
  const lines: QuoteLine[] = [];

  for (const l of merged) {
    const p = byId.get(l.productId);
    if (!p || p.status !== 'live') {
      issues.push({ code: 'UNAVAILABLE', productId: l.productId, message: 'This item is no longer available. Remove it to continue.', blocking: true });
      continue;
    }
    if (p.stock < l.qty) {
      issues.push({
        code: 'SOLD_OUT',
        productId: l.productId,
        message: p.stock === 0 ? `${p.name} just sold out. Remove it to continue.` : `Only ${p.stock} ${p.name} left.`,
        blocking: true,
      });
    }
    if (input.fulfilment === 'deliver' && !p.deliverable) {
      issues.push({ code: 'NOT_DELIVERABLE', productId: l.productId, message: `${p.name} can't be delivered.`, blocking: true });
    }
    if (p.maxPerUser != null) {
      const bought = await boughtQty(userId, l.productId);
      if (bought + l.qty > p.maxPerUser) {
        issues.push({ code: 'LIMIT_REACHED', productId: l.productId, message: `You can buy ${p.maxPerUser} ${p.name} per account.`, blocking: true });
      }
    }
    lines.push({
      productId: l.productId,
      slug: p.slug,
      name: p.name,
      image: p.images[0] ?? null,
      qty: l.qty,
      kcPrice: p.kcPrice,
      pricePaise: p.pricePaise,
      gstRatePct: p.gstRatePct ?? 18,
      hsnCode: p.hsnCode ?? '',
      requiresApproval: !!p.requiresApproval,
    });
  }

  const delivery: Quote['delivery'] = { chargeKc: 0, chargePaise: 0, serviceable: null, freeForSubscriber: false };
  if (input.fulfilment === 'deliver') {
    if (!input.pin) {
      issues.push({ code: 'PIN_REQUIRED', message: 'Enter a PIN code for delivery.', blocking: true });
    } else {
      delivery.serviceable = await isServiceable(input.pin);
      if (!delivery.serviceable) {
        issues.push({ code: 'PIN_NOT_SERVICEABLE', message: "We don't deliver to this PIN yet. You can collect from our office.", blocking: true });
      }
    }
    if (await karmaverse.isSubscriber(userId)) {
      delivery.freeForSubscriber = true;
    } else {
      const s = await getSettings();
      delivery.chargeKc = s.deliveryChargeKc;
      delivery.chargePaise = s.deliveryChargePaise;
    }
  }

  const itemsKc = lines.reduce((a, l) => a + l.kcPrice * l.qty, 0);
  const itemsPaise = lines.reduce((a, l) => a + l.pricePaise * l.qty, 0);
  const totalKc = itemsKc + delivery.chargeKc;
  const totalPaise = itemsPaise + delivery.chargePaise;

  const balanceKc = await karmaverse.getBalance(userId);
  const maxKcUsable = Math.min(balanceKc, totalKc);
  const requested = input.kcToUse ?? maxKcUsable;
  if (requested > totalKc) {
    issues.push({ code: 'KC_OVER_TOTAL', message: `You can use up to ${totalKc} KC on this order.`, blocking: true });
  } else if (requested > balanceKc) {
    const money = moneyForKc(totalKc, totalPaise, maxKcUsable);
    issues.push({ code: 'NOT_ENOUGH_KC', message: `Use ${maxKcUsable} KC and pay ${rupees(money)} for the rest.`, blocking: true });
  }
  const kcUsed = Math.min(requested, maxKcUsable);
  const moneyPaise = moneyForKc(totalKc, totalPaise, kcUsed);
  if (moneyPaise > 0 && moneyPaise < MIN_ONLINE_PAYMENT_PAISE) {
    issues.push({ code: 'MIN_PAYMENT', message: 'Online payments must be at least ₹1. Use a little more KC or a little less.', blocking: true });
  }

  return {
    lines,
    fulfilment: input.fulfilment,
    delivery,
    totals: { itemsKc, itemsPaise, deliveryKc: delivery.chargeKc, deliveryPaise: delivery.chargePaise, totalKc, totalPaise, kcUsed, moneyPaise },
    payMode: payMode(totalKc, kcUsed),
    balanceKc,
    maxKcUsable,
    requiresApproval: lines.some((l) => l.requiresApproval),
    issues,
  };
}
