import { Linking } from 'react-native';
import { showAlert } from './alert';

// iOS refuses tel: links that contain spaces, dashes or brackets ("+91 98765 43210"),
// so every number is reduced to digits, with +91 added to a bare Indian mobile.
export function dialable(raw?: string | number | null): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const digits = text.replace(/\D/g, '');
  if (text.startsWith('+')) return digits.length >= 8 ? `+${digits}` : null;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  return digits.length >= 8 ? digits : null;
}

export const agentPhone = (agent: any): string | undefined =>
  agent?.phone || agent?.mobile || agent?.phoneNumber || agent?.mobileNumber || undefined;

// Opens the phone dialer. When there is no number, or the device can't make calls
// (iPad, simulator), the user gets a message instead of a button that does nothing.
export async function callPhone(raw: string | number | null | undefined, who: string): Promise<void> {
  const number = dialable(raw);
  if (!number) {
    showAlert('Number not available', `We don't have a phone number for ${who} right now. Please try again later.`);
    return;
  }
  // Show the number as it was given ("+91 70931 98828"), not the dialing form.
  const shown = String(raw).trim() || number;
  const cantCall = () =>
    showAlert('Could not start a call', `This device can't make phone calls. Please call ${shown} from your phone.`);
  try {
    // A device without a phone rejects; the iOS simulator resolves false instead.
    if ((await Linking.openURL(`tel:${number}`)) === false) cantCall();
  } catch {
    cantCall();
  }
}
