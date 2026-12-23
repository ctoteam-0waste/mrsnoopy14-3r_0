import { trackEvent } from './analytics';

// Karma Haat events (PRD 10.8). Names are fixed here so every screen sends the same ones.
// trackEvent is a no-op off the website or before the visitor accepts analytics cookies.
export const HAAT_EVENTS = {
  screenViewed: 'haat_screen_viewed',
  opened: 'haat_opened',
  search: 'haat_search',
  filterUsed: 'haat_filter_used',
  productViewed: 'haat_product_viewed',
  addToCart: 'haat_add_to_cart',
  checkoutStarted: 'haat_checkout_started',
  paymentMethod: 'haat_payment_method',
  orderPlaced: 'haat_order_placed',
  buyAgain: 'haat_buy_again',
  messageOpened: 'haat_message_opened',
} as const;

export type HaatScreen = 'store_home' | 'search' | 'product' | 'cart' | 'checkout' | 'orders' | 'order';

export const haatTrack = {
  screen: (screen_name: HaatScreen) => trackEvent(HAAT_EVENTS.screenViewed, { screen_name }),
  opened: () => trackEvent(HAAT_EVENTS.opened),
  search: (search_type: 'text' | 'recent' | 'popular' | 'suggestion', results_count: number) =>
    trackEvent(HAAT_EVENTS.search, { search_type, results_count }),
  filter: (filter_name: string) => trackEvent(HAAT_EVENTS.filterUsed, { filter_name }),
  productViewed: (item_id: string) => trackEvent(HAAT_EVENTS.productViewed, { item_id }),
  addToCart: (item_id: string, item_quantity: number, source: 'card' | 'product' | 'buy_again') =>
    trackEvent(HAAT_EVENTS.addToCart, { item_id, item_quantity, source }),
  checkoutStarted: (item_quantity: number, value: number) =>
    trackEvent(HAAT_EVENTS.checkoutStarted, { item_quantity, value, currency: 'INR' }),
  paymentMethod: (payment_method: 'pickup_first' | 'all_coins' | 'cash_only' | 'upi' | 'card' | 'custom') =>
    trackEvent(HAAT_EVENTS.paymentMethod, { payment_method }),
  orderPlaced: (item_quantity: number, value: number, payment_method: string) =>
    trackEvent(HAAT_EVENTS.orderPlaced, { item_quantity, value, currency: 'INR', payment_method }),
  buyAgain: (item_quantity: number) => trackEvent(HAAT_EVENTS.buyAgain, { item_quantity }),
};
