import { streakService } from '../services/streak';
import { bookingService } from '../services/booking';
import { quizStreakFrom } from './quizHistory';

export type PickupStreakView = { streak: number; activeToday: boolean };

const IST_MS = 5.5 * 60 * 60 * 1000;
const istDate = (t: string | number | Date) => new Date(new Date(t).getTime() + IST_MS).toISOString().slice(0, 10);

// When the booking was completed: its COMPLETED tracking entry, which never changes.
// (updatedAt moves later, e.g. when the user rates the pickup.)
function completedAt(b: any): string | null {
  const entry = (Array.isArray(b?.tracking) ? b.tracking : []).find((t: any) => t?.status === 'COMPLETED');
  return entry?.timestamp || entry?.time || entry?.at || entry?.createdAt || entry?.date || null;
}

// Pickup streak: IST days in a row with at least one COMPLETED booking. GET
// /streak/pickup is the source. Until the backend ships it (404), the same rule
// runs on every page of the user's bookings, the way the backend counts it.
export async function loadPickupStreak(): Promise<PickupStreakView> {
  const server = await streakService.getPickup();
  if (server) return { streak: server.currentStreak, activeToday: server.pickedUpToday };
  const list = await bookingService.getAllMyBookings().catch(() => []);
  const days = list
    .filter((b: any) => b?.status === 'COMPLETED')
    .map(completedAt)
    .filter((t): t is string => !!t && !Number.isNaN(new Date(t).getTime()))
    .map(istDate);
  const todayIst = istDate(Date.now());
  // quizStreakFrom reads dates in the device's zone; pass "now" shifted so it reads IST.
  const base = new Date(Date.now() + IST_MS + new Date().getTimezoneOffset() * 60000);
  return { streak: quizStreakFrom(days, base), activeToday: days.includes(todayIst) };
}
