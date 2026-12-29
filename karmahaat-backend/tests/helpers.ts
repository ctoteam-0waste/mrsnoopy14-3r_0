import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { mockKarmaverse } from '../src/integrations/karmaverse.js';
import { mockGateway, signCheckout } from '../src/integrations/razorpay.js';
import { Product } from '../src/models.js';
import { clearCatalogCache } from '../src/services/catalog.js';
import { seed } from '../src/seed.js';

export const app = createApp();
let rs: MongoMemoryReplSet;

export async function startDb() {
  // 7.0: MongoDB 8.x needs a newer Visual C++ runtime than some Windows machines have.
  rs = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION ?? '7.0.14' },
    instanceOpts: [{ launchTimeout: 120_000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  await mongoose.connect(rs.getUri('karmahaat_test'));
  await mongoose.syncIndexes();
}

export async function stopDb() {
  await mongoose.disconnect();
  await rs?.stop();
}

export async function resetDb() {
  const db = mongoose.connection.db!;
  for (const c of await db.collections()) await c.deleteMany({});
  await seed();
  clearCatalogCache();
  mockKarmaverse().sent.length = 0;
  const g = mockGateway();
  g.payments.clear();
  g.refunds.clear();
  g.failRefunds = false;
}

export const auth = (user: string, admin = false) => ({ Authorization: `Bearer dev:${user}${admin ? ':admin' : ''}` });
export const ADMIN = auth('ops1', true);

export async function pid(slug: string) {
  const p = await Product.findOne({ slug }).lean();
  return String(p!._id);
}

export interface Cart {
  items: { productId: string; qty: number }[];
  fulfilment: 'collect' | 'deliver';
  pin?: string;
  kcToUse?: number;
  address?: Record<string, string>;
}

export async function quote(user: string, cart: Cart) {
  const r = await request(app).post('/checkout/quote').set(auth(user)).send(cart);
  return r.body.quote;
}

export async function placeOrder(user: string, cart: Cart, key = randomUUID()) {
  const q = await quote(user, cart);
  return request(app)
    .post('/orders')
    .set(auth(user))
    .set('Idempotency-Key', key)
    .send({ ...cart, policyAccepted: true, expected: { totalKc: q.totals.totalKc, totalPaise: q.totals.totalPaise, kcUsed: q.totals.kcUsed } });
}

export async function payWithRazorpay(user: string, orderId: string, razorpayOrderId: string) {
  const paymentId = `pay_${randomUUID().slice(0, 8)}`;
  return request(app)
    .post(`/orders/${orderId}/payment/verify`)
    .set(auth(user))
    .send({ razorpayOrderId, razorpayPaymentId: paymentId, razorpaySignature: signCheckout(razorpayOrderId, paymentId) });
}

export async function balance(user: string) {
  const r = await request(app).get('/me/wallet').set(auth(user));
  return r.body.balanceKc as number;
}

export const ADDRESS = { name: 'Asha', phone: '9876543210', line1: '12 Green Street', city: 'Bengaluru', state: 'Karnataka', pin: '560001' };
