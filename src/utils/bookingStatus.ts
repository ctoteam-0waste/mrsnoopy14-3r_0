// One label per booking status, shared by Orders, Home and live tracking so the
// same booking never shows "Scheduled" in one place and "In progress" in another.
export type BookingStatusLabel = 'Scheduled' | 'In progress' | 'Completed' | 'Cancelled';

const IN_PROGRESS = ['ACCEPTED', 'ASSIGNED', 'AGENT_ASSIGNED', 'IN_PROGRESS', 'IN_TRANSIT', 'ON_THE_WAY', 'EN_ROUTE',
  'REACHED', 'AGENT_REACHED', 'ARRIVED', 'AGENT_ARRIVED', 'PICKED_UP', 'VERIFICATION', 'VERIFIED'];

// Pass the booking too: once an agent is on it, it is in progress whatever the status
// field still says.
export function bookingStatusLabel(status?: string, booking?: any): BookingStatusLabel {
  const s = String(status || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'WAREHOUSE_REACHED') return 'Completed';
  if (s === 'CANCELLED') return 'Cancelled';
  if (IN_PROGRESS.includes(s)) return 'In progress';
  if (booking && (booking.agent || booking.agentId || booking.assignedAgent)) return 'In progress';
  return 'Scheduled';
}

// Pickups still scheduled when the user deactivates (or deletes) their account are
// cancelled by the backend. Today the reason is only the message on the booking's
// CANCELLED tracking entry ("Cancelled: account deactivated" / "Cancelled: account
// scheduled for deletion"); a cancelReason field is read too in case it is added.
const REASON_FIELDS = ['cancelReason', 'cancellationReason', 'cancelledBy', 'cancelSource'];

export function systemCancelNote(booking: any): string | null {
  if (String(booking?.status || '').toUpperCase() !== 'CANCELLED') return null;
  const tracking = Array.isArray(booking?.tracking) ? booking.tracking : [];
  const values = [
    ...REASON_FIELDS.map((k) => booking?.[k]),
    ...tracking
      .filter((t: any) => String(t?.status || '').toUpperCase() === 'CANCELLED')
      .map((t: any) => t?.message),
  ].filter((v) => typeof v === 'string').join(' ');
  if (/deactivat/i.test(values)) return 'Cancelled due to account deactivation.';
  if (/account[_\s-]*delet|deletion/i.test(values)) return 'Cancelled because the account was scheduled for deletion.';
  return null;
}
