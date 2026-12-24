/**
 * Background sweeps. Each step only acts through conditional updates, so running
 * on several servers at once is safe.
 */
import { gateway } from './integrations/razorpay.js';
import { karmaverse } from './integrations/karmaverse.js';
import { Order, type OrderT } from './models.js';
import { failPayment, finalizePayment, paymentTimeoutMs, processRefund } from './services/orders.js';

/** Unpaid orders past the timeout: if Razorpay has the money, place the order; else release everything. */
export async function expireUnpaidOrders(now = new Date()) {
  const cutoff = new Date(now.getTime() - paymentTimeoutMs());
  const stale = (await Order.find({ status: 'pending_payment', createdAt: { $lt: cutoff } }).limit(200).lean()) as OrderT[];
  for (const o of stale) {
    try {
      const rpId = o.payment?.razorpayOrderId;
      const payments = rpId ? await gateway.fetchOrderPayments(rpId) : [];
      const paid = payments.find((p) => p.status === 'captured' || p.status === 'authorized');
      if (paid) await finalizePayment(String(o._id), { paymentId: paid.id, method: paid.method });
      else await failPayment(String(o._id), 'timeout');
    } catch (err) {
      console.error('expire failed', String(o._id), err);
    }
  }
}

/** The two-phones guard only needs to hold while checkout is in progress. */
export async function clearOldDedupeKeys(now = new Date()) {
  const cutoff = new Date(now.getTime() - 10 * 60000);
  await Order.updateMany({ dedupeKey: { $exists: true }, status: { $ne: 'pending_payment' }, createdAt: { $lt: cutoff } }, { $unset: { dedupeKey: 1 } });
}

export async function retryKcCaptures() {
  const orders = (await Order.find({
    status: { $nin: ['pending_payment', 'payment_failed', 'cancelled'] },
    'payment.kcHoldId': { $exists: true },
    'payment.kcCaptured': false,
  })
    .limit(200)
    .lean()) as OrderT[];
  for (const o of orders) {
    try {
      await karmaverse.captureKc({ userId: o.userId, holdId: o.payment.kcHoldId!, key: `haat:${o._id}:capture` });
      await Order.updateOne({ _id: o._id }, { $set: { 'payment.kcCaptured': true } });
    } catch (err) {
      console.error('capture retry failed', String(o._id), err);
    }
  }
}

export async function retryKcReleases() {
  const orders = (await Order.find({ status: 'payment_failed', 'payment.kcHoldId': { $exists: true }, 'payment.kcReleased': false }).limit(200).lean()) as OrderT[];
  for (const o of orders) {
    try {
      await karmaverse.releaseKc({ userId: o.userId, holdId: o.payment.kcHoldId!, key: `haat:${o._id}:release` });
      await Order.updateOne({ _id: o._id }, { $set: { 'payment.kcReleased': true } });
    } catch (err) {
      console.error('release retry failed', String(o._id), err);
    }
  }
}

export async function retryRefunds() {
  const orders = (await Order.find({ $or: [{ 'refunds.kcStatus': 'failed' }, { 'refunds.moneyStatus': 'failed' }] }).limit(200).lean()) as OrderT[];
  for (const o of orders) {
    for (const r of o.refunds) {
      if (r.kcStatus === 'failed' || r.moneyStatus === 'failed') await processRefund(String(o._id), String(r._id));
    }
  }
}

export async function runAllJobs() {
  await expireUnpaidOrders();
  await clearOldDedupeKeys();
  await retryKcCaptures();
  await retryKcReleases();
  await retryRefunds();
}

export function startJobs(everyMs = 60_000) {
  let running = false;
  return setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runAllJobs();
    } catch (err) {
      console.error('jobs failed', err);
    } finally {
      running = false;
    }
  }, everyMs);
}
