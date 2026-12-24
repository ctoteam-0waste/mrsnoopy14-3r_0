/**
 * Order lifecycle (PRD section 8):
 *   placeOrder -> pending_payment -> placed (paid) | payment_failed (everything released)
 *   placed -> confirmed -> packed -> ready_for_collection -> collected
 *                                 -> shipped -> delivered
 *   placed | confirmed -> cancelled (user); most states -> cancelled (admin)
 *
 * Safety rules (PRD tests 2-8):
 *   - Stock is taken with a conditional decrement inside a transaction: the last item goes to one buyer.
 *   - (userId, Idempotency-Key) is unique: a double tap returns the same order.
 *   - dedupeKey (user + cart) is unique while an order is in flight: two phones get the same order.
 *   - Every status change is a single conditional update, so side effects (KC capture,
 *     stock return, refunds) run exactly once even if the webhook and the app race.
 */
import { createHash } from 'node:crypto';
import mongoose, { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { config } from '../config.js';
import { karmaverse } from '../integrations/karmaverse.js';
import { gateway } from '../integrations/razorpay.js';
import { AppError, badRequest, conflict, isDuplicateKey, notFound } from '../lib/errors.js';
import { Order, Product, getSettings, nextSeq, type OrderStatus, type OrderT } from '../models.js';
import { CartInput, buildQuote } from './quote.js';
import { notifyOrder } from './notify.js';
import { track } from './track.js';

export const PlaceOrderInput = CartInput.extend({
  policyAccepted: z.literal(true, { error: 'Accept the store policies to place the order.' }),
  /** Totals the user saw. If the server's differ, the order is refused with the new quote. */
  expected: z.object({ totalKc: z.number().int(), totalPaise: z.number().int(), kcUsed: z.number().int() }),
  address: z
    .object({
      name: z.string().min(1).max(100),
      phone: z.string().regex(/^[6-9]\d{9}$/),
      line1: z.string().min(1).max(200),
      line2: z.string().max(200).optional(),
      city: z.string().min(1).max(100),
      state: z.string().min(1).max(100),
      pin: z.string().regex(/^\d{6}$/),
    })
    .optional(),
});
export type PlaceOrderInputT = z.infer<typeof PlaceOrderInput>;

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  payment_failed: 'Payment failed',
  placed: 'Placed',
  confirmed: 'Confirmed',
  packed: 'Packed',
  ready_for_collection: 'Ready for collection',
  shipped: 'Shipped',
  collected: 'Collected',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const USER_CANCELLABLE: OrderStatus[] = ['placed', 'confirmed'];
const ADMIN_CANCELLABLE: OrderStatus[] = ['placed', 'confirmed', 'packed', 'ready_for_collection', 'shipped'];

function hist(status: string, by: string, note?: string) {
  return { status, at: new Date(), by, note };
}

function oid(id: string) {
  if (!isValidObjectId(id)) throw notFound('Order not found.');
  return new mongoose.Types.ObjectId(id);
}

async function restoreStock(order: OrderT) {
  for (const i of order.items) {
    await Product.updateOne({ _id: i.productId }, { $inc: { stock: i.qty } });
  }
  await track('stock_changed', { orderId: String(order._id), reason: 'returned_to_stock' });
}

// ---------------------------------------------------------------------------
// Place order
// ---------------------------------------------------------------------------
export async function placeOrder(userId: string, idempotencyKey: string, input: PlaceOrderInputT) {
  if (!/^[\w-]{8,100}$/.test(idempotencyKey)) throw badRequest('IDEMPOTENCY_KEY', 'Send an Idempotency-Key header (8-100 letters, digits, - or _).');

  const existing = (await Order.findOne({ userId, idempotencyKey }).lean()) as OrderT | null;
  if (existing) return resumeResponse(existing);

  if (input.fulfilment === 'deliver') {
    if (!input.address) throw badRequest('ADDRESS_REQUIRED', 'Add a delivery address.');
    input.pin = input.address.pin;
  }

  const quote = await buildQuote(userId, { ...input, kcToUse: input.expected.kcUsed });
  const blocking = quote.issues.filter((i) => i.blocking);
  if (blocking.length) throw conflict(blocking[0].code, blocking[0].message, { quote });
  const t = quote.totals;
  if (t.totalKc !== input.expected.totalKc || t.totalPaise !== input.expected.totalPaise || t.kcUsed !== input.expected.kcUsed) {
    throw conflict('PRICE_CHANGED', 'Prices have changed. Check the new total before you pay.', { quote });
  }

  const cartHash = createHash('sha256')
    .update(JSON.stringify([quote.lines.map((l) => [l.productId, l.qty]), input.fulfilment]))
    .digest('hex')
    .slice(0, 32);
  const dedupeKey = `${userId}:${cartHash}`;
  const orderNumber = `KV-${100000 + (await nextSeq('order'))}`;

  let order: OrderT | null = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const l of quote.lines) {
        const r = await Product.updateOne(
          { _id: l.productId, status: 'live', stock: { $gte: l.qty } },
          { $inc: { stock: -l.qty } },
          { session },
        );
        if (r.modifiedCount === 0) throw conflict('SOLD_OUT', `${l.name} just sold out. Remove it to continue.`, { productId: l.productId });
      }
      const [created] = await Order.create(
        [
          {
            orderNumber,
            userId,
            idempotencyKey,
            dedupeKey,
            items: quote.lines.map((l) => ({
              productId: l.productId,
              slug: l.slug,
              name: l.name,
              image: l.image,
              qty: l.qty,
              kcPrice: l.kcPrice,
              pricePaise: l.pricePaise,
              gstRatePct: l.gstRatePct,
              hsnCode: l.hsnCode,
            })),
            fulfilment: input.fulfilment,
            address: input.fulfilment === 'deliver' ? input.address : undefined,
            totals: t,
            payment: { mode: quote.payMode },
            status: 'pending_payment',
            requiresApproval: quote.requiresApproval,
            history: [hist('pending_payment', userId)],
          },
        ],
        { session },
      );
      order = created.toObject() as OrderT;
    });
  } catch (err) {
    if (isDuplicateKey(err)) {
      const same = ((await Order.findOne({ userId, idempotencyKey }).lean()) ?? (await Order.findOne({ dedupeKey }).lean())) as OrderT | null;
      if (same) return resumeResponse(same);
    }
    throw err;
  } finally {
    await session.endSession();
  }
  const o = order as unknown as OrderT;
  await track('order_created', { orderId: String(o._id), totalKc: t.totalKc, totalPaise: t.totalPaise, kcUsed: t.kcUsed, moneyPaise: t.moneyPaise }, userId);
  for (const l of quote.lines) await track('stock_changed', { productId: l.productId, delta: -l.qty, orderId: String(o._id) });

  // Hold KC in one step (PRD 10.4).
  if (t.kcUsed > 0) {
    try {
      const { holdId } = await karmaverse.holdKc({ userId, amount: t.kcUsed, key: `haat:${o._id}:hold`, reason: `Karma Haat order ${orderNumber}` });
      await Order.updateOne({ _id: o._id }, { $set: { 'payment.kcHoldId': holdId } });
      o.payment.kcHoldId = holdId;
      await track('kc_held', { orderId: String(o._id), kc: t.kcUsed }, userId);
    } catch (err) {
      await failPayment(String(o._id), 'kc_hold_failed');
      throw err instanceof AppError ? err : new AppError(502, 'KC_HOLD_FAILED', "We couldn't use your KC right now. Please try again.");
    }
  }

  if (t.moneyPaise === 0) {
    const placed = await finalizePayment(String(o._id), {});
    return { order: toClient(placed), payment: null };
  }

  try {
    const rp = await gateway.createOrder({ amountPaise: t.moneyPaise, receipt: orderNumber, notes: { orderId: String(o._id), orderNumber } });
    await Order.updateOne({ _id: o._id }, { $set: { 'payment.razorpayOrderId': rp.id } });
    o.payment.razorpayOrderId = rp.id;
  } catch (err) {
    console.error('razorpay createOrder failed', err);
    await failPayment(String(o._id), 'gateway_create_failed');
    throw new AppError(502, 'PAYMENT_UNAVAILABLE', 'Something went wrong. Please try again.');
  }
  return { order: toClient(o), payment: paymentParams(o) };
}

function paymentParams(o: OrderT) {
  if (o.status !== 'pending_payment' || !o.payment?.razorpayOrderId) return null;
  return { keyId: gateway.keyId, razorpayOrderId: o.payment.razorpayOrderId, amountPaise: o.totals!.moneyPaise!, currency: 'INR', orderNumber: o.orderNumber };
}

function resumeResponse(o: OrderT) {
  return { order: toClient(o), payment: paymentParams(o) };
}

// ---------------------------------------------------------------------------
// Payment result
// ---------------------------------------------------------------------------
export async function finalizePayment(orderId: string, p: { paymentId?: string; method?: string }): Promise<OrderT> {
  const order = (await Order.findOneAndUpdate(
    { _id: oid(orderId), status: 'pending_payment' },
    {
      $set: { status: 'placed', 'payment.razorpayPaymentId': p.paymentId, 'payment.method': p.method ?? (p.paymentId ? 'razorpay' : 'kc'), 'payment.paidAt': new Date() },
      $push: { history: hist('placed', 'system') },
    },
    { returnDocument: 'after', lean: true },
  )) as OrderT | null;

  if (!order) {
    const cur = (await Order.findById(orderId).lean()) as OrderT | null;
    if (!cur) throw notFound('Order not found.');
    if (cur.status === 'payment_failed' && p.paymentId) await refundLatePayment(cur, p.paymentId);
    return cur;
  }

  if (order.payment.kcHoldId) {
    try {
      await karmaverse.captureKc({ userId: order.userId, holdId: order.payment.kcHoldId, key: `haat:${order._id}:capture` });
      await Order.updateOne({ _id: order._id }, { $set: { 'payment.kcCaptured': true } });
      order.payment.kcCaptured = true;
      await track('kc_used', { orderId: orderId, kc: order.totals.kcUsed }, order.userId);
    } catch (err) {
      console.error('KC capture failed; the job will retry', orderId, err); // hold stays, retried by jobs.retryKcCaptures
    }
  }

  const inv = await nextSeq(`invoice:${financialYear(new Date())}`);
  order.invoiceNumber = `KH/${financialYear(new Date())}/${String(inv).padStart(6, '0')}`;
  await Order.updateOne({ _id: order._id }, { $set: { invoiceNumber: order.invoiceNumber } });
  for (const i of order.items) await Product.updateOne({ _id: i.productId }, { $inc: { soldCount: i.qty } });

  if (p.paymentId) await track('payment_success', { orderId, method: p.method, paise: order.totals.moneyPaise }, order.userId);
  await track('order_status_changed', { orderId, to: 'placed' }, order.userId);
  await notifyOrder(order, 'order_placed');
  return order;
}

export async function failPayment(orderId: string, reason: string): Promise<OrderT | null> {
  const order = (await Order.findOneAndUpdate(
    { _id: oid(orderId), status: 'pending_payment' },
    { $set: { status: 'payment_failed', 'payment.failureReason': reason }, $unset: { dedupeKey: 1 }, $push: { history: hist('payment_failed', 'system', reason) } },
    { returnDocument: 'after', lean: true },
  )) as OrderT | null;
  if (!order) return (await Order.findById(orderId).lean()) as OrderT | null;

  await releaseHold(order);
  await restoreStock(order);
  await track('payment_failure', { orderId, reason }, order.userId);
  if (reason !== 'kc_hold_failed') await notifyOrder(order, 'payment_failed');
  return order;
}

async function releaseHold(order: OrderT) {
  if (!order.payment?.kcHoldId || order.payment.kcReleased) return;
  try {
    await karmaverse.releaseKc({ userId: order.userId, holdId: order.payment.kcHoldId, key: `haat:${order._id}:release` });
    await Order.updateOne({ _id: order._id }, { $set: { 'payment.kcReleased': true } });
    await track('kc_returned', { orderId: String(order._id), kc: order.totals.kcUsed, via: 'release' }, order.userId);
  } catch (err) {
    console.error('KC release failed; the job will retry', String(order._id), err);
  }
}

/** Money arrived after the order had already been given up: send it all back. */
async function refundLatePayment(order: OrderT, paymentId: string) {
  const key = `haat:${order._id}:late:${paymentId}`;
  try {
    const r = await gateway.refund({ paymentId, amountPaise: order.totals.moneyPaise, key });
    await track('refund', { orderId: String(order._id), paise: order.totals.moneyPaise, razorpayRefundId: r.id, reason: 'late_payment' }, order.userId);
  } catch (err) {
    console.error('late payment refund failed: refund by hand', String(order._id), paymentId, err);
    await track('refund_failed', { orderId: String(order._id), paymentId, reason: 'late_payment' }, order.userId);
  }
}

/** The app's Razorpay handler returned. Trust only the signature, then the webhook. */
export async function confirmFromCheckout(userId: string, orderId: string, paymentId: string) {
  const order = await Order.findOne({ _id: oid(orderId), userId }).lean();
  if (!order) throw notFound('Order not found.');
  return finalizePayment(orderId, { paymentId });
}

// ---------------------------------------------------------------------------
// Cancel and refunds
// ---------------------------------------------------------------------------
export async function cancelOrder(orderId: string, actor: { userId?: string; adminId?: string }, reason: string) {
  const allowed = actor.adminId ? ADMIN_CANCELLABLE : USER_CANCELLABLE;
  const filter: Record<string, unknown> = { _id: oid(orderId), status: { $in: allowed } };
  if (!actor.adminId) filter.userId = actor.userId;
  const before = (await Order.findOneAndUpdate(
    filter,
    { $set: { status: 'cancelled', cancelReason: reason }, $unset: { dedupeKey: 1 }, $push: { history: hist('cancelled', actor.adminId ?? actor.userId!, reason) } },
    { returnDocument: 'before', lean: true },
  )) as OrderT | null;

  if (!before) {
    const cur = await Order.findById(orderId).lean();
    if (!cur || (!actor.adminId && cur.userId !== actor.userId)) throw notFound('Order not found.');
    throw conflict('CANNOT_CANCEL', "This order can't be cancelled now. Tap Need help and we'll sort it out.");
  }

  if (before.status !== 'shipped') await restoreStock(before);
  const refund = await createRefund(before, { kc: before.totals.kcUsed, paise: before.totals.moneyPaise, reason: `cancelled: ${reason}`, by: actor.adminId ?? actor.userId! });
  const after = (await Order.findById(orderId).lean()) as OrderT;
  await track('order_status_changed', { orderId, from: before.status, to: 'cancelled', by: actor.adminId ? 'admin' : 'user' }, before.userId);
  await notifyOrder(after, 'cancelled', { kc: refund.kc, paise: refund.paise });
  return after;
}

/** Full or partial refund. KC comes back straight away; money refund starts now (PRD 10.5). */
export async function createRefund(order: OrderT, r: { kc: number; paise: number; reason: string; by: string }) {
  const refundedKc = (order.refunds ?? []).reduce((a, x) => a + (x.kc ?? 0), 0);
  const refundedPaise = (order.refunds ?? []).reduce((a, x) => a + (x.paise ?? 0), 0);
  if (r.kc < 0 || r.paise < 0 || refundedKc + r.kc > order.totals.kcUsed || refundedPaise + r.paise > order.totals.moneyPaise) {
    throw badRequest('REFUND_TOO_LARGE', `Refund can't exceed what was paid: ${order.totals.kcUsed - refundedKc} KC and ${order.totals.moneyPaise - refundedPaise} paise left.`);
  }
  const refundId = new mongoose.Types.ObjectId();
  await Order.updateOne(
    { _id: order._id },
    {
      $push: {
        refunds: {
          _id: refundId,
          kc: r.kc,
          paise: r.paise,
          kcStatus: r.kc ? 'pending' : 'none',
          moneyStatus: r.paise ? 'pending' : 'none',
          reason: r.reason,
          by: r.by,
        },
      },
    },
  );
  await processRefund(String(order._id), String(refundId));
  return { refundId: String(refundId), kc: r.kc, paise: r.paise };
}

/** Safe to run again: every external call uses a fixed key. Used by the retry job. */
export async function processRefund(orderId: string, refundId: string) {
  const order = (await Order.findById(orderId).lean()) as OrderT | null;
  const ref = order?.refunds.find((x) => String(x._id) === refundId);
  if (!order || !ref) return;
  const set = (path: string, v: unknown) =>
    Order.updateOne({ _id: order._id }, { $set: { [`refunds.$[r].${path}`]: v } }, { arrayFilters: [{ 'r._id': ref._id }] });

  if (ref.kcStatus === 'pending' || ref.kcStatus === 'failed') {
    try {
      if (order.payment.kcCaptured) {
        await karmaverse.creditKc({ userId: order.userId, amount: ref.kc, key: `haat:${orderId}:refund:${refundId}`, reason: `Refund for ${order.orderNumber}` });
      } else if (order.payment.kcHoldId) {
        // Never captured: releasing the hold gives the KC back. Partial refunds need a capture first.
        await karmaverse.releaseKc({ userId: order.userId, holdId: order.payment.kcHoldId, key: `haat:${orderId}:release` });
        await Order.updateOne({ _id: order._id }, { $set: { 'payment.kcReleased': true } });
      }
      await set('kcStatus', 'done');
      await track('kc_returned', { orderId, kc: ref.kc, via: 'refund' }, order.userId);
    } catch (err) {
      await set('kcStatus', 'failed');
      await set('error', String(err));
    }
  }

  if ((ref.moneyStatus === 'pending' || ref.moneyStatus === 'failed') && ref.paise > 0) {
    try {
      if (!order.payment.razorpayPaymentId) throw new Error('no payment id on order');
      const rr = await gateway.refund({ paymentId: order.payment.razorpayPaymentId, amountPaise: ref.paise, key: `haat:${orderId}:refund:${refundId}` });
      await set('razorpayRefundId', rr.id);
      await set('moneyStatus', 'started');
      await track('refund', { orderId, paise: ref.paise, razorpayRefundId: rr.id }, order.userId);
    } catch (err) {
      await set('moneyStatus', 'failed');
      await set('error', String(err));
      await track('refund_failed', { orderId, paise: ref.paise, error: String(err) }, order.userId);
    }
  }
}

// ---------------------------------------------------------------------------
// Ops status changes (admin)
// ---------------------------------------------------------------------------
const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  placed: ['confirmed'],
  confirmed: ['packed'],
  packed: ['ready_for_collection', 'shipped'],
  ready_for_collection: ['collected'],
  shipped: ['delivered'],
};

export async function advanceStatus(orderId: string, to: OrderStatus, adminId: string, opts: { orderNumber?: string; note?: string } = {}) {
  const cur = (await Order.findById(oid(orderId)).lean()) as OrderT | null;
  if (!cur) throw notFound('Order not found.');
  if (!NEXT[cur.status as OrderStatus]?.includes(to)) throw conflict('BAD_TRANSITION', `Can't move an order from ${cur.status} to ${to}.`);
  if (to === 'ready_for_collection' && cur.fulfilment !== 'collect') throw conflict('BAD_TRANSITION', 'This order is for home delivery.');
  if (to === 'shipped' && cur.fulfilment !== 'deliver') throw conflict('BAD_TRANSITION', 'This order is for office collection.');
  if (to === 'collected' && (opts.orderNumber ?? '').trim().toUpperCase() !== cur.orderNumber) {
    throw badRequest('ORDER_ID_MISMATCH', 'The order ID shown does not match this order.'); // PRD test 9
  }

  const set: Record<string, unknown> = { status: to };
  if (to === 'confirmed' && cur.requiresApproval) set.approvedBy = adminId;
  if (to === 'ready_for_collection') set.readyAt = new Date();
  const updated = (await Order.findOneAndUpdate(
    { _id: cur._id, status: cur.status },
    { $set: set, $push: { history: hist(to, adminId, opts.note) } },
    { returnDocument: 'after', lean: true },
  )) as OrderT | null;
  if (!updated) throw conflict('STALE', 'This order just changed. Reload and try again.');

  await track('order_status_changed', { orderId, from: cur.status, to, by: 'admin' }, cur.userId);
  if (to !== 'collected') await notifyOrder(updated, to as 'confirmed' | 'packed' | 'ready_for_collection' | 'shipped' | 'delivered');
  return updated;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------
export function financialYear(d: Date) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

function trail(o: OrderT) {
  const steps: OrderStatus[] =
    o.fulfilment === 'collect'
      ? ['placed', 'confirmed', 'packed', 'ready_for_collection', 'collected']
      : ['placed', 'confirmed', 'packed', 'shipped', 'delivered'];
  const at = new Map<string, Date>();
  for (const h of o.history ?? []) if (h.status && h.at) at.set(h.status, h.at);
  const curIdx = steps.indexOf(o.status as OrderStatus);
  return steps.map((s, i) => ({
    status: s,
    label: STATUS_LABEL[s],
    at: at.get(s) ?? null,
    state: curIdx < 0 ? (at.has(s) ? 'done' : 'next') : i < curIdx ? 'done' : i === curIdx ? (i === steps.length - 1 ? 'done' : 'current') : 'next',
  }));
}

export function toClient(o: OrderT) {
  const status = o.status as OrderStatus;
  return {
    id: String(o._id),
    orderNumber: o.orderNumber,
    status,
    statusLabel: STATUS_LABEL[status],
    items: o.items,
    fulfilment: o.fulfilment,
    address: o.fulfilment === 'deliver' ? o.address : null,
    totals: o.totals,
    payMode: o.payment?.mode,
    requiresApproval: o.requiresApproval,
    canCancel: USER_CANCELLABLE.includes(status),
    trail: status === 'cancelled' || status === 'payment_failed' || status === 'pending_payment' ? [] : trail(o),
    invoiceUrl: o.invoiceNumber ? `/orders/${o._id}/invoice` : null,
    refunds: (o.refunds ?? []).map((r) => ({ kc: r.kc, paise: r.paise, kcStatus: r.kcStatus, moneyStatus: r.moneyStatus, createdAt: r.createdAt })),
    createdAt: (o as unknown as { createdAt: Date }).createdAt,
  };
}

export async function listMyOrders(userId: string) {
  const orders = (await Order.find({ userId, status: { $nin: ['pending_payment', 'payment_failed'] } })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean()) as OrderT[];
  return orders.map(toClient);
}

export async function getMyOrder(userId: string, orderId: string) {
  const o = (await Order.findOne({ _id: oid(orderId), userId }).lean()) as OrderT | null;
  if (!o) throw notFound('Order not found.');
  const s = await getSettings();
  const collection =
    o.fulfilment === 'collect'
      ? {
          officeName: s.officeName,
          officeAddress: s.officeAddress,
          officeHours: s.officeHours,
          collectBy: o.readyAt ? new Date(o.readyAt.getTime() + s.collectionDays * 86400000) : null,
        }
      : null;
  return { ...toClient(o), collection };
}

export const paymentTimeoutMs = () => config.PAYMENT_TIMEOUT_MINUTES * 60000;
