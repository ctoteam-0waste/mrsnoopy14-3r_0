import { Router, raw } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { karmaverse } from '../integrations/karmaverse.js';
import { verifyCheckoutSignature, verifyWebhookSignature } from '../integrations/razorpay.js';
import { badRequest, notFound, unauthorized } from '../lib/errors.js';
import { optionalAuth, parse, requireAuth } from '../middleware.js';
import { Order, getSettings, type OrderT } from '../models.js';
import { ListQuery, categories, getProductBySlugOrId, listProducts, liveProducts, suggest, toDetail } from '../services/catalog.js';
import { renderInvoice } from '../services/invoice.js';
import {
  PlaceOrderInput,
  cancelOrder,
  confirmFromCheckout,
  failPayment,
  finalizePayment,
  getMyOrder,
  listMyOrders,
  placeOrder,
} from '../services/orders.js';
import { CartInput, buildQuote, isServiceable } from '../services/quote.js';
import { FRONTEND_EVENTS, track } from '../services/track.js';

export const webhookRouter = Router();
export const storeRouter = Router();

// ---------------------------------------------------------------------------
// Razorpay webhook: needs the raw body for the signature, so it is mounted before express.json().
// ---------------------------------------------------------------------------
webhookRouter.post('/payments/razorpay/webhook', raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.header('x-razorpay-signature') ?? '';
  if (!Buffer.isBuffer(req.body) || !verifyWebhookSignature(req.body, sig)) throw unauthorized('Bad signature.');
  const evt = JSON.parse(req.body.toString('utf8')) as {
    event: string;
    payload?: { payment?: { entity?: { id: string; order_id: string; method?: string; error_reason?: string; error_description?: string; notes?: Record<string, string> } } };
  };
  const p = evt.payload?.payment?.entity;
  if (p?.order_id) {
    const order = await Order.findOne({ 'payment.razorpayOrderId': p.order_id }).lean();
    if (order) {
      if (evt.event === 'payment.captured' || evt.event === 'payment.authorized') {
        await finalizePayment(String(order._id), { paymentId: p.id, method: p.method });
      } else if (evt.event === 'payment.failed') {
        // The user can still retry inside Razorpay Checkout; the app or the timeout job ends the order.
        await track('payment_failure', { orderId: String(order._id), reason: p.error_reason, description: p.error_description, method: p.method, final: false }, order.userId);
      }
    }
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Public (logged-out works)
// ---------------------------------------------------------------------------
storeRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

storeRouter.get('/store-info', async (_req, res) => {
  const s = await getSettings();
  res.json({
    seller: { name: config.SELLER_NAME, address: config.SELLER_ADDRESS, gstin: config.SELLER_GSTIN },
    support: { email: config.SUPPORT_EMAIL, phone: config.SUPPORT_PHONE },
    grievanceOfficer: { name: config.GRIEVANCE_OFFICER_NAME, email: config.GRIEVANCE_OFFICER_EMAIL },
    office: { name: s.officeName, address: s.officeAddress, hours: s.officeHours, collectionDays: s.collectionDays },
  });
});

storeRouter.get('/categories', async (_req, res) => {
  res.json({ categories: await categories() });
});

storeRouter.get('/products', optionalAuth, async (req, res) => {
  const q = parse(ListQuery, req.query);
  res.json(await listProducts({ ...q, q: undefined }, req.user?.id));
});

storeRouter.get('/search', optionalAuth, async (req, res) => {
  const q = parse(ListQuery.extend({ q: z.string().trim().min(1).max(100) }), req.query);
  const result = await listProducts(q, req.user?.id);
  await track('search', { query: q.q, type: q.type, resultsCount: result.total, noResults: result.total === 0 }, req.user?.id);
  res.json(result);
});

storeRouter.get('/search/suggest', async (req, res) => {
  const { q } = parse(z.object({ q: z.string().max(100).default('') }), req.query);
  res.json({ suggestions: await suggest(q) });
});

storeRouter.get('/products/:slug', optionalAuth, async (req, res) => {
  const p = await getProductBySlugOrId(String(req.params.slug));
  const s = await getSettings();
  const sub = req.user ? await karmaverse.isSubscriber(req.user.id) : false;
  res.json({
    product: toDetail(p, { deliveryChargeKc: sub ? 0 : s.deliveryChargeKc, deliveryChargePaise: sub ? 0 : s.deliveryChargePaise, freeForSubscriber: true }),
    viewer: req.user ? { signedIn: true, isSubscriber: sub } : { signedIn: false },
  });
});

storeRouter.get('/delivery/check', optionalAuth, async (req, res) => {
  const { pin } = parse(z.object({ pin: z.string().regex(/^\d{6}$/, 'Enter a 6-digit PIN code.') }), req.query);
  const serviceable = await isServiceable(pin);
  const s = await getSettings();
  const sub = req.user ? await karmaverse.isSubscriber(req.user.id) : false;
  res.json({
    pin,
    serviceable,
    message: serviceable ? null : "We don't deliver to this PIN yet. You can collect from our office.",
    chargeKc: sub ? 0 : s.deliveryChargeKc,
    chargePaise: sub ? 0 : s.deliveryChargePaise,
    freeForSubscriber: sub,
  });
});

storeRouter.get('/sitemap.xml', async (_req, res) => {
  const items = await liveProducts();
  const urls = items
    .map((p) => `<url><loc>${config.PUBLIC_WEB_URL}/haat/p/${encodeURIComponent(p.slug)}</loc><lastmod>${new Date((p as unknown as { updatedAt: Date }).updatedAt).toISOString().slice(0, 10)}</lastmod></url>`)
    .join('');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
});

storeRouter.post('/events', optionalAuth, async (req, res) => {
  const body = parse(
    z.object({ events: z.array(z.object({ name: z.string().max(50), props: z.record(z.string(), z.unknown()).optional() })).min(1).max(50) }),
    req.body,
  );
  let accepted = 0;
  for (const e of body.events) {
    if (!FRONTEND_EVENTS.has(e.name)) continue;
    await track(e.name, e.props ?? {}, req.user?.id, 'frontend');
    accepted++;
  }
  res.json({ accepted });
});

// ---------------------------------------------------------------------------
// Signed in
// ---------------------------------------------------------------------------
storeRouter.get('/me/wallet', requireAuth, async (req, res) => {
  const [balanceKc, isSubscriber] = await Promise.all([karmaverse.getBalance(req.user!.id), karmaverse.isSubscriber(req.user!.id)]);
  res.json({ balanceKc, isSubscriber });
});

storeRouter.post('/checkout/quote', requireAuth, async (req, res) => {
  const input = parse(CartInput, req.body);
  res.json({ quote: await buildQuote(req.user!.id, input) });
});

storeRouter.post('/orders', requireAuth, async (req, res) => {
  const input = parse(PlaceOrderInput, req.body);
  const key = req.header('idempotency-key') ?? '';
  const result = await placeOrder(req.user!.id, key, input);
  res.status(201).json(result);
});

storeRouter.post('/orders/:id/payment/verify', requireAuth, async (req, res) => {
  const b = parse(z.object({ razorpayOrderId: z.string(), razorpayPaymentId: z.string(), razorpaySignature: z.string() }), req.body);
  const order = (await Order.findOne({ _id: String(req.params.id), userId: req.user!.id }).lean().catch(() => null)) as OrderT | null;
  if (!order) throw notFound('Order not found.');
  if (order.payment?.razorpayOrderId !== b.razorpayOrderId || !verifyCheckoutSignature(b.razorpayOrderId, b.razorpayPaymentId, b.razorpaySignature)) {
    throw badRequest('BAD_SIGNATURE', "We couldn't confirm this payment. If money was taken, it will be refunded.");
  }
  const placed = await confirmFromCheckout(req.user!.id, String(order._id), b.razorpayPaymentId);
  res.json({ order: await getMyOrder(req.user!.id, String(placed._id)) });
});

/** The app reports Razorpay Checkout closed or failed: release KC and stock straight away (PRD test 5). */
storeRouter.post('/orders/:id/payment/failed', requireAuth, async (req, res) => {
  const b = parse(z.object({ reason: z.string().max(200).default('checkout_dismissed') }), req.body ?? {});
  const order = await Order.findOne({ _id: String(req.params.id), userId: req.user!.id }).lean().catch(() => null);
  if (!order) throw notFound('Order not found.');
  const after = await failPayment(String(order._id), `app: ${b.reason}`);
  res.json({ status: after?.status, message: after?.status === 'payment_failed' ? "Payment didn't go through. Your KC is back in your balance." : null });
});

storeRouter.get('/orders', requireAuth, async (req, res) => {
  res.json({ orders: await listMyOrders(req.user!.id) });
});

storeRouter.get('/orders/:id', requireAuth, async (req, res) => {
  res.json({ order: await getMyOrder(req.user!.id, String(req.params.id)) });
});

storeRouter.post('/orders/:id/cancel', requireAuth, async (req, res) => {
  const b = parse(z.object({ reason: z.string().max(200).default('changed my mind') }), req.body ?? {});
  const o = await cancelOrder(String(req.params.id), { userId: req.user!.id }, b.reason);
  res.json({ order: await getMyOrder(req.user!.id, String(o._id)) });
});

storeRouter.get('/orders/:id/invoice', requireAuth, async (req, res) => {
  const o = (await Order.findOne({ _id: String(req.params.id), userId: req.user!.id }).lean().catch(() => null)) as OrderT | null;
  if (!o || !o.invoiceNumber) throw notFound('Invoice not found.');
  const pdf = await renderInvoice(o);
  res.type('application/pdf').setHeader('content-disposition', `inline; filename="${o.orderNumber}.pdf"`).send(pdf);
});
