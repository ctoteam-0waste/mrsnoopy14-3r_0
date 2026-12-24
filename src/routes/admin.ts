/**
 * Admin API (PRD 10.9, launch minimum). Every change is written to the audit log.
 * An admin UI (AdminJS or similar) sits on top of these endpoints.
 */
import { Router, raw } from 'express';
import { MAX_IMAGE_BYTES, saveProductImage } from '../integrations/storage.js';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { audit, parse, requireAdmin } from '../middleware.js';
import { AuditLog, Event, ORDER_STATUSES, Order, PinCode, Product, Settings, getSettings, type OrderT } from '../models.js';
import { clearCatalogCache } from '../services/catalog.js';
import { advanceStatus, cancelOrder, createRefund, toClient } from '../services/orders.js';
import { track } from '../services/track.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

const ProductBody = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Use lowercase letters, digits and dashes.').max(80),
  name: z.string().min(1).max(120),
  description: z.string().max(5000).default(''),
  category: z.string().min(1).max(50),
  tags: z.array(z.string().max(40)).max(30).default([]),
  images: z.array(z.string().url()).max(10).default([]),
  kcPrice: z.number().int().min(0),
  pricePaise: z.number().int().min(0),
  stock: z.number().int().min(0).default(0),
  warranty: z.string().max(500).default(''),
  returnTerms: z.string().max(1000).optional(),
  partner: z.string().max(120).default(''),
  gstRatePct: z.number().min(0).max(28).default(18),
  hsnCode: z.string().max(10).default(''),
  maxPerUser: z.number().int().min(1).nullable().default(null),
  requiresApproval: z.boolean().default(false),
  deliverable: z.boolean().default(true),
});

function id(param: unknown) {
  const s = String(param);
  if (!isValidObjectId(s)) throw notFound();
  return s;
}

// --- Products ---------------------------------------------------------------
adminRouter.get('/products', async (_req, res) => {
  res.json({ products: await Product.find().sort({ updatedAt: -1 }).lean() });
});

adminRouter.post('/products', async (req, res) => {
  const body = parse(ProductBody, req.body);
  const p = await Product.create({ ...body, status: 'draft' });
  await audit(req, 'product.create', 'product', String(p._id), null, p.toObject());
  res.status(201).json({ product: p });
});

adminRouter.patch('/products/:id', async (req, res) => {
  const body = parse(ProductBody.partial().extend({ reason: z.string().max(200).optional() }), req.body);
  const { reason, ...parsed } = body;
  // Keep only fields the admin sent: schema defaults must not overwrite stock, images, etc.
  const sent = new Set(Object.keys(req.body ?? {}));
  const changes = Object.fromEntries(Object.entries(parsed).filter(([k]) => sent.has(k))) as Partial<typeof parsed>;
  const before = await Product.findById(id(req.params.id)).lean();
  if (!before) throw notFound();
  const after = await Product.findByIdAndUpdate(before._id, { $set: changes }, { returnDocument: 'after', runValidators: true }).lean();
  await audit(req, 'product.update', 'product', String(before._id), before, after, reason);
  if (changes.kcPrice !== undefined || changes.pricePaise !== undefined) await track('price_changed', { productId: String(before._id), from: [before.kcPrice, before.pricePaise], to: [after!.kcPrice, after!.pricePaise] });
  clearCatalogCache();
  res.json({ product: after });
});

/** Set stock to an absolute number, for counts after a stock take. */
adminRouter.put('/products/:id/stock', async (req, res) => {
  const b = parse(z.object({ stock: z.number().int().min(0), reason: z.string().min(1).max(200) }), req.body);
  const before = await Product.findById(id(req.params.id)).lean();
  if (!before) throw notFound();
  await Product.updateOne({ _id: before._id }, { $set: { stock: b.stock } });
  await audit(req, 'product.stock', 'product', String(before._id), { stock: before.stock }, { stock: b.stock }, b.reason);
  await track('stock_changed', { productId: String(before._id), from: before.stock, to: b.stock, reason: b.reason });
  clearCatalogCache();
  res.json({ ok: true });
});

/** A product goes live only with images, stock, KC value and rupee price (PRD 10.1). */
adminRouter.post('/products/:id/publish', async (req, res) => {
  const p = await Product.findById(id(req.params.id)).lean();
  if (!p) throw notFound();
  const missing = [
    !p.images.length && 'images',
    p.stock == null && 'stock',
    !(p.kcPrice > 0) && 'KC value',
    !(p.pricePaise > 0) && 'rupee price',
  ].filter(Boolean);
  if (missing.length) throw badRequest('NOT_READY', `Add ${missing.join(', ')} before publishing.`, { missing });
  await Product.updateOne({ _id: p._id }, { $set: { status: 'live', publishedAt: p.publishedAt ?? new Date() } });
  await audit(req, 'product.publish', 'product', String(p._id), { status: p.status }, { status: 'live' });
  clearCatalogCache();
  res.json({ ok: true });
});

adminRouter.post('/products/:id/hide', async (req, res) => {
  const p = await Product.findById(id(req.params.id)).lean();
  if (!p) throw notFound();
  await Product.updateOne({ _id: p._id }, { $set: { status: 'hidden' } });
  await audit(req, 'product.hide', 'product', String(p._id), { status: p.status }, { status: 'hidden' });
  clearCatalogCache();
  res.json({ ok: true });
});

/**
 * Upload one product image (KAR-1222). Send the file itself as the body with its Content-Type
 * (image/jpeg, image/png or image/webp), at most 5 MB. Returns the URL to put in the product's images.
 */
adminRouter.post('/uploads', raw({ type: () => true, limit: MAX_IMAGE_BYTES }), async (req, res) => {
  const saved = await saveProductImage(req.body, req.header('content-type'));
  await audit(req, 'image.upload', 'image', saved.key, null, saved);
  res.status(201).json(saved);
});

// --- Settings and PIN codes ---------------------------------------------------
adminRouter.get('/settings', async (_req, res) => {
  res.json({ settings: await getSettings() });
});

adminRouter.put('/settings', async (req, res) => {
  const b = parse(
    z.object({
      deliveryChargeKc: z.number().int().min(0),
      deliveryChargePaise: z.number().int().min(0),
      officeName: z.string().max(100),
      officeAddress: z.string().max(300),
      officeHours: z.string().max(100),
      collectionDays: z.number().int().min(1).max(30),
    }).partial(),
    req.body,
  );
  const before = await getSettings();
  const after = await Settings.findOneAndUpdate({ _id: 'store' }, { $set: b }, { returnDocument: 'after', upsert: true }).lean();
  await audit(req, 'settings.update', 'settings', 'store', before, after);
  res.json({ settings: after });
});

adminRouter.get('/pincodes', async (_req, res) => {
  res.json({ pincodes: await PinCode.find().sort({ pin: 1 }).lean() });
});

adminRouter.put('/pincodes', async (req, res) => {
  const b = parse(z.object({ pins: z.array(z.object({ pin: z.string().regex(/^\d{6}$/), serviceable: z.boolean(), state: z.string().optional() })).min(1).max(5000) }), req.body);
  await PinCode.bulkWrite(b.pins.map((p) => ({ updateOne: { filter: { pin: p.pin }, update: { $set: p }, upsert: true } })));
  await audit(req, 'pincodes.upsert', 'pincode', undefined, null, { count: b.pins.length, sample: b.pins.slice(0, 20) });
  res.json({ updated: b.pins.length });
});

// --- Orders ---------------------------------------------------------------------
adminRouter.get('/orders', async (req, res) => {
  const q = parse(z.object({ status: z.enum(ORDER_STATUSES).optional(), approval: z.enum(['pending']).optional(), q: z.string().max(40).optional() }), req.query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.approval) Object.assign(filter, { requiresApproval: true, status: 'placed' });
  if (q.q) filter.orderNumber = q.q.trim().toUpperCase();
  const orders = (await Order.find(filter).sort({ createdAt: -1 }).limit(200).lean()) as OrderT[];
  res.json({ orders: orders.map((o) => ({ ...toClient(o), userId: o.userId, payment: o.payment, history: o.history })) });
});

adminRouter.get('/orders/:id', async (req, res) => {
  const o = (await Order.findById(id(req.params.id)).lean()) as OrderT | null;
  if (!o) throw notFound();
  res.json({ order: { ...toClient(o), userId: o.userId, payment: o.payment, history: o.history, refundsDetail: o.refunds } });
});

adminRouter.post('/orders/:id/status', async (req, res) => {
  const b = parse(
    z.object({ status: z.enum(['confirmed', 'packed', 'ready_for_collection', 'shipped', 'collected', 'delivered']), orderNumber: z.string().optional(), note: z.string().max(300).optional() }),
    req.body,
  );
  const before = (await Order.findById(id(req.params.id)).lean()) as OrderT | null;
  if (!before) throw notFound();
  const after = await advanceStatus(String(before._id), b.status, req.user!.id, { orderNumber: b.orderNumber, note: b.note });
  await audit(req, `order.${b.status}`, 'order', String(before._id), { status: before.status }, { status: after.status }, b.note);
  res.json({ order: toClient(after) });
});

adminRouter.post('/orders/:id/cancel', async (req, res) => {
  const b = parse(z.object({ reason: z.string().min(1).max(300) }), req.body);
  const before = (await Order.findById(id(req.params.id)).lean()) as OrderT | null;
  if (!before) throw notFound();
  const after = await cancelOrder(String(before._id), { adminId: req.user!.id }, b.reason);
  await audit(req, 'order.cancel', 'order', String(before._id), { status: before.status }, { status: after.status }, b.reason);
  res.json({ order: toClient(after) });
});

/** Partial or full refund without cancelling, e.g. a damaged item (PRD 10.5). */
adminRouter.post('/orders/:id/refund', async (req, res) => {
  const b = parse(z.object({ kc: z.number().int().min(0), paise: z.number().int().min(0), reason: z.string().min(1).max(300) }), req.body);
  if (b.kc === 0 && b.paise === 0) throw badRequest('EMPTY_REFUND', 'Enter a KC or money amount.');
  const o = (await Order.findById(id(req.params.id)).lean()) as OrderT | null;
  if (!o) throw notFound();
  if (['pending_payment', 'payment_failed'].includes(o.status)) throw conflict('NOT_PAID', 'This order was never paid.');
  const r = await createRefund(o, { ...b, by: req.user!.id });
  await audit(req, 'order.refund', 'order', String(o._id), null, r, b.reason);
  const after = (await Order.findById(o._id).lean()) as OrderT;
  res.json({ order: toClient(after), refund: r });
});

// --- Audit and funnel ---------------------------------------------------------------
adminRouter.get('/audit', async (req, res) => {
  const q = parse(z.object({ entityId: z.string().optional() }), req.query);
  res.json({ entries: await AuditLog.find(q.entityId ? { entityId: q.entityId } : {}).sort({ createdAt: -1 }).limit(200).lean() });
});

/** Quick funnel for the daily check (PRD 10.8). The full dashboard lives in the analytics tool. */
adminRouter.get('/funnel', async (req, res) => {
  const { days } = parse(z.object({ days: z.coerce.number().int().min(1).max(90).default(1) }), req.query);
  const since = new Date(Date.now() - days * 86400000);
  const steps = ['haat_opened', 'search', 'product_viewed', 'added_to_cart', 'checkout_started', 'order_placed'];
  const rows = await Event.aggregate<{ _id: string; events: number; users: string[] }>([
    { $match: { createdAt: { $gte: since }, name: { $in: [...steps, 'payment_failure', 'order_status_changed'] } } },
    { $group: { _id: '$name', events: { $sum: 1 }, users: { $addToSet: '$userId' } } },
  ]);
  const by = new Map(rows.map((r) => [r._id, r]));
  const noResults = await Event.countDocuments({ name: 'search', createdAt: { $gte: since }, 'props.noResults': true });
  res.json({
    since,
    funnel: steps.map((s) => ({ step: s, events: by.get(s)?.events ?? 0, users: (by.get(s)?.users ?? []).filter(Boolean).length })),
    paymentFailures: by.get('payment_failure')?.events ?? 0,
    searchesWithNoResults: noResults,
  });
});
