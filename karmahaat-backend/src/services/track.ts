import { Event } from '../models.js';

/** Events the app may send (PRD 10.8 frontend list + DRD 9 screen_viewed and clicks). */
export const FRONTEND_EVENTS = new Set([
  'screen_viewed',
  'button_clicked',
  'haat_opened',
  'search',
  'filter_used',
  'product_viewed',
  'added_to_cart',
  'checkout_started',
  'payment_method_picked',
  'order_placed',
  'buy_again_tapped',
  'message_opened',
]);

/** Backend events (PRD 10.8). Never throws: tracking must not break an order. */
export async function track(name: string, props: Record<string, unknown> = {}, userId?: string, source: 'backend' | 'frontend' = 'backend') {
  try {
    await Event.create({ name, source, userId, props });
  } catch (err) {
    console.error('track failed', name, err);
  }
}
