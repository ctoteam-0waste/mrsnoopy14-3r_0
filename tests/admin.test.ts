import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/models.js';
import { ADMIN, app, auth, pid, resetDb, startDb, stopDb } from './helpers.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

// A real 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

describe('KAR-1222: product image upload', () => {
  it('stores a real image, serves it, and the product can use it', async () => {
    const r = await request(app).post('/admin/uploads').set(ADMIN).set('content-type', 'image/png').send(PNG);
    expect(r.status).toBe(201);
    expect(r.body.url).toMatch(/^http:\/\/localhost:\d+\/uploads\/products\/[0-9a-f-]+\.png$/);
    expect(r.body.bytes).toBe(PNG.length);

    const served = await request(app).get(new URL(r.body.url).pathname);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(served.body as Buffer, PNG)).toBe(0);

    const id = await pid('power-bank');
    const patched = await request(app).patch(`/admin/products/${id}`).set(ADMIN).send({ images: [r.body.url] });
    expect(patched.status).toBe(200);
    expect(patched.body.product.images).toEqual([r.body.url]);
    expect(patched.body.product.stock).toBeGreaterThan(0); // other fields untouched

    expect(await AuditLog.countDocuments({ action: 'image.upload' })).toBe(1);
  });

  it('refuses a file that only claims to be an image', async () => {
    const r = await request(app).post('/admin/uploads').set(ADMIN).set('content-type', 'image/jpeg').send(Buffer.from('<script>alert(1)</script>'));
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('BAD_IMAGE_TYPE');
  });

  it('refuses other file types, empty files and files over 5 MB', async () => {
    const svg = await request(app).post('/admin/uploads').set(ADMIN).set('content-type', 'image/svg+xml').send(Buffer.from('<svg/>'));
    expect(svg.body.error.code).toBe('BAD_IMAGE_TYPE');
    const empty = await request(app).post('/admin/uploads').set(ADMIN).set('content-type', 'image/png').send(Buffer.alloc(0));
    expect(empty.status).toBe(400);
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const tooBig = await request(app).post('/admin/uploads').set(ADMIN).set('content-type', 'image/png').send(big);
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe('TOO_LARGE');
  });

  it('is for admins only', async () => {
    const r = await request(app).post('/admin/uploads').set(auth('user1')).set('content-type', 'image/png').send(PNG);
    expect(r.status).toBe(403);
    const anon = await request(app).post('/admin/uploads').set('content-type', 'image/png').send(PNG);
    expect(anon.status).toBe(401);
  });
});

describe('KAR-1205 / KAR-1263: contract, docs and admin screens are served', () => {
  it('serves the OpenAPI file, the docs page and the admin page', async () => {
    const spec = await request(app).get('/openapi.yaml');
    expect(spec.status).toBe(200);
    expect(spec.text).toContain('openapi: 3.1.0');
    expect((await request(app).get('/docs')).text).toContain('swagger-ui');
    const admin = await request(app).get('/admin-ui/');
    expect(admin.status).toBe(200);
    expect(admin.text).toContain('Karma Haat admin');
  });
});

describe('HTTP basics', () => {
  it('allows only listed browser origins', async () => {
    const ok = await request(app).options('/products').set('origin', 'http://localhost:3000');
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(ok.headers['access-control-allow-headers']).toContain('idempotency-key');
    const bad = await request(app).get('/products').set('origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers bad JSON with 400, not 500', async () => {
    const r = await request(app).post('/checkout/quote').set(auth('user1')).set('content-type', 'application/json').send('{"items": [');
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('INVALID_JSON');
  });
});
