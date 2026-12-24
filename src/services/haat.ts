import AsyncStorage from '@react-native-async-storage/async-storage';
import { PICKUP_RATE } from '../utils/streakTiers';

// Karma Haat (store). There is no store API yet, so the catalogue and orders below are
// sample data kept on the device. When the backend is ready, replace these functions
// with API calls; the screens only use this file.
export const HAAT_API_READY = false;

export type Tone = 'g' | 'b' | 'y' | 'p';
export type HaatIcon =
  | 'sparkles' | 'bag' | 'bottle' | 'wrap' | 'sprout' | 'notebook' | 'shirt' | 'trees' | 'snowflake' | 'laptop';

export interface HaatProduct {
  id: string;
  name: string;
  inr: number;          // price in rupees (0 for app perks)
  mrp?: number;
  cat: string;
  tone: Tone;
  eco: string;          // short tag on the card
  icon: HaatIcon;
  desc: string;
  donate?: boolean;     // a donation: nothing is shipped
  perk?: boolean;       // app perk: reward coins only, bought on its own
  reward?: number;      // reward coins for a perk
  stock?: number;       // units left; leave out when there is plenty
  warranty?: string;
  images?: string[];    // product photos from the API; the icon tile is shown until then
  approval?: boolean;   // operations approve the order first; 1 per user (laptops, PRD 10.10)
}

export const MAX_QTY = 9;

export const maxQty = (p?: HaatProduct) => (p?.approval ? 1 : MAX_QTY);

export const CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'eco', label: 'Eco essentials' },
  { id: 'compost', label: 'Compost' },
  { id: 'upcycled', label: 'Upcycled' },
  { id: 'donate', label: 'Donate' },
  { id: 'perks', label: 'App perks' },
];

const PRODUCTS: HaatProduct[] = [
  { id: 'brush', name: 'Bamboo toothbrush, pack of 4', inr: 199, mrp: 249, cat: 'eco', tone: 'g', eco: 'Plastic-free', icon: 'sparkles', desc: 'Soft bristles and a bamboo handle that breaks down in compost. One pack replaces 4 plastic toothbrushes.' },
  { id: 'tote', name: 'Cotton tote bag', inr: 149, mrp: 199, cat: 'eco', tone: 'b', eco: 'Reusable', icon: 'bag', desc: 'Thick cotton bag for groceries that folds into a pocket.' },
  { id: 'bottle', name: 'Steel water bottle, 750 ml', inr: 399, mrp: 499, cat: 'eco', tone: 'b', eco: 'Reusable', icon: 'bottle', stock: 3, warranty: '6 months warranty against leaks', desc: 'Double-wall steel bottle with no plastic inside. Keeps water cold through the day.' },
  { id: 'wrap', name: 'Beeswax food wraps, set of 3', inr: 349, mrp: 399, cat: 'eco', tone: 'y', eco: 'No cling film', icon: 'wrap', desc: 'Wrap bread, cheese or half a lemon. Wash in cold water and use again.' },
  { id: 'compost', name: 'Home compost kit', inr: 899, mrp: 1099, cat: 'compost', tone: 'g', eco: 'Kitchen waste to soil', icon: 'sprout', warranty: '1 year warranty on the bins', desc: 'Two-bin kit with coco peat and a starter culture to turn kitchen waste into soil.' },
  { id: 'seed', name: 'Seed paper notebook', inr: 129, mrp: 159, cat: 'upcycled', tone: 'y', eco: 'Plant the cover', icon: 'notebook', desc: 'Notebook from recycled paper. Its cover has seeds in it: plant it when you are done.' },
  { id: 'tshirt', name: 'Upcycled cotton T-shirt', inr: 499, mrp: 599, cat: 'upcycled', tone: 'b', eco: 'Made from offcuts', icon: 'shirt', stock: 0, desc: 'Soft T-shirt woven from factory cotton offcuts.' },
  { id: 'laptop', name: 'Refurbished laptop, 14 inch', inr: 10000, mrp: 18000, cat: 'upcycled', tone: 'b', eco: 'Second life', icon: 'laptop', stock: 4, approval: true, warranty: '6 months warranty', desc: 'Checked and cleaned laptop with a new battery. Our team approves each order before it ships. One per person.' },
  { id: 'tree', name: 'Plant a tree', inr: 50, cat: 'donate', tone: 'g', eco: 'With a partner NGO', icon: 'trees', donate: true, desc: 'A partner NGO plants a native sapling for you and shares a photo update.' },
  { id: 'freeze', name: 'Streak freeze', inr: 0, reward: 3000, cat: 'perks', tone: 'p', eco: 'Reward coins only', icon: 'snowflake', perk: true, desc: 'Keeps your reward streak alive for one missed day.' },
];

export const haatService = {
  getProducts: async (): Promise<HaatProduct[]> => PRODUCTS,
};

export const productById = (id: string) => PRODUCTS.find((p) => p.id === id);

export const isSoldOut = (p?: HaatProduct) => !!p && p.stock !== undefined && p.stock <= 0;

// Stock in words for the product page and cards. Null when there is nothing to say.
export function stockTag(p: HaatProduct): string | null {
  if (p.perk || p.donate || p.stock === undefined) return null;
  if (p.stock <= 0) return 'Sold out';
  if (p.stock <= 5) return `Only ${p.stock} left`;
  return 'In stock';
}

// ---------- Search ----------

export const POPULAR_SEARCHES = ['Bottle', 'Tote bag', 'Compost', 'Toothbrush', 'Notebook', 'T-shirt'];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Best matches first: name starts with the words, then name contains them, then tag or description.
export function searchProducts(all: HaatProduct[], query: string): HaatProduct[] {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(' ');
  const scored = all.map((p) => {
    const name = norm(p.name);
    const rest = norm(`${p.eco} ${p.desc}`);
    const inName = words.every((w) => name.includes(w));
    const anywhere = words.every((w) => name.includes(w) || rest.includes(w));
    const score = name.startsWith(q) ? 3 : inName ? 2 : anywhere ? 1 : 0;
    return { p, score };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.p);
}

// Product names to suggest while typing.
export function searchSuggestions(all: HaatProduct[], query: string, max = 5): string[] {
  return searchProducts(all, query).slice(0, max).map((p) => p.name);
}

export type SortKey = 'relevance' | 'low' | 'high';

export const SORTS: { id: SortKey; label: string }[] = [
  { id: 'relevance', label: 'Best match' },
  { id: 'low', label: 'Price: low to high' },
  { id: 'high', label: 'Price: high to low' },
];

const RECENT_KEY = 'haatRecentSearches';
const RECENT_MAX = 8;

// Recent searches stay on this device only.
export const recentSearches = {
  list: async (): Promise<string[]> => {
    try {
      const raw = await AsyncStorage.getItem(RECENT_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  },
  add: async (q: string): Promise<string[]> => {
    const t = q.trim().slice(0, 60);
    if (!t) return recentSearches.list();
    const list = (await recentSearches.list()).filter((x) => x.toLowerCase() !== t.toLowerCase());
    const next = [t, ...list].slice(0, RECENT_MAX);
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
    return next;
  },
  clear: async () => { await AsyncStorage.removeItem(RECENT_KEY); },
};

// ---------- Paying ----------

export interface Line { id: string; qty: number }

export const linesTotal = (lines: Line[]) =>
  lines.reduce((sum, l) => sum + (productById(l.id)?.inr || 0) * l.qty, 0);

export const linesCount = (lines: Line[]) => lines.reduce((n, l) => n + l.qty, 0);

export const shipsSomething = (lines: Line[]) =>
  lines.some((l) => { const p = productById(l.id); return !!p && !p.perk && !p.donate; });

export const needsApproval = (lines: Line[]) => lines.some((l) => !!productById(l.id)?.approval);

// ---------- Delivery (sample until the PIN code API is ready) ----------

export type Fulfil = 'collect' | 'deliver';

export const DELIVERY_CHARGE = 49;
const SERVED_PIN_PREFIXES = ['110', '122', '201', '400', '411', '500', '560', '600'];

export const validPin = (pin: string) => /^[1-9][0-9]{5}$/.test(pin);
export const pinFromText = (text?: string) => text?.match(/\b[1-9][0-9]{5}\b/)?.[0] || '';

export interface PinCheck { pin: string; served: boolean; charge: number }

// Home delivery only reaches served PIN codes; collection at the office is always free (PRD 10.5).
export const haatDelivery = {
  check: async (pin: string, subscriber: boolean): Promise<PinCheck> => {
    const served = validPin(pin) && SERVED_PIN_PREFIXES.some((x) => pin.startsWith(x));
    return { pin, served, charge: served && !subscriber ? DELIVERY_CHARGE : 0 };
  },
};

export interface Balances { pickup: number; reward: number; rate: number; tier: string }

// Coins in whole steps: pickup coins in tens (₹1 each), reward coins in steps of the tier rate.
export function maxPickup(total: number, rewardUsed: number, b: Balances) {
  const v = Math.min(b.pickup, (total - rewardUsed / b.rate) * PICKUP_RATE);
  return Math.max(0, v - (v % PICKUP_RATE));
}

export function maxReward(total: number, pickupUsed: number, b: Balances) {
  const v = Math.min(b.reward - (b.reward % b.rate), (total - pickupUsed / PICKUP_RATE) * b.rate);
  return Math.max(0, v - (v % b.rate));
}

export function payBreakdown(total: number, pickupUsed: number, rewardUsed: number, rate: number) {
  const pv = pickupUsed / PICKUP_RATE;
  const rv = rewardUsed / rate;
  return { total, pv, rv, cash: Math.max(0, total - pv - rv) };
}

// True when the user's coins alone pay the full price (app perks: reward coins only).
export function fitsBalance(p: HaatProduct, b: Balances) {
  if (p.perk) return b.reward >= (p.reward || 0);
  return p.inr <= Math.floor(b.pickup / PICKUP_RATE) + Math.floor(b.reward / b.rate);
}

// What coins could cover for a cart, before the shopper chooses at checkout.
export function coinCover(total: number, b: Balances) {
  const pc = Math.min(Math.floor(b.pickup / PICKUP_RATE), total);
  const rc = Math.min(Math.floor(b.reward / b.rate), total - pc);
  return { pc, rc, left: total - pc - rc };
}

// ---------- Orders (sample, on this device) ----------

export type OrderStatus =
  | 'Awaiting approval' | 'Scheduled' | 'Packed' | 'Shipped' | 'Delivered' | 'Ready to collect' | 'Collected'
  | 'Planting' | 'Planted' | 'Active' | 'Cancelled';

export interface HaatOrder {
  id: string;
  lines: Line[];
  name: string;
  createdAt: string;
  pickupCoins: number;
  rewardCoins: number;
  cash: number;
  cashMethod?: 'upi' | 'card';
  status: OrderStatus;
  arriving?: string;   // e.g. "24–26 Dec 2026"
  address?: string;
  fulfil?: Fulfil;
  deliveryCharge?: number;
  history?: { status: OrderStatus; at: string }[];
}

// Cancel is allowed until the order is packed (PRD 10.5). App perks start at once, so they cannot be cancelled.
export const canCancel = (o: HaatOrder) => o.status === 'Awaiting approval' || o.status === 'Scheduled' || o.status === 'Planting';

export interface TrailStep { label: string; done: boolean; at?: string }

// Steps for the order timeline: shipped goods, a tree, or an app perk.
export function orderTrail(o: HaatOrder): TrailStep[] {
  const first: OrderStatus = o.history?.[0]?.status || (shipsSomething(o.lines) ? 'Scheduled' : 'Planting');
  const placed: [OrderStatus, string] = [first, first === 'Awaiting approval' ? 'Placed, waiting for approval' : 'Placed'];
  const steps: [OrderStatus, string][] = o.status === 'Cancelled'
    ? [placed, ['Cancelled', 'Cancelled']]
    : o.status === 'Active'
    ? [['Active', 'Active']]
    : !shipsSomething(o.lines)
      ? [placed, ['Planted', 'Planted']]
      : [
          placed,
          ...(first === 'Awaiting approval' ? [['Scheduled', 'Approved'] as [OrderStatus, string]] : []),
          ['Packed', 'Packed'],
          ...(o.fulfil === 'collect'
            ? [['Ready to collect', 'Ready to collect'], ['Collected', 'Collected']] as [OrderStatus, string][]
            : [['Shipped', 'Shipped'], ['Delivered', 'Delivered']] as [OrderStatus, string][]),
        ];
  const reached = steps.findIndex(([st]) => st === o.status);
  return steps.map(([st, label], i) => ({
    label,
    done: i <= reached,
    at: o.history?.find((h) => h.status === st)?.at || (i === 0 ? o.createdAt : undefined),
  }));
}

const ORDERS_KEY = 'haatOrders';

const dayMonth = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dayMonthYear = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function arrivalWindow(from = new Date()) {
  const a = new Date(from); a.setDate(a.getDate() + 4);
  const b = new Date(from); b.setDate(b.getDate() + 6);
  return `${dayMonth(a)} – ${dayMonthYear(b)}`;
}

export function orderName(lines: Line[]) {
  const first = productById(lines[0]?.id);
  if (!first) return 'Order';
  return first.name + (lines[0].qty > 1 ? ` × ${lines[0].qty}` : '') + (lines.length > 1 ? ` + ${lines.length - 1} more` : '');
}

export const haatOrders = {
  list: async (): Promise<HaatOrder[]> => {
    try {
      const raw = await AsyncStorage.getItem(ORDERS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  },
  get: async (id: string) => (await haatOrders.list()).find((o) => o.id === id) || null,
  place: async (o: Omit<HaatOrder, 'id' | 'createdAt' | 'status' | 'name' | 'arriving'>): Promise<HaatOrder> => {
    const list = await haatOrders.list();
    const perk = o.lines.length === 1 && !!productById(o.lines[0].id)?.perk;
    const ships = shipsSomething(o.lines);
    const order: HaatOrder = {
      ...o,
      id: 'KH' + Date.now().toString(36).toUpperCase().slice(-6),
      name: orderName(o.lines),
      createdAt: new Date().toISOString(),
      status: perk ? 'Active' : !ships ? 'Planting' : needsApproval(o.lines) ? 'Awaiting approval' : 'Scheduled',
      arriving: ships && o.fulfil !== 'collect' ? arrivalWindow() : undefined,
    };
    order.history = [{ status: order.status, at: order.createdAt }];
    await AsyncStorage.setItem(ORDERS_KEY, JSON.stringify([order, ...list]));
    return order;
  },
  cancel: async (id: string): Promise<HaatOrder | null> => {
    const list = await haatOrders.list();
    const o = list.find((x) => x.id === id);
    if (!o) return null;
    if (!canCancel(o)) return o;
    o.status = 'Cancelled';
    o.arriving = undefined;
    o.history = [...(o.history || []), { status: 'Cancelled', at: new Date().toISOString() }];
    await AsyncStorage.setItem(ORDERS_KEY, JSON.stringify(list));
    return o;
  },
};

export type OrderDraft = Omit<HaatOrder, 'id' | 'createdAt' | 'status' | 'name' | 'arriving'>;

// The order waiting for its money payment. Nothing is saved until the payment succeeds (PRD 10.4).
let pending: { draft: OrderDraft; fromCart: boolean } | null = null;

export const haatPayment = {
  start: (draft: OrderDraft, fromCart: boolean) => { pending = { draft, fromCart }; },
  current: () => pending,
  clear: () => { pending = null; },
};

export function paidLine(o: Pick<HaatOrder, 'pickupCoins' | 'rewardCoins' | 'cash' | 'cashMethod'>, fmt: (n: number) => string) {
  const parts: string[] = [];
  if (o.pickupCoins) parts.push(`${fmt(o.pickupCoins)} pickup coins`);
  if (o.rewardCoins) parts.push(`${fmt(o.rewardCoins)} reward coins`);
  if (o.cash) parts.push(`₹${fmt(o.cash)}${o.cashMethod === 'card' ? ' by card' : ' by UPI'}`);
  return parts.join(' + ');
}
