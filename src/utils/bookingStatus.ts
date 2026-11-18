// One label per booking status, shared by Orders, Home and live tracking so the
// same booking never shows "Scheduled" in one place and "In progress" in another.
export type BookingStatusLabel = 'Scheduled' | 'In progress' | 'Completed' | 'Cancelled';

const IN_PROGRESS = ['ACCEPTED', 'ASSIGNED', 'IN_TRANSIT', 'REACHED', 'AGENT_REACHED', 'PICKED_UP', 'VERIFICATION', 'VERIFIED'];

export function bookingStatusLabel(status?: string): BookingStatusLabel {
  const s = String(status || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'WAREHOUSE_REACHED') return 'Completed';
  if (s === 'CANCELLED') return 'Cancelled';
  if (IN_PROGRESS.includes(s)) return 'In progress';
  return 'Scheduled';
}
