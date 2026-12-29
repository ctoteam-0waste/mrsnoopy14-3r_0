import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mockKarmaverse } from '../src/integrations/karmaverse.js';
import { mockGateway, signWebhook } from '../src/integrations/razorpay.js';
import { expireUnpaidOrders, retryRefunds } from '../src/jobs.js';
import { MockWallet, Order, Product } from '../src/models.js';
import { ADDRESS, ADMIN, app, auth, balance, payWithRazorpay, pid, placeOrder, quote, resetDb, startDb, stopDb } from './helpers.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const stock = async (slug: string) => (await Product.findOne({ slug }).lean())!.stock;

describe('PRD test 2: pay with KC only', () => {
  it('places the order, takes KC once and leaves the right balance', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' });
    expect(r.status).toBe(201);
    expect(r.body.order.status).toBe('placed');
    expect(r.body.payment).toBeNull();
    expect(r.body.order.payMode).toBe('kc');
    expect(await balance('u1')).toBe(1450);
    expect(await stock('power-bank')).toBe(49);
    const w = await MockWallet.findOne({ userId: 'u1' }).lean();
    expect(w!.holds.map((h) => h.status)).toEqual(['captured']);
  });
});

describe('PRD test 3: pay with money only', () => {
  it('waits for Razorpay, then places the order and makes an invoice', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 0 });
    expect(r.status).toBe(201);
    expect(r.body.order.status).toBe('pending_payment');
    expect(r.body.payment.amountPaise).toBe(99900);
    expect((await request(app).get('/orders').set(auth('u1'))).body.orders).toHaveLength(0); // not shown until paid

    const v = await payWithRazorpay('u1', r.body.order.id, r.body.payment.razorpayOrderId);
    expect(v.status).toBe(200);
    expect(v.body.order.status).toBe('placed');
    expect(v.body.order.invoiceUrl).toBeTruthy();
    expect(await balance('u1')).toBe(2450);

    const inv = await request(app).get(`/orders/${r.body.order.id}/invoice`).set(auth('u1'));
    expect(inv.status).toBe(200);
    expect(inv.headers['content-type']).toContain('application/pdf');
    expect(mockKarmaverse().sent.filter((m) => m.title === 'Order placed')).toHaveLength(1);
  });

  it('rejects a forged signature', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 0 });
    const v = await request(app)
      .post(`/orders/${r.body.order.id}/payment/verify`)
      .set(auth('u1'))
      .send({ razorpayOrderId: r.body.payment.razorpayOrderId, razorpayPaymentId: 'pay_x', razorpaySignature: 'forged' });
    expect(v.status).toBe(400);
  });
});

describe('PRD test 4: pay with both', () => {
  it('KC plus money covers the total exactly', async () => {
    const cart = { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' as const, kcToUse: 400 };
    const q = await quote('u1', cart);
    expect(q.payMode).toBe('both');
    expect(q.totals.kcUsed).toBe(400);
    expect(q.totals.moneyPaise).toBe(59940); // 600 of 1000 KC unpaid -> 60% of ₹999
    const r = await placeOrder('u1', cart);
    await payWithRazorpay('u1', r.body.order.id, r.body.payment.razorpayOrderId);
    expect(await balance('u1')).toBe(2050);
  });

  it('tells the user when KC is not enough', async () => {
    const q = await quote('u1', { items: [{ productId: await pid('smartphone'), qty: 1 }], fulfilment: 'collect', kcToUse: 10000 });
    expect(q.issues.map((i: { code: string }) => i.code)).toContain('NOT_ENOUGH_KC');
    expect(q.maxKcUsable).toBe(2450);
  });
});

describe('PRD test 5: payment fails', () => {
  it('creates no order and gives KC back straight away', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 500 });
    expect(await balance('u1')).toBe(1950); // held
    const f = await request(app).post(`/orders/${r.body.order.id}/payment/failed`).set(auth('u1')).send({ reason: 'dismissed' });
    expect(f.body.status).toBe('payment_failed');
    expect(await balance('u1')).toBe(2450);
    expect(await stock('power-bank')).toBe(50);
    expect((await request(app).get('/orders').set(auth('u1'))).body.orders).toHaveLength(0);
  });

  it('refunds money that arrives after the order was given up', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 0 });
    await request(app).post(`/orders/${r.body.order.id}/payment/failed`).set(auth('u1')).send({});
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_late', order_id: r.body.payment.razorpayOrderId, method: 'upi' } } } });
    const w = await request(app).post('/payments/razorpay/webhook').set('content-type', 'application/json').set('x-razorpay-signature', signWebhook(body)).send(body);
    expect(w.status).toBe(200);
    expect([...mockGateway().refunds.values()].map((x) => x.paymentId)).toEqual(['pay_late']);
  });

  it('the timeout job places paid orders and releases unpaid ones', async () => {
    const paid = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 0 });
    const unpaid = await placeOrder('u2', { items: [{ productId: await pid('earphones'), qty: 1 }], fulfilment: 'collect', kcToUse: 300 });
    mockGateway().payments.set(paid.body.payment.razorpayOrderId, [{ id: 'pay_1', status: 'captured', method: 'card', amount: 99900 }]);
    await expireUnpaidOrders(new Date(Date.now() + 16 * 60000));
    expect((await Order.findById(paid.body.order.id).lean())!.status).toBe('placed');
    expect((await Order.findById(unpaid.body.order.id).lean())!.status).toBe('payment_failed');
    expect(await balance('u2')).toBe(2450);
  });
});

describe('PRD test 6: double tap or two phones', () => {
  it('same Idempotency-Key at the same time makes one order, charged once', async () => {
    const cart = { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' as const };
    const key = randomUUID();
    const [a, b] = await Promise.all([placeOrder('u1', cart, key), placeOrder('u1', cart, key)]);
    expect(a.body.order.id).toBe(b.body.order.id);
    expect(await Order.countDocuments({ userId: 'u1' })).toBe(1);
    expect(await balance('u1')).toBe(1450);
  });

  it('two phones with the same cart get the same order', async () => {
    const cart = { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' as const, kcToUse: 0 };
    const [a, b] = await Promise.all([placeOrder('u1', cart), placeOrder('u1', cart)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.order.id).toBe(b.body.order.id);
    expect(await Order.countDocuments({ userId: 'u1' })).toBe(1);
  });
});

describe('PRD test 7: two users buy the last item', () => {
  it('one order goes through, the other user is not charged', async () => {
    await Product.updateOne({ slug: 'power-bank' }, { $set: { stock: 1 } });
    const cart = { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' as const };
    const res = await Promise.all([placeOrder('u1', cart), placeOrder('u2', cart)]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(res.find((r) => r.status === 409)!.body.error.code).toBe('SOLD_OUT');
    expect(await stock('power-bank')).toBe(0);
    expect((await balance('u1')) + (await balance('u2'))).toBe(2450 + 1450);
  });
});

describe('PRD test 8: cancel before packing', () => {
  it('gives KC back straight away and starts the money refund', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 400 });
    await payWithRazorpay('u1', r.body.order.id, r.body.payment.razorpayOrderId);
    const c = await request(app).post(`/orders/${r.body.order.id}/cancel`).set(auth('u1')).send({});
    expect(c.status).toBe(200);
    expect(c.body.order.status).toBe('cancelled');
    expect(c.body.order.refunds[0]).toMatchObject({ kc: 400, paise: 59940, kcStatus: 'done', moneyStatus: 'started' });
    expect(await balance('u1')).toBe(2450);
    expect(await stock('power-bank')).toBe(50);
    expect(mockKarmaverse().sent.find((m) => m.title === 'Order cancelled')!.body).toContain('400 KC and ₹599.40');
  });

  it('cannot cancel once packed', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' });
    const id = r.body.order.id;
    await request(app).post(`/admin/orders/${id}/status`).set(ADMIN).send({ status: 'confirmed' });
    await request(app).post(`/admin/orders/${id}/status`).set(ADMIN).send({ status: 'packed' });
    const c = await request(app).post(`/orders/${id}/cancel`).set(auth('u1')).send({});
    expect(c.status).toBe(409);
  });

  it('retries a failed money refund', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', kcToUse: 0 });
    await payWithRazorpay('u1', r.body.order.id, r.body.payment.razorpayOrderId);
    mockGateway().failRefunds = true;
    const c = await request(app).post(`/orders/${r.body.order.id}/cancel`).set(auth('u1')).send({});
    expect(c.body.order.refunds[0].moneyStatus).toBe('failed');
    mockGateway().failRefunds = false;
    await retryRefunds();
    expect((await Order.findById(r.body.order.id).lean())!.refunds[0].moneyStatus).toBe('started');
  });
});

describe('PRD test 9: office collection', () => {
  it('sends the ready message, checks the order ID and marks it collected', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('cotton-bag'), qty: 1 }], fulfilment: 'collect' });
    const id = r.body.order.id;
    for (const status of ['confirmed', 'packed', 'ready_for_collection']) {
      expect((await request(app).post(`/admin/orders/${id}/status`).set(ADMIN).send({ status })).status).toBe(200);
    }
    expect(mockKarmaverse().sent.find((m) => m.title === 'Ready to collect')!.body).toContain(r.body.order.orderNumber);
    const wrong = await request(app).post(`/admin/orders/${id}/status`).set(ADMIN).send({ status: 'collected', orderNumber: 'KV-999999' });
    expect(wrong.body.error.code).toBe('ORDER_ID_MISMATCH');
    const ok = await request(app).post(`/admin/orders/${id}/status`).set(ADMIN).send({ status: 'collected', orderNumber: r.body.order.orderNumber.toLowerCase() });
    expect(ok.body.order.status).toBe('collected');
    const view = await request(app).get(`/orders/${id}`).set(auth('u1'));
    expect(view.body.order.trail.every((s: { state: string }) => s.state === 'done')).toBe(true);
  });

  it('only admins can change status', async () => {
    const r = await placeOrder('u1', { items: [{ productId: await pid('cotton-bag'), qty: 1 }], fulfilment: 'collect' });
    const res = await request(app).post(`/admin/orders/${r.body.order.id}/status`).set(auth('u1')).send({ status: 'confirmed' });
    expect(res.status).toBe(403);
  });
});

describe('PRD test 10: home delivery', () => {
  it('checks the PIN and charges delivery, free for subscribers', async () => {
    const cart = { items: [{ productId: await pid('cotton-bag'), qty: 1 }], fulfilment: 'deliver' as const, pin: '999999' };
    expect((await quote('u1', cart)).issues[0].code).toBe('PIN_NOT_SERVICEABLE');

    const ok = { ...cart, pin: '560001', address: ADDRESS };
    expect((await quote('u1', ok)).totals.deliveryKc).toBe(50);
    mockKarmaverse().setSubscriber('u1', true);
    expect((await quote('u1', ok)).totals.deliveryKc).toBe(0);
    mockKarmaverse().setSubscriber('u1', false);

    const r = await placeOrder('u1', ok);
    expect(r.status).toBe(201);
    const id = r.body.order.id;
    for (const status of ['confirmed', 'packed', 'shipped', 'delivered']) {
      expect((await request(app).post(`/admin/orders/${id}/status`).set(ADMIN).send({ status })).status).toBe(200);
    }
    const titles = mockKarmaverse().sent.map((m) => m.title);
    expect(titles).toEqual(['Order placed', 'Order confirmed', 'Order packed', 'On its way', 'Delivered']);
  });
});

describe('Edge cases (PRD 10.10)', () => {
  it('refuses the order when the price changed after the quote', async () => {
    const cart = { items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect' as const };
    const q = await quote('u1', cart);
    await request(app).patch(`/admin/products/${await pid('power-bank')}`).set(ADMIN).send({ kcPrice: 1200, reason: 'test' });
    const r = await request(app)
      .post('/orders')
      .set(auth('u1'))
      .set('Idempotency-Key', randomUUID())
      .send({ ...cart, policyAccepted: true, expected: { totalKc: q.totals.totalKc, totalPaise: q.totals.totalPaise, kcUsed: q.totals.kcUsed } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PRICE_CHANGED');
    expect(r.body.error.details.quote.totals.totalKc).toBe(1200);
  });

  it('limits laptops to one per user and holds them for approval', async () => {
    const cart = { items: [{ productId: await pid('laptop'), qty: 1 }], fulfilment: 'collect' as const, kcToUse: 0 };
    const r = await placeOrder('u1', cart);
    await payWithRazorpay('u1', r.body.order.id, r.body.payment.razorpayOrderId);
    const pending = await request(app).get('/admin/orders?approval=pending').set(ADMIN);
    expect(pending.body.orders).toHaveLength(1);
    const again = await placeOrder('u1', cart);
    expect(again.body.error.code).toBe('LIMIT_REACHED');
  });

  it('needs the policy box ticked', async () => {
    const r = await request(app)
      .post('/orders')
      .set(auth('u1'))
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId: await pid('power-bank'), qty: 1 }], fulfilment: 'collect', policyAccepted: false, expected: { totalKc: 1000, totalPaise: 99900, kcUsed: 1000 } });
    expect(r.status).toBe(400);
  });

  it('writes every admin change to the audit log', async () => {
    await request(app).put(`/admin/products/${await pid('handbag')}/stock`).set(ADMIN).send({ stock: 7, reason: 'stock take' });
    const a = await request(app).get('/admin/audit').set(ADMIN);
    expect(a.body.entries[0]).toMatchObject({ actor: 'ops1', action: 'product.stock', reason: 'stock take' });
  });
});
