/**
 * Catalogue and search. The launch catalogue is small (tens of products), so search
 * scores live products in memory: prefix and typo-tolerant matching without extra
 * infrastructure. Move to Atlas Search when the catalogue passes a few thousand items.
 */
import { z } from 'zod';
import { Product, type ProductT } from '../models.js';
import { karmaverse } from '../integrations/karmaverse.js';
import { notFound } from '../lib/errors.js';

export const ListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().max(50).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  fitsBalance: z.enum(['true', 'false']).optional(),
  maxKc: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['relevance', 'popular', 'kc_asc', 'kc_desc', 'newest']).default('relevance'),
  type: z.enum(['text', 'voice']).default('text'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListQueryT = z.infer<typeof ListQuery>;

const NEW_DAYS = 7;
let cache: { at: number; items: ProductT[] } | null = null;

export async function liveProducts(): Promise<ProductT[]> {
  if (cache && Date.now() - cache.at < 30_000) return cache.items;
  const items = (await Product.find({ status: 'live' }).lean()) as ProductT[];
  cache = { at: Date.now(), items };
  return items;
}
export function clearCatalogCache() {
  cache = null;
}

export function toCard(p: ProductT) {
  const published = p.publishedAt ?? (p as unknown as { createdAt: Date }).createdAt;
  return {
    id: String(p._id),
    slug: p.slug,
    name: p.name,
    category: p.category,
    image: p.images[0] ?? null,
    kcPrice: p.kcPrice,
    pricePaise: p.pricePaise,
    inStock: p.stock > 0,
    isNew: !!published && Date.now() - new Date(published).getTime() < NEW_DAYS * 86400000,
  };
}

export function toDetail(p: ProductT, extra: { deliveryChargeKc: number; deliveryChargePaise: number; freeForSubscriber: boolean }) {
  return {
    ...toCard(p),
    description: p.description,
    images: p.images,
    stock: p.stock,
    warranty: p.warranty,
    returnTerms: p.returnTerms,
    partner: p.partner,
    deliverable: p.deliverable,
    collection: true,
    maxPerUser: p.maxPerUser,
    delivery: p.deliverable ? extra : null,
  };
}

// --- matching -------------------------------------------------------------
function norm(s: string) {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function lev(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function words(p: ProductT) {
  return norm([p.name, p.category, ...(p.tags ?? [])].join(' ')).split(' ');
}

/** Score: every query word must match a product word exactly, by prefix, or within the typo budget. */
function score(p: ProductT, qWords: string[], typoBudget: (w: string) => number) {
  const pw = words(p);
  let total = 0;
  for (const q of qWords) {
    let best = 0;
    for (const w of pw) {
      if (w === q) best = Math.max(best, 3);
      else if (w.startsWith(q)) best = Math.max(best, 2);
      else if (lev(q, w, typoBudget(q)) <= typoBudget(q)) best = Math.max(best, 1);
    }
    if (best === 0) return 0;
    total += best;
  }
  if (norm(p.name).startsWith(qWords.join(' '))) total += 2;
  return total;
}

const strict = (w: string) => (w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0);
const loose = (w: string) => (w.length >= 5 ? 2 : 1);

export async function listProducts(query: ListQueryT, userId?: string) {
  let items = await liveProducts();
  const qWords = query.q ? norm(query.q).split(' ').filter(Boolean) : [];
  const scores = new Map<string, number>();
  if (qWords.length) {
    for (const p of items) scores.set(String(p._id), score(p, qWords, strict));
    items = items.filter((p) => scores.get(String(p._id))! > 0);
  }
  if (query.category) items = items.filter((p) => p.category === query.category);
  if (query.inStock === 'true') items = items.filter((p) => p.stock > 0);
  if (query.maxKc != null) items = items.filter((p) => p.kcPrice <= query.maxKc!);
  let balanceKc: number | null = null;
  if (query.fitsBalance === 'true' && userId) {
    balanceKc = await karmaverse.getBalance(userId);
    items = items.filter((p) => p.kcPrice <= balanceKc!);
  }

  const created = (p: ProductT) => new Date(p.publishedAt ?? (p as unknown as { createdAt: Date }).createdAt).getTime();
  const sorters: Record<ListQueryT['sort'], (a: ProductT, b: ProductT) => number> = {
    relevance: (a, b) => (scores.get(String(b._id)) ?? 0) - (scores.get(String(a._id)) ?? 0) || b.soldCount - a.soldCount,
    popular: (a, b) => b.soldCount - a.soldCount,
    kc_asc: (a, b) => a.kcPrice - b.kcPrice,
    kc_desc: (a, b) => b.kcPrice - a.kcPrice,
    newest: (a, b) => created(b) - created(a),
  };
  items = [...items].sort(sorters[query.sort]);

  const total = items.length;
  const pageItems = items.slice((query.page - 1) * query.limit, query.page * query.limit).map(toCard);

  // No results (DRD 7): close matches and popular items.
  let closeMatches: ReturnType<typeof toCard>[] = [];
  let popular: ReturnType<typeof toCard>[] = [];
  if (qWords.length && total === 0) {
    const all = await liveProducts();
    closeMatches = all
      .map((p) => ({ p, s: score(p, qWords, loose) || Math.max(...qWords.map((q) => (words(p).some((w) => w.includes(q) || q.includes(w)) ? 1 : 0))) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 6)
      .map((x) => toCard(x.p));
    popular = [...all].sort((a, b) => b.soldCount - a.soldCount).slice(0, 6).map(toCard);
  }
  return { total, page: query.page, items: pageItems, closeMatches, popular, balanceKc };
}

export async function suggest(q: string) {
  const qWords = norm(q).split(' ').filter(Boolean);
  if (!qWords.length) return [];
  const all = await liveProducts();
  return all
    .map((p) => ({ p, s: score(p, qWords, strict) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.p.soldCount - a.p.soldCount)
    .slice(0, 6)
    .map((x) => ({ text: x.p.name.toLowerCase(), slug: x.p.slug }));
}

export async function categories() {
  const all = await liveProducts();
  const counts = new Map<string, number>();
  for (const p of all) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return [...counts.entries()].map(([name, count]) => ({ name, count }));
}

export async function getProductBySlugOrId(slugOrId: string) {
  const p = (await Product.findOne({ status: 'live', $or: [{ slug: slugOrId }, ...(/^[a-f0-9]{24}$/.test(slugOrId) ? [{ _id: slugOrId }] : [])] }).lean()) as ProductT | null;
  if (!p) throw notFound('This product is not available.');
  return p;
}
