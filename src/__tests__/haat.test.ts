import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Balances, DELIVERY_CHARGE, HaatOrder, MAX_QTY, canCancel, coinCover, fitsBalance, haatDelivery, haatOrders, haatPayment,
  isSoldOut, linesTotal, maxPickup, maxQty, maxReward, needsApproval, orderTrail, payBreakdown, pinFromText, productById,
  recentSearches, searchProducts, searchSuggestions, shipsSomething, stockTag, validPin,
} from '../services/haat';

const b: Balances = { pickup: 2480, reward: 18600, rate: 50, tier: 'Gold' };
const all = ['brush', 'tote', 'bottle', 'wrap', 'compost', 'seed', 'tshirt', 'laptop', 'tree', 'freeze'].map((id) => productById(id)!);

beforeEach(async () => { await AsyncStorage.clear(); haatPayment.clear(); });

describe('catalogue and stock', () => {
  it('has every sample product', () => { expect(all.every(Boolean)).toBe(true); });
  it('marks sold out only when stock is 0', () => {
    expect(isSoldOut(productById('tshirt'))).toBe(true);
    expect(isSoldOut(productById('bottle'))).toBe(false);
    expect(isSoldOut(productById('brush'))).toBe(false);
    expect(isSoldOut(undefined)).toBe(false);
  });
  it('describes stock in words', () => {
    expect(stockTag(productById('tshirt')!)).toBe('Sold out');
    expect(stockTag(productById('bottle')!)).toBe('Only 3 left');
    expect(stockTag(productById('brush')!)).toBeNull();
    expect(stockTag(productById('freeze')!)).toBeNull();
    expect(stockTag(productById('tree')!)).toBeNull();
  });
  it('allows one laptop per person and up to MAX_QTY of other items', () => {
    expect(maxQty(productById('laptop'))).toBe(1);
    expect(maxQty(productById('bottle'))).toBe(MAX_QTY);
    expect(maxQty(undefined)).toBe(MAX_QTY);
  });
});

describe('search', () => {
  it('puts names that start with the query first', () => {
    const r = searchProducts(all, 'steel');
    expect(r[0].id).toBe('bottle');
  });
  it('matches every word, in any order and case', () => {
    expect(searchProducts(all, 'BOTTLE steel').map((p) => p.id)).toEqual(['bottle']);
  });
  it('finds words in the tag and description too', () => {
    expect(searchProducts(all, 'plastic-free').map((p) => p.id)).toContain('brush');
  });
  it('returns nothing for an empty or unknown query', () => {
    expect(searchProducts(all, '   ')).toEqual([]);
    expect(searchProducts(all, 'xyzq')).toEqual([]);
  });
  it('ignores punctuation', () => {
    expect(searchProducts(all, 't-shirt!').map((p) => p.id)).toContain('tshirt');
  });
  it('suggests at most 5 names', () => {
    expect(searchSuggestions(all, 'e').length).toBeLessThanOrEqual(5);
    expect(searchSuggestions(all, 'bot')).toEqual([productById('bottle')!.name]);
  });
});

describe('recent searches', () => {
  it('keeps the newest first, without repeats, max 8', async () => {
    for (const q of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9']) await recentSearches.add(q);
    await recentSearches.add('A5');
    const list = await recentSearches.list();
    expect(list[0]).toBe('A5');
    expect(list).toHaveLength(8);
    expect(list.filter((x) => x.toLowerCase() === 'a5')).toHaveLength(1);
  });
  it('ignores blank searches and survives bad data', async () => {
    await recentSearches.add('   ');
    expect(await recentSearches.list()).toEqual([]);
    await AsyncStorage.setItem('haatRecentSearches', '{not json');
    expect(await recentSearches.list()).toEqual([]);
  });
  it('clears', async () => {
    await recentSearches.add('bottle');
    await recentSearches.clear();
    expect(await recentSearches.list()).toEqual([]);
  });
});

describe('coins and money', () => {
  it('pickup coins are used in tens and never above the balance', () => {
    expect(maxPickup(399, 0, b)).toBe(2480);
    expect(maxPickup(100, 0, b)).toBe(1000);
    expect(maxPickup(100, 0, { ...b, pickup: 1237 }) % 10).toBe(0);
  });
  it('reward coins are used in steps of the tier rate', () => {
    const r = maxReward(399, 2480, b);
    expect(r % b.rate).toBe(0);
    expect(r).toBeLessThanOrEqual(b.reward);
    expect(r / b.rate).toBeLessThanOrEqual(399 - 248);
  });
  it('coins never cover more than the total', () => {
    const p = maxPickup(150, 0, b);
    const r = maxReward(150, p, b);
    const { cash, pv, rv } = payBreakdown(150, p, r, b.rate);
    expect(pv + rv).toBeLessThanOrEqual(150);
    expect(cash).toBe(150 - pv - rv);
    expect(cash).toBeGreaterThanOrEqual(0);
  });
  it('pickup + reward + money adds up to the total exactly (Test 4)', () => {
    for (const total of [1, 49, 399, 448, 10049]) {
      const p = maxPickup(total, 0, b);
      const r = maxReward(total, p, b);
      const x = payBreakdown(total, p, r, b.rate);
      expect(x.pv + x.rv + x.cash).toBeCloseTo(total, 6);
    }
  });
  it('knows when coins alone pay for an item', () => {
    expect(fitsBalance(productById('bottle')!, b)).toBe(true);
    expect(fitsBalance(productById('laptop')!, b)).toBe(false);
    expect(fitsBalance(productById('freeze')!, b)).toBe(true);
    expect(fitsBalance(productById('freeze')!, { ...b, reward: 10 })).toBe(false);
  });
  it('splits what coins could cover in the cart', () => {
    expect(coinCover(1000, b)).toEqual({ pc: 248, rc: 372, left: 380 });
    expect(coinCover(100, b)).toEqual({ pc: 100, rc: 0, left: 0 });
  });
  it('adds up cart lines', () => {
    expect(linesTotal([{ id: 'bottle', qty: 2 }, { id: 'tote', qty: 1 }])).toBe(947);
    expect(linesTotal([{ id: 'gone', qty: 3 }])).toBe(0);
  });
});

describe('delivery anywhere in India', () => {
  it('checks the PIN format', () => {
    expect(validPin('560001')).toBe(true);
    expect(validPin('060001')).toBe(false);
    expect(validPin('56000')).toBe(false);
    expect(validPin('5600011')).toBe(false);
    expect(validPin('56a001')).toBe(false);
  });
  it('reads the PIN from an address', () => {
    expect(pinFromText('B-204, Sector 45, Gurugram, Haryana 122003')).toBe('122003');
    expect(pinFromText('Flat 12, no pin here')).toBe('');
    expect(pinFromText(undefined)).toBe('');
  });
  it('serves every valid PIN for the same charge, with no subscriber discount', async () => {
    for (const pin of ['122003', '560001', '999999', '190001']) {
      expect(await haatDelivery.check(pin)).toEqual({ pin, served: true, charge: DELIVERY_CHARGE });
    }
    expect((await haatDelivery.check('12345')).served).toBe(false);
  });
  it('knows what ships and what needs approval', () => {
    expect(shipsSomething([{ id: 'tree', qty: 1 }])).toBe(false);
    expect(shipsSomething([{ id: 'freeze', qty: 1 }])).toBe(false);
    expect(shipsSomething([{ id: 'tree', qty: 1 }, { id: 'tote', qty: 1 }])).toBe(true);
    expect(needsApproval([{ id: 'laptop', qty: 1 }])).toBe(true);
    expect(needsApproval([{ id: 'tote', qty: 1 }])).toBe(false);
  });
});

describe('orders', () => {
  const base = { pickupCoins: 100, rewardCoins: 0, cash: 0 };

  it('places a delivery order with an arrival window', async () => {
    const o = await haatOrders.place({ ...base, lines: [{ id: 'tote', qty: 1 }], fulfil: 'deliver', deliveryCharge: DELIVERY_CHARGE });
    expect(o.status).toBe('Scheduled');
    expect(o.arriving).toBeTruthy();
    expect(o.id).toMatch(/^KH[0-9A-Z]{6}$/);
    expect(await haatOrders.get(o.id)).toMatchObject({ id: o.id, deliveryCharge: DELIVERY_CHARGE });
  });
  it('a collection order has no arrival date and its own steps', async () => {
    const o = await haatOrders.place({ ...base, lines: [{ id: 'tote', qty: 1 }], fulfil: 'collect' });
    expect(o.arriving).toBeUndefined();
    expect(orderTrail(o).map((s) => s.label)).toEqual(['Placed', 'Packed', 'Ready to collect', 'Collected']);
  });
  it('a laptop order waits for approval and adds an Approved step', async () => {
    const o = await haatOrders.place({ ...base, lines: [{ id: 'laptop', qty: 1 }], fulfil: 'deliver' });
    expect(o.status).toBe('Awaiting approval');
    expect(orderTrail(o).map((s) => s.label)).toEqual(['Placed, waiting for approval', 'Approved', 'Packed', 'Shipped', 'Delivered']);
    expect(orderTrail(o).filter((s) => s.done)).toHaveLength(1);
    expect(canCancel(o)).toBe(true);
  });
  it('a tree is planted, a perk is active at once', async () => {
    const tree = await haatOrders.place({ ...base, lines: [{ id: 'tree', qty: 1 }] });
    expect(tree.status).toBe('Planting');
    expect(orderTrail(tree).map((s) => s.label)).toEqual(['Placed', 'Planted']);
    const perk = await haatOrders.place({ ...base, lines: [{ id: 'freeze', qty: 1 }] });
    expect(perk.status).toBe('Active');
    expect(canCancel(perk)).toBe(false);
  });
  it('cancels until packed, and only once', async () => {
    const o = await haatOrders.place({ ...base, lines: [{ id: 'tote', qty: 1 }], fulfil: 'deliver' });
    const c = await haatOrders.cancel(o.id);
    expect(c?.status).toBe('Cancelled');
    expect(c?.arriving).toBeUndefined();
    expect(orderTrail(c!).map((s) => s.label)).toEqual(['Placed', 'Cancelled']);
    const again = await haatOrders.cancel(o.id);
    expect(again?.history?.filter((h) => h.status === 'Cancelled')).toHaveLength(1);
    expect(await haatOrders.cancel('nope')).toBeNull();
  });
  it('cannot cancel once packed', () => {
    const packed = { status: 'Packed', lines: [{ id: 'tote', qty: 1 }] } as HaatOrder;
    expect(canCancel(packed)).toBe(false);
  });
  it('lists newest first and survives bad data', async () => {
    const a = await haatOrders.place({ ...base, lines: [{ id: 'tote', qty: 1 }] });
    const c = await haatOrders.place({ ...base, lines: [{ id: 'seed', qty: 2 }] });
    expect((await haatOrders.list()).map((o) => o.id)).toEqual([c.id, a.id]);
    await AsyncStorage.setItem('haatOrders', 'oops');
    expect(await haatOrders.list()).toEqual([]);
  });
});

describe('payment hand-off', () => {
  it('keeps the order waiting for payment until cleared', () => {
    expect(haatPayment.current()).toBeNull();
    haatPayment.start({ lines: [{ id: 'tote', qty: 1 }], pickupCoins: 0, rewardCoins: 0, cash: 149, cashMethod: 'upi' }, true);
    expect(haatPayment.current()?.draft.cash).toBe(149);
    expect(haatPayment.current()?.fromCart).toBe(true);
    haatPayment.clear();
    expect(haatPayment.current()).toBeNull();
  });
});
