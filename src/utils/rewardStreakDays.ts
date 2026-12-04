import { bookingService } from '../services/booking';
import { profileService } from '../services/profile';
import { loadQuizDays } from './quizHistory';
import { getToken } from './tokenStore';
import { getStableUserSuffix } from './userId';

// IST days (YYYY-MM-DD) with each activity that counts toward the reward streak.
export type RewardStreakDays = { pickup: string[]; quiz: string[]; referral: string[] };

const IST_MS = 5.5 * 60 * 60 * 1000;

function istDay(t: unknown): string | null {
  if (!t) return null;
  const ms = new Date(t as any).getTime();
  return Number.isNaN(ms) ? null : new Date(ms + IST_MS).toISOString().slice(0, 10);
}

// When the booking was completed: its COMPLETED tracking entry, which never changes.
// Agent verification (PICKED_UP) alone doesn't count.
function completedAt(b: any): unknown {
  const entry = (Array.isArray(b?.tracking) ? b.tracking : []).find((t: any) => t?.status === 'COMPLETED');
  return entry?.timestamp || entry?.time || entry?.at || entry?.createdAt || entry?.date || null;
}

const isReferralTx = (tx: any) =>
  tx?.source ? tx.source === 'REFERRAL' : /referr/i.test(String(tx?.description || ''));

const uniqSorted = (list: (string | null)[]) => [...new Set(list.filter((d): d is string => !!d))].sort();

// Completed pickups, finished daily quizzes and referral credits, by day.
export async function loadRewardStreakDays(): Promise<RewardStreakDays> {
  const token = await getToken();
  const [bookings, quiz, txs] = await Promise.all([
    bookingService.getAllMyBookings().catch(() => [] as any[]),
    loadQuizDays(getStableUserSuffix(token)).then((q) => q.days).catch(() => [] as string[]),
    profileService.getTransactionHistory().catch(() => [] as any[]),
  ]);
  return {
    pickup: uniqSorted((Array.isArray(bookings) ? bookings : []).filter((b: any) => b?.status === 'COMPLETED').map((b) => istDay(completedAt(b)))),
    quiz: uniqSorted(quiz),
    referral: uniqSorted((Array.isArray(txs) ? txs : []).filter(isReferralTx).map((tx: any) => istDay(tx?.createdAt))),
  };
}
