import { formatNumber } from './numberFormat';

// Streak → Reward Wallet conversion leagues (KAR-1335). The backend decides the league
// and the rate; this table holds the same ladder plus each league's look.
// Pickup Wallet is always a fixed 10:1 and is NOT part of this ladder — see PICKUP_RATE.
// `rate` = coins per ₹1 (e.g. 20 means 20 coins = ₹1). Lower rate = better payout.

export type LedgerType = 'pickup' | 'reward';

export const PICKUP_RATE = 10; // Pickup Wallet: fixed 10 coins = ₹1, never affected by streak
export const STREAK_FREEZE_COST = 3000; // reward coins spent to freeze one missed day
export const STREAK_CHALLENGE_DAYS = 365;

export interface StreakTier {
  name: string;
  minDay: number;
  maxDay: number;
  rate: number; // coins per ₹1
  color: string;
}

// Eco Starter → Eco Guardian, exactly matching the backend table.
export const STREAK_TIERS: StreakTier[] = [
  { name: 'Eco Starter',  minDay: 1,   maxDay: 7,   rate: 100, color: '#16a34a' },
  { name: 'Eco Rider',    minDay: 8,   maxDay: 30,  rate: 75,  color: '#0284c7' },
  { name: 'Eco Warrior',  minDay: 31,  maxDay: 60,  rate: 50,  color: '#ea580c' },
  { name: 'Eco Crusader', minDay: 61,  maxDay: 120, rate: 30,  color: '#dc2626' },
  { name: 'Eco Champion', minDay: 121, maxDay: 240, rate: 20,  color: '#7c3aed' },
  { name: 'Eco Guardian', minDay: 241, maxDay: 365, rate: 10,  color: '#ca8a04' },
];

export function tierByName(name?: string | null): StreakTier {
  return STREAK_TIERS.find((t) => t.name === name) || STREAK_TIERS[0];
}

// ₹ value of a coin amount at a given rate (coins per ₹1). Returns a number.
export function rupeesFor(coins: number, rate: number): number {
  if (!rate) return 0;
  return coins / rate;
}

// "₹20" for whole values, "₹13.3" otherwise, with commas ("₹1,250") — no trailing ".00".
export function formatRupees(amount: number): string {
  const rounded = Math.round(amount * 10) / 10;
  return `₹${formatNumber(rounded, 1)}`;
}
