import { Linking } from 'react-native';
import { showAlert } from './alert';
import { callPhone } from './phoneCall';

export const SUPPORT_EMAIL = 'info@0waste.co.in';
export const SUPPORT_PHONES = ['+91 70931 98828', '+91 99071 91928'];
const SUPPORT_ADDRESS = 'Plot 62, Sector 8, IMT Manesar, Gurugram, Haryana 122051';

export function emailSupport() {
  Linking.openURL(`mailto:${SUPPORT_EMAIL}`)
    .then((opened) => { if (opened === false) throw new Error('no mail app'); })
    .catch(() => showAlert('Could not open email', `Please write to ${SUPPORT_EMAIL}. Press and hold the address to copy it.`));
}

// Help & support pop-up, shared by Profile and the deactivate / delete flow. The
// message text is selectable, so a long press copies the email or a number.
export function showSupport() {
  showAlert(
    'Help & support',
    `Reach out to us anytime. Tap a button below, or press and hold these details to copy them.\n\nEmail: ${SUPPORT_EMAIL}\nPhone: ${SUPPORT_PHONES.join(' / ')}\nAddress: ${SUPPORT_ADDRESS}`,
    [
      { text: `Email ${SUPPORT_EMAIL}`, onPress: emailSupport },
      ...SUPPORT_PHONES.map((ph) => ({ text: `Call ${ph}`, onPress: () => { callPhone(ph, 'support'); } })),
      { text: 'Close', style: 'cancel' as const },
    ],
  );
}
