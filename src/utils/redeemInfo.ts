import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { showAlert } from './alert';
import { remoteRedeemNotice, subscribeFestival, themeFileLoaded } from '../theme/festival';

// The app's own copy, used when the theme file has no notices.redeem text.
export const REDEEM_INFO_TITLE = 'Redemption opens 31 December 🎉';
export const REDEEM_INFO_MESSAGE =
  'From 31 December, cash out your KarmaCoins XP — 10 XP = ₹1. Keep earning till then!';

// Single switch that flips the Wallet screen's Redeem button from the countdown
// popup over to the real redeem flow — flip the date (or the flow) here only.
export const REDEEM_LAUNCH_DATE = new Date('2026-12-31T00:00:00');
export function isRedeemLive() {
  return true;
}

const REDEEM_POPUP_MESSAGE =
  'From 31 December, your KarmaCoins XP turn into real cash — 10 XP = ₹1.\n\nKeep earning with every sustainable action! ♻️';

// The note and popup can be hidden or reworded from the theme file (notices.redeem) with no
// app release. With nothing there, they show until the launch date.
export function redeemNotice() {
  const r = remoteRedeemNotice();
  return {
    show: r?.show ?? Date.now() < REDEEM_LAUNCH_DATE.getTime(),
    title: r?.title ?? REDEEM_INFO_TITLE,
    banner: r?.banner ?? REDEEM_INFO_MESSAGE,
    popup: r?.popup ?? REDEEM_POPUP_MESSAGE,
  };
}

export function useRedeemNotice() {
  const [notice, setNotice] = useState(redeemNotice);
  useEffect(() => subscribeFestival(() => setNotice(redeemNotice())), []);
  return notice;
}

// Shows the redeem-info popup once per flagKey, then never again. Returns whether it
// showed; `onClosed` runs after it is closed (web), for a popup that should follow it.
export async function showRedeemInfoOnce(flagKey: string, onClosed?: () => void): Promise<boolean> {
  await themeFileLoaded();
  const { show, title, popup } = redeemNotice();
  if (!show) return false;
  const alreadyShown = await AsyncStorage.getItem(flagKey);
  if (alreadyShown) return false;
  await AsyncStorage.setItem(flagKey, 'true');
  showAlert(title, popup, undefined, onClosed);
  return true;
}

// Manual trigger (e.g. Wallet screen's Redeem/Transfer/Donate buttons) — same dynamic
// flavor as the one-time popups, but can be shown repeatedly.
export function showRedeemInfoNow() {
  const { title, popup } = redeemNotice();
  showAlert(title, popup);
}
