import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import Razorpay from 'razorpay';
import { config } from '../config.js';

export interface GatewayPayment {
  id: string;
  status: string; // created | authorized | captured | refunded | failed
  method?: string;
  amount: number;
}

export interface PaymentGateway {
  keyId: string;
  createOrder(i: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
  fetchOrderPayments(razorpayOrderId: string): Promise<GatewayPayment[]>;
  /** `key` makes retries safe: a refund already made with this key is returned, not repeated. */
  refund(i: { paymentId: string; amountPaise: number; key: string }): Promise<{ id: string }>;
}

function hmac(secret: string, data: string | Buffer) {
  return createHmac('sha256', secret).update(data).digest('hex');
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Signature Razorpay Checkout returns after payment. */
export function verifyCheckoutSignature(razorpayOrderId: string, paymentId: string, signature: string) {
  return safeEqual(hmac(config.RAZORPAY_KEY_SECRET, `${razorpayOrderId}|${paymentId}`), signature);
}

export function verifyWebhookSignature(rawBody: Buffer, signature: string) {
  return safeEqual(hmac(config.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
}

/** For tests and local development only. */
export function signCheckout(razorpayOrderId: string, paymentId: string) {
  return hmac(config.RAZORPAY_KEY_SECRET, `${razorpayOrderId}|${paymentId}`);
}
export function signWebhook(rawBody: string) {
  return hmac(config.RAZORPAY_WEBHOOK_SECRET, rawBody);
}

class LiveGateway implements PaymentGateway {
  keyId = config.RAZORPAY_KEY_ID;
  private rp = new Razorpay({ key_id: config.RAZORPAY_KEY_ID, key_secret: config.RAZORPAY_KEY_SECRET });

  async createOrder(i: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    const o = await this.rp.orders.create({ amount: i.amountPaise, currency: 'INR', receipt: i.receipt, notes: i.notes });
    return { id: o.id };
  }

  async fetchOrderPayments(razorpayOrderId: string) {
    const r = await this.rp.orders.fetchPayments(razorpayOrderId);
    return r.items.map((p) => ({ id: p.id, status: p.status, method: p.method, amount: Number(p.amount) }));
  }

  async refund(i: { paymentId: string; amountPaise: number; key: string }) {
    const existing = await this.rp.payments.fetchMultipleRefund(i.paymentId, { count: 100 });
    const done = existing.items.find((r) => (r.notes as Record<string, string> | undefined)?.key === i.key);
    if (done) return { id: done.id };
    const r = await this.rp.payments.refund(i.paymentId, { amount: i.amountPaise, speed: 'normal', notes: { key: i.key } });
    return { id: r.id };
  }
}

export class MockGateway implements PaymentGateway {
  keyId = config.RAZORPAY_KEY_ID;
  payments = new Map<string, GatewayPayment[]>();
  refunds = new Map<string, { id: string; paymentId: string; amountPaise: number }>();
  failRefunds = false;

  async createOrder() {
    return { id: `order_mock_${randomBytes(6).toString('hex')}` };
  }
  async fetchOrderPayments(razorpayOrderId: string) {
    return this.payments.get(razorpayOrderId) ?? [];
  }
  async refund(i: { paymentId: string; amountPaise: number; key: string }) {
    if (this.failRefunds) throw new Error('mock refund failure');
    const existing = this.refunds.get(i.key);
    if (existing) return { id: existing.id };
    const id = `rfnd_mock_${randomBytes(6).toString('hex')}`;
    this.refunds.set(i.key, { id, paymentId: i.paymentId, amountPaise: i.amountPaise });
    return { id };
  }
}

export const gateway: PaymentGateway = config.RAZORPAY_MODE === 'live' ? new LiveGateway() : new MockGateway();
export const mockGateway = () => gateway as MockGateway;
