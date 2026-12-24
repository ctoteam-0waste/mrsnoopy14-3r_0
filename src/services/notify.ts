/**
 * Order messages (PRD 10.6, DRD 6). Launch scope: push + email. SMS moves to after launch.
 * Each message is sent once per order (unique key), with a deep link to the order screen.
 */
import { config } from '../config.js';
import { karmaverse, type OutgoingMessage } from '../integrations/karmaverse.js';
import { Notification, getSettings, type OrderT } from '../models.js';
import { isDuplicateKey } from '../lib/errors.js';
import { rupees } from '../lib/pricing.js';

export type Template =
  | 'order_placed'
  | 'confirmed'
  | 'packed'
  | 'ready_for_collection'
  | 'shipped'
  | 'delivered'
  | 'payment_failed'
  | 'cancelled';

const PUSH_AND_EMAIL: OutgoingMessage['channels'] = ['push', 'email'];
const PUSH_ONLY: OutgoingMessage['channels'] = ['push'];

function itemLabel(order: OrderT) {
  const first = order.items[0]?.name ?? 'your item';
  return order.items.length > 1 ? `${first} + ${order.items.length - 1} more` : first;
}

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

async function build(order: OrderT, template: Template, extra: Record<string, unknown>) {
  const item = itemLabel(order);
  const id = order.orderNumber;
  const s = await getSettings();
  switch (template) {
    case 'order_placed':
      return { channels: PUSH_AND_EMAIL, title: 'Order placed', body: `We've got your order ${id} for ${item}.` };
    case 'confirmed':
      return { channels: PUSH_ONLY, title: 'Order confirmed', body: `Your order ${id} for ${item} is confirmed.` };
    case 'packed':
      return { channels: PUSH_ONLY, title: 'Order packed', body: `${item} is packed.` };
    case 'ready_for_collection': {
      const by = new Date((order.readyAt ?? new Date()).getTime() + s.collectionDays * 86400000);
      return { channels: PUSH_AND_EMAIL, title: 'Ready to collect', body: `Collect ${item} at ${s.officeName} by ${fmtDate(by)}. Show order ${id}.` };
    }
    case 'shipped':
      return { channels: PUSH_AND_EMAIL, title: 'On its way', body: `${item} has been shipped.` };
    case 'delivered':
      return { channels: PUSH_AND_EMAIL, title: 'Delivered', body: `${item} has arrived. Tap to rate it.` };
    case 'payment_failed':
      return { channels: PUSH_ONLY, title: "Payment didn't go through", body: 'Your KC is back. Tap to try again.' };
    case 'cancelled': {
      const kc = Number(extra.kc ?? 0);
      const paise = Number(extra.paise ?? 0);
      const parts = [kc ? `${kc} KC` : '', paise ? rupees(paise) : ''].filter(Boolean).join(' and ');
      return {
        channels: PUSH_AND_EMAIL,
        title: 'Order cancelled',
        body: parts ? `${parts} ${kc && paise ? 'are' : 'is'} on their way back to you.` : `Your order ${id} is cancelled.`,
      };
    }
  }
}

function emailHtml(title: string, body: string, link: string, order: OrderT) {
  // Plain template; Shashi's designed HTML replaces this (ticket NOT: email template).
  const item = order.items[0];
  return `<h2>Karma Haat</h2><h3>${title}</h3><p>${body}</p>
<p>${item ? `${item.name} · ${item.kcPrice} KC or ${rupees(item.pricePaise)}` : ''}</p>
<p><a href="${link}">View order</a></p>
<hr><small>Support: ${config.SUPPORT_EMAIL} · ${config.SUPPORT_PHONE}<br>
Grievance officer: ${config.GRIEVANCE_OFFICER_NAME}, ${config.GRIEVANCE_OFFICER_EMAIL}</small>`;
}

export async function notifyOrder(order: OrderT, template: Template, extra: Record<string, unknown> = {}) {
  const key = `${order._id}:${template}`;
  try {
    await Notification.create({ key, userId: order.userId, template });
  } catch (err) {
    if (isDuplicateKey(err)) return; // already sent
    throw err;
  }
  const m = await build(order, template, extra);
  const deepLink = `${config.APP_DEEP_LINK_BASE}/orders/${order._id}`;
  const msg: OutgoingMessage = {
    userId: order.userId,
    channels: m.channels,
    title: m.title.slice(0, 40), // DRD 6: title <= 40 chars
    body: m.body.slice(0, 90), // DRD 6: text <= 90 chars
    deepLink,
    imageUrl: order.items[0]?.image ?? undefined,
    email: m.channels.includes('email')
      ? { subject: m.title, html: emailHtml(m.title, m.body, `${config.PUBLIC_WEB_URL}/haat/orders/${order._id}`, order) }
      : undefined,
  };
  try {
    await karmaverse.send(msg);
    await Notification.updateOne({ key }, { $set: { channels: msg.channels, payload: { title: msg.title, body: msg.body, deepLink } } });
  } catch (err) {
    await Notification.updateOne({ key }, { $set: { error: String(err) } });
    console.error('notify failed', key, err);
  }
}
