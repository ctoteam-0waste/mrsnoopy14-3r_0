import { Keyboard, ScrollView } from 'react-native';
import type { RefObject } from 'react';

// Scrolls to the end once the keyboard is fully open, so a field near the bottom of
// the screen ends up above it. Scrolling straight away on focus ran before the screen
// had made room for the keyboard, and the field stayed covered (KAR-1056).
export function scrollToEndAfterKeyboard(ref: RefObject<ScrollView | null>) {
  const go = () => setTimeout(() => ref.current?.scrollToEnd({ animated: true }), 80);
  if (Keyboard.isVisible()) { go(); return; }
  const sub = Keyboard.addListener('keyboardDidShow', () => { sub.remove(); go(); });
  setTimeout(() => sub.remove(), 2000);
}
