import { Linking, Platform } from 'react-native';

// name@domain.tld: no spaces, no empty or doubled dots, and a letters-only ending of
// at least 2 characters, so "name@gmail.c" or "name@gmail..com" are rejected.
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i;

export const isValidEmail = (value: string) => {
  const v = value.trim();
  return v.length <= 254 && !v.includes('..') && EMAIL_RE.test(v);
};

type Email = { to?: string; subject?: string; body?: string };

// Phones open the mail app with a mailto: link. On the website a mailto: link opens an
// empty tab, and most people on a PC have no mail program set up, so the website opens
// Gmail's "New message" page instead, as the carbon share sheet does (KAR-782, KAR-1035).
export function openEmail({ to = '', subject = '', body = '' }: Email, onFail?: () => void) {
  const enc = encodeURIComponent;
  if (Platform.OS === 'web') {
    const params = [`to=${enc(to)}`, subject && `su=${enc(subject)}`, body && `body=${enc(body)}`].filter(Boolean).join('&');
    if (typeof window !== 'undefined') window.open(`https://mail.google.com/mail/?view=cm&fs=1&${params}`, '_blank', 'noopener');
    return;
  }
  const query = [subject && `subject=${enc(subject)}`, body && `body=${enc(body)}`].filter(Boolean).join('&');
  Linking.openURL(`mailto:${to}${query ? `?${query}` : ''}`)
    .then((opened) => { if (opened === false) throw new Error('no mail app'); })
    .catch(() => onFail?.());
}
