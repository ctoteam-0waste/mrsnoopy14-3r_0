import React from 'react';
import { View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// For screens whose coloured header scrolls away: paints the status-bar strip on
// top of the scroll content, so scrolled text never runs under the clock and icons.
// Render it after the ScrollView. Nothing on the web, where there is no status bar.
export function StatusBarCover({ color }: { color: string }) {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'web' || !insets.top) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: color }} />;
}
