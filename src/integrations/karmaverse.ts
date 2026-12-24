/**
 * Everything Karma Haat needs from Karmaverse: login, the KC wallet, subscription status
 * and push/email delivery. Two implementations:
 *   - MockKarmaverse: local fake for development and tests.
 *   - LiveKarmaverse: HTTP calls. The endpoint paths below are placeholders:
 *     confirm them with the Karmaverse team and change only this file.
 */
import { randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { config, adminUserIds } from '../config.js';
import { MockWallet } from '../models.js';
import { AppError, unauthorized, upstream } from '../lib/errors.js';

export interface AuthUser {
  id: string;
  roles: string[];
  isAdmin: boolean;
}

export interface OutgoingMessage {
  userId: string;
  channels: ('push' | 'email' | 'sms')[];
  title: string;
  body: string;
  deepLink: string;
  imageUrl?: string;
  email?: { subject: string; html: string };
}

export interface Karmaverse {
  verifyToken(token: string): Promise<AuthUser>;
  getBalance(userId: string): Promise<number>;
  /** Takes KC out of the spendable balance in one atomic step. Same key = same hold. */
  holdKc(input: { userId: string; amount: number; key: string; reason: string }): Promise<{ holdId: string }>;
  captureKc(input: { userId: string; holdId: string; key: string }): Promise<void>;
  releaseKc(input: { userId: string; holdId: string; key: string }): Promise<void>;
  /** Gives captured KC back (cancel, refund). Same key = credited once. */
  creditKc(input: { userId: string; amount: number; key: string; reason: string }): Promise<void>;
  isSubscriber(userId: string): Promise<boolean>;
  send(msg: OutgoingMessage): Promise<void>;
}

export class InsufficientKcError extends AppError {
  constructor() {
    super(402, 'NOT_ENOUGH_KC', 'Your KC balance has changed. Check the amount and try again.');
  }
}

function isAdmin(userId: string, roles: string[]) {
  return adminUserIds.has(userId) || roles.includes(config.KARMAVERSE_ADMIN_ROLE);
}

// ---------------------------------------------------------------------------
class MockKarmaverse implements Karmaverse {
  readonly sent: OutgoingMessage[] = [];
  private subscribers = new Set(config.MOCK_SUBSCRIBER_IDS.split(',').map((s) => s.trim()).filter(Boolean));

  async verifyToken(token: string): Promise<AuthUser> {
    // "dev:<userId>" or "dev:<userId>:admin"
    const m = /^dev:([\w-]+)(:admin)?$/.exec(token);
    if (!m) throw unauthorized();
    const roles = m[2] ? [config.KARMAVERSE_ADMIN_ROLE] : [];
    return { id: m[1], roles, isAdmin: isAdmin(m[1], roles) };
  }

  private async wallet(userId: string) {
    return MockWallet.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId, balance: config.MOCK_START_BALANCE_KC, holds: [], credits: [] } },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async getBalance(userId: string) {
    return (await this.wallet(userId))!.balance;
  }

  async holdKc({ userId, amount, key }: { userId: string; amount: number; key: string }) {
    await this.wallet(userId);
    const existing = await MockWallet.findOne({ userId, 'holds.key': key }, { 'holds.$': 1 });
    if (existing) return { holdId: existing.holds[0].id! };
    const id = `hold_${randomUUID()}`;
    const res = await MockWallet.updateOne(
      { userId, balance: { $gte: amount }, 'holds.key': { $ne: key } },
      { $inc: { balance: -amount }, $push: { holds: { id, key, amount, status: 'held' } } },
    );
    if (res.modifiedCount === 0) {
      const again = await MockWallet.findOne({ userId, 'holds.key': key }, { 'holds.$': 1 });
      if (again) return { holdId: again.holds[0].id! };
      throw new InsufficientKcError();
    }
    return { holdId: id };
  }

  async captureKc({ userId, holdId }: { userId: string; holdId: string }) {
    await MockWallet.updateOne({ userId, holds: { $elemMatch: { id: holdId, status: 'held' } } }, { $set: { 'holds.$.status': 'captured' } });
  }

  async releaseKc({ userId, holdId }: { userId: string; holdId: string }) {
    const w = await MockWallet.findOne({ userId, 'holds.id': holdId }, { 'holds.$': 1 });
    if (!w) return;
    await MockWallet.updateOne(
      { userId, holds: { $elemMatch: { id: holdId, status: 'held' } } },
      { $set: { 'holds.$.status': 'released' }, $inc: { balance: w.holds[0].amount! } },
    );
  }

  async creditKc({ userId, amount, key }: { userId: string; amount: number; key: string }) {
    await this.wallet(userId);
    await MockWallet.updateOne({ userId, 'credits.key': { $ne: key } }, { $inc: { balance: amount }, $push: { credits: { key, amount } } });
  }

  async isSubscriber(userId: string) {
    return this.subscribers.has(userId);
  }

  setSubscriber(userId: string, on: boolean) {
    if (on) this.subscribers.add(userId);
    else this.subscribers.delete(userId);
  }

  async send(msg: OutgoingMessage) {
    this.sent.push(msg);
  }
}

// ---------------------------------------------------------------------------
class LiveKarmaverse implements Karmaverse {
  private jwks = config.KARMAVERSE_JWKS_URL ? createRemoteJWKSet(new URL(config.KARMAVERSE_JWKS_URL)) : null;
  private secret = config.KARMAVERSE_JWT_SECRET ? new TextEncoder().encode(config.KARMAVERSE_JWT_SECRET) : null;

  async verifyToken(token: string): Promise<AuthUser> {
    let payload: JWTPayload;
    try {
      const opts = config.KARMAVERSE_JWT_ISSUER ? { issuer: config.KARMAVERSE_JWT_ISSUER } : {};
      if (this.jwks) payload = (await jwtVerify(token, this.jwks, opts)).payload;
      else if (this.secret) payload = (await jwtVerify(token, this.secret, opts)).payload;
      else throw new Error('Set KARMAVERSE_JWKS_URL or KARMAVERSE_JWT_SECRET');
    } catch {
      throw unauthorized();
    }
    // TODO(confirm): claim names used by Karmaverse tokens.
    const id = String(payload.sub ?? '');
    if (!id) throw unauthorized();
    const roles = Array.isArray(payload.roles) ? (payload.roles as string[]) : [];
    return { id, roles, isAdmin: isAdmin(id, roles) };
  }

  private async call<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await fetch(`${config.KARMAVERSE_API_URL}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.KARMAVERSE_API_KEY}`,
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 402 || res.status === 409) {
      const data = (await res.json().catch(() => ({}))) as { code?: string };
      if (data.code === 'INSUFFICIENT_BALANCE' || res.status === 402) throw new InsufficientKcError();
    }
    if (!res.ok) throw upstream('KARMAVERSE_ERROR', `Karmaverse ${method} ${path} failed with ${res.status}`);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  // TODO(confirm): all paths and response shapes below with the Karmaverse team.
  async getBalance(userId: string) {
    return (await this.call<{ balance: number }>('GET', `/wallet/${encodeURIComponent(userId)}/balance`)).balance;
  }
  async holdKc(i: { userId: string; amount: number; key: string; reason: string }) {
    return this.call<{ holdId: string }>('POST', '/wallet/holds', { userId: i.userId, amount: i.amount, reason: i.reason }, i.key);
  }
  async captureKc(i: { holdId: string; key: string }) {
    await this.call('POST', `/wallet/holds/${i.holdId}/capture`, {}, i.key);
  }
  async releaseKc(i: { holdId: string; key: string }) {
    await this.call('POST', `/wallet/holds/${i.holdId}/release`, {}, i.key);
  }
  async creditKc(i: { userId: string; amount: number; key: string; reason: string }) {
    await this.call('POST', '/wallet/credits', { userId: i.userId, amount: i.amount, reason: i.reason }, i.key);
  }
  async isSubscriber(userId: string) {
    return (await this.call<{ active: boolean }>('GET', `/users/${encodeURIComponent(userId)}/subscription`)).active;
  }
  async send(msg: OutgoingMessage) {
    await this.call('POST', '/notifications', msg);
  }
}

export const karmaverse: Karmaverse = config.KARMAVERSE_MODE === 'live' ? new LiveKarmaverse() : new MockKarmaverse();
export const mockKarmaverse = () => karmaverse as MockKarmaverse;
