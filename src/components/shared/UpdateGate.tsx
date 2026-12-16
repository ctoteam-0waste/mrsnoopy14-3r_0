import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Platform, Linking, AppState, Image } from 'react-native';
import Constants from 'expo-constants';
import api from '../../services/api';

const STORE_URL = Platform.OS === 'ios'
  ? 'https://apps.apple.com/app/id6823133168'
  : 'https://play.google.com/store/apps/details?id=com.karmacredits.app';

// Asks the backend whether this build is too old (GET /app/config, no login). The
// app is never held up: it opens straight away, and a failed check lets the user
// in. Only an explicit `updateRequired: true` shows the blocking update screen.
async function updateRequired(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const version = Constants.expoConfig?.version;
  if (!version) return false;
  try {
    const res = await api.get('/api/v1/app/config', { params: { platform: Platform.OS, version }, timeout: 8000 });
    return (res.data?.data ?? res.data)?.updateRequired === true;
  } catch {
    return false;
  }
}

export function UpdateGate({ children }: { children: React.ReactNode }) {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    const check = () => updateRequired().then((r) => { if (alive) setBlocked(r); });
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { alive = false; sub.remove(); };
  }, []);

  if (!blocked) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: '#052e16', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <Image source={require('../../../assets/icon.png')} style={{ width: 88, height: 88, borderRadius: 22, marginBottom: 24 }} />
      <Text style={{ color: 'white', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>Please update KarmaVerse</Text>
      <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14.5, fontWeight: '600', textAlign: 'center', lineHeight: 21, marginTop: 10, maxWidth: 340 }}>
        This version of the app is no longer supported. Update to the latest version to keep using your wallet and pickups.
      </Text>
      <TouchableOpacity
        onPress={() => Linking.openURL(STORE_URL).catch(() => {})}
        activeOpacity={0.85}
        style={{ marginTop: 28, backgroundColor: '#22c55e', paddingHorizontal: 32, paddingVertical: 14, borderRadius: 100 }}
      >
        <Text style={{ color: '#052e16', fontSize: 15, fontWeight: '900' }}>Update now</Text>
      </TouchableOpacity>
    </View>
  );
}
