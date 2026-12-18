import React from 'react';
import { View, Text, StyleProp, ViewStyle } from 'react-native';
import { Building2 } from 'lucide-react-native';

// Marks a booking made at a company office (B2B), so the user can tell it apart
// from their own pickups.
export function CompanyPickupTag({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: '#ede9fe', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }, style]}
      accessibilityLabel="Company pickup"
    >
      <Building2 size={11} color="#6d28d9" />
      <Text style={{ fontSize: 11, fontWeight: '800', color: '#6d28d9' }}>Company pickup</Text>
    </View>
  );
}
