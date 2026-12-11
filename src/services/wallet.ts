import api from './api';

// Coin expiry. Every credit is a batch with its own IST expiry date. Users not yet
// on batches get `onCoinBatches: false` and none of the expiry fields, and on a
// backend without these endpoints the calls fail: both mean "today's wallet".

export type Ledger = 'pickup' | 'reward';

export interface WalletSummary {
  onCoinBatches: boolean;
  available: { pickup: number; reward: number; total: number };
  pending: number;
  totalEarned?: number;
  expiringSoon?: { amount: number; withinDays: number; pickup?: number; reward?: number } | null;
  nextExpiry?: { date: string; amount: number } | null;
}

export type BatchStatus = 'ACTIVE' | 'PARTIALLY_USED' | 'EXHAUSTED' | 'EXPIRED' | 'REVERSED' | 'FORFEITED';

export interface CoinBatch {
  id: string;
  ledger: Ledger;
  source: string;
  credited: number;
  remaining: number;
  creditedAt?: string;
  expiryDate: string | null;
  status: BatchStatus;
  neverExpires?: boolean;
}

export interface BatchPage {
  onCoinBatches: boolean;
  items: CoinBatch[];
  total: number;
  page: number;
  limit: number;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const walletService = {
  getSummary: async (): Promise<WalletSummary | null> => {
    const response = await api.get('/api/v1/wallet/summary');
    const d = response.data?.data ?? response.data;
    if (!d?.available) return null;
    return {
      onCoinBatches: d.onCoinBatches === true,
      available: { pickup: num(d.available.pickup), reward: num(d.available.reward), total: num(d.available.total) },
      pending: num(d.pending),
      totalEarned: d.totalEarned == null ? undefined : num(d.totalEarned),
      expiringSoon: d.expiringSoon ?? null,
      nextExpiry: d.nextExpiry ?? null,
    };
  },

  getBatches: async (params: { ledger?: Ledger; page?: number; limit?: number } = {}): Promise<BatchPage> => {
    const response = await api.get('/api/v1/wallet/batches', { params });
    const d = response.data?.data ?? response.data;
    const items: CoinBatch[] = Array.isArray(d?.items) ? d.items : [];
    return { onCoinBatches: d?.onCoinBatches === true, items, total: num(d?.total) || items.length, page: num(d?.page) || 1, limit: num(d?.limit) || 20 };
  },
};

// Days in the "expiring soon" window, from the server; 15 if it ever goes missing.
export const expiringWindow = (s?: WalletSummary | null) => s?.expiringSoon?.withinDays || 15;
