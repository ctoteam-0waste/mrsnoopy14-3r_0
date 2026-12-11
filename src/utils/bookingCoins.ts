import { festivalMultiplierAt } from '../theme/festival';
import { formatNumber } from './numberFormat';

// Black Friday 2026 (27 Nov to 1 Dec IST) ran before festival themes came from the theme
// file, so its 2X window is kept here for bookings made then.
const BF_2026 = [Date.parse('2026-11-27T00:00:00+05:30'), Date.parse('2026-12-01T00:00:00+05:30')];

// Coins to show for a booking: what was credited once it is completed, otherwise
// the estimate saved when it was booked (cancelled bookings keep their estimate).
// null when the booking has neither.
export function bookingCoins(booking: any): number | null {
  const positive = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null);
  if (booking?.status === 'COMPLETED' && typeof booking.totalKarmaCoins === 'number') return booking.totalKarmaCoins;
  const est = positive(booking?.estimatedKarmaCoins) ?? positive(booking?.totalKarmaCoins);
  return est != null ? est * bookingBoost(booking) : est;
}

// Coins multiplier of the festival offer a booking was made in (1 when none). The backend
// adds the bonus when it credits the pickup, so only the estimate shown before then is
// multiplied; credited and cancelled bookings show what they are.
export function bookingBoost(booking: any): number {
  const status = String(booking?.status || '').toUpperCase();
  if (status === 'COMPLETED' || status.startsWith('CANCEL')) return 1;
  const c = booking?.createdAt;
  const t = typeof c === 'number' ? c : typeof c === 'string' ? Date.parse(c) : NaN;
  if (!Number.isFinite(t)) return 1;
  if (t >= BF_2026[0] && t < BF_2026[1]) return 2;
  return festivalMultiplierAt(t);
}

export const formatBookingCoins = (coins: number | null) =>
  coins == null ? '—' : `+${formatNumber(coins)}`;
