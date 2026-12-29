import api from './api';

// Pickup dates and time slots come from the backend (GET /api/v1/bookings/slots): pickups on
// Saturday and Sunday only, 4 slots a day, up to 30 days ahead, and a slot can be booked
// until its start time. Dates are IST and worked out on the server, so the phone's clock doesn't
// matter. Load it every time Schedule pickup opens; it moves forward by itself each day.

export interface PickupSlot { id: string; label: string; available: boolean }

export interface PickupDate {
  date: string;              // YYYY-MM-DD, IST
  day: string;               // MON ... SUN
  available: boolean;
  label?: string;            // only when not available, e.g. "Full"
  slots: PickupSlot[];
}

export interface PickupCalendar { from: string; to: string; nextFrom: string | null; dates: PickupDate[] }

// Booking errors that mean "the calendar you saw is out of date": show the message, reload.
export const SLOT_ERROR_CODES = ['PICKUP_DAY_NOT_AVAILABLE', 'INVALID_TIME_SLOT', 'SLOT_CLOSED'];

export const isSlotError = (error: any) =>
  error?.response?.status === 400 && SLOT_ERROR_CODES.includes(error?.response?.data?.code);

const DAY_NAMES: Record<string, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Today's date in India, YYYY-MM-DD.
export const todayInIndia = (now = Date.now()) => new Date(now + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

// What a date card shows: "Today" or the day, the day of the month and the month.
export function dateCard(d: PickupDate, today = todayInIndia()) {
  const [, m, dd] = d.date.split('-').map(Number);
  return {
    day: d.date === today ? 'Today' : DAY_NAMES[d.day] || d.day,
    num: String(dd),
    month: MONTHS[(m || 1) - 1],
  };
}

// The date sent to POST /bookings: that day at midnight in India.
export const pickupDateValue = (date: string) => `${date}T00:00:00.000+05:30`;

// The first date that can be booked, or null when none can.
export const firstOpenDate = (dates: PickupDate[]) => dates.find((d) => d.available)?.date ?? null;

// Keeps the shopper's choice if it is still open after a reload; otherwise nothing.
export function stillOpen(dates: PickupDate[], date: string | null, slot: string) {
  const d = dates.find((x) => x.date === date);
  if (!d?.available) return { date: firstOpenDate(dates), slot: '' };
  return { date: d.date, slot: d.slots.some((s) => s.label === slot && s.available) ? slot : '' };
}

export function toCalendar(raw: any): PickupCalendar {
  const data = raw?.data ?? raw;
  const dates: PickupDate[] = (Array.isArray(data?.dates) ? data.dates : [])
    .filter((d: any) => typeof d?.date === 'string')
    .map((d: any) => ({
      date: d.date.slice(0, 10),
      day: String(d.day || ''),
      available: !!d.available,
      label: d.available ? undefined : String(d.label || 'Full'),
      slots: (Array.isArray(d.slots) ? d.slots : []).map((s: any) => ({ id: String(s?.id ?? s?.label), label: String(s?.label || ''), available: !!s?.available })),
    }));
  return { from: data?.from || dates[0]?.date || '', to: data?.to || dates[dates.length - 1]?.date || '', nextFrom: data?.nextFrom ?? null, dates };
}

export const pickupSlotsService = {
  get: async (days = 30): Promise<PickupCalendar> => {
    const response = await api.get('/api/v1/bookings/slots', { params: { days } });
    return toCalendar(response.data);
  },
};


