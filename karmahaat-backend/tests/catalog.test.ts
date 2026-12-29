import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { moneyForKc } from '../src/lib/pricing.js';
import { Event } from '../src/models.js';
import { ADMIN, app, auth, resetDb, startDb, stopDb } from './helpers.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const names = (r: request.Response) => r.body.items.map((i: { name: string }) => i.name);

describe('PRD test 1: text and voice search', () => {
  it('finds products by name, tag and with a typo', async () => {
    expect(names(await request(app).get('/search?q=tote'))).toEqual(['Cotton tote bag']);
    expect(names(await request(app).get('/search?q=powr bank'))).toContain('Power bank');
    expect(names(await request(app).get('/search?q=bag'))).toEqual(expect.arrayContaining(['Handbag', 'Cotton tote bag']));
    expect(names(await request(app).get('/search?q=earbuds&type=voice'))).toEqual(['Earphones']);
  });

  it('shows close matches and popular items when nothing matches, and logs it', async () => {
    const r = await request(app).get('/search?q=xyzzy');
    expect(r.body.total).toBe(0);
    expect(r.body.popular.length).toBeGreaterThan(0);
    const e = await Event.findOne({ name: 'search' }).lean();
    expect(e!.props).toMatchObject({ query: 'xyzzy', resultsCount: 0, noResults: true });
  });

  it('suggests as you type', async () => {
    const r = await request(app).get('/search/suggest?q=cot');
    expect(r.body.suggestions[0].text).toBe('cotton tote bag');
  });

  it('filters by Fits your balance', async () => {
    const r = await request(app).get('/products?fitsBalance=true').set(auth('u1'));
    expect(names(r)).not.toContain('Smartphone');
    expect(r.body.balanceKc).toBe(2450);
  });
});

describe('PRD test 16: logged-out product page', () => {
  it('shows the product without login but checkout needs sign-in', async () => {
    const p = await request(app).get('/products/power-bank');
    expect(p.status).toBe(200);
    expect(p.body.viewer.signedIn).toBe(false);
    expect(p.body.product.kcPrice).toBe(1000);
    const q = await request(app).post('/checkout/quote').send({ items: [{ productId: p.body.product.id, qty: 1 }], fulfilment: 'collect' });
    expect(q.status).toBe(401);
  });

  it('lists live products in the sitemap', async () => {
    const r = await request(app).get('/sitemap.xml');
    expect(r.text).toContain('/haat/p/power-bank');
  });
});

describe('Admin products (PRD 10.1)', () => {
  it('will not publish a product without images and prices', async () => {
    const c = await request(app).post('/admin/products').set(ADMIN).send({ slug: 'lunch-coupon', name: 'Lunch coupon', category: 'Food', kcPrice: 200, pricePaise: 0, deliverable: false });
    expect(c.status).toBe(201);
    const p = await request(app).post(`/admin/products/${c.body.product._id}/publish`).set(ADMIN);
    expect(p.status).toBe(400);
    expect(p.body.error.details.missing).toEqual(['images', 'rupee price']);
  });
});

describe('pricing', () => {
  it('splits KC and money with money rounded up to the paise', () => {
    expect(moneyForKc(1000, 99900, 1000)).toBe(0);
    expect(moneyForKc(1000, 99900, 0)).toBe(99900);
    expect(moneyForKc(1000, 99900, 333)).toBe(66634); // 667/1000 * 99900 = 66633.3 -> up
    expect(() => moneyForKc(1000, 99900, 1001)).toThrow();
  });
});
