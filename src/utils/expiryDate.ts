// Coin expiry dates are IST calendar dates ("2027-06-08"), usable for the whole of
// that day in India. They are read as plain dates, never through new Date(), which
// would treat them as UTC midnight and show the day before west of UTC.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST_MS = 5.5 * 60 * 60 * 1000;

const parts = (date?: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date ?? ''));
  return m ? { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) } : null;
};

export const istToday = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10);

// "8 Jun 2027"
export function formatExpiryDate(date?: string | null): string {
  const p = parts(date);
  if (!p || p.mo < 1 || p.mo > 12) return '';
  return `${p.d} ${MONTHS[p.mo - 1]} ${p.y}`;
}

// Whole IST days from today to the date: 0 today, 1 tomorrow, negative once passed.
export function daysUntil(date?: string | null): number | null {
  const p = parts(date);
  const t = parts(istToday());
  if (!p || !t) return null;
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d) - Date.UTC(t.y, t.mo - 1, t.d)) / 86400000);
}

// "Valid till 8 Jun 2027", or "Expires today" on the day itself. Empty for no date.
export function validTillLabel(date?: string | null): string {
  if (!formatExpiryDate(date)) return '';
  if (daysUntil(date) === 0) return 'Expires today';
  return `Valid till ${formatExpiryDate(date)}`;
}

// For a group of coins (a transfer): "Earliest valid till 8 Jun 2027".
export function earliestValidLabel(date?: string | null): string {
  if (!formatExpiryDate(date)) return '';
  if (daysUntil(date) === 0) return 'Some of these coins expire today';
  return `Earliest valid till ${formatExpiryDate(date)}`;
}
