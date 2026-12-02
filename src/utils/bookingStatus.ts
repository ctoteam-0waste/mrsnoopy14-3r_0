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
