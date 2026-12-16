import { AppStateStatus, Platform } from 'react-native';
import { isThemeFileLoaded, type Festival } from './festival';

type IconsModule = {
  supportsAlternateIcons: boolean;
  getAppIconName(): string | null;
  setAlternateAppIcon(name: string | null): Promise<string | null>;
};

// Not on web, and not in Expo Go (no native module there).
let Icons: IconsModule | null = null;
if (Platform.OS !== 'web') {
  try {
    Icons = require('expo-alternate-app-icons');
  } catch {
    Icons = null;
  }
}

// Home-screen icons built into this release (app.json, expo-alternate-app-icons).
// The theme file picks one with "appIcon"; a name not in this list keeps the default.
export const BUILT_IN_APP_ICONS = ['Christmas', 'NewYear', 'Holi'] as const;

export function appIconFor(f: Festival | null): string | null {
  const key = (f?.appIcon || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  return BUILT_IN_APP_ICONS.find((n) => n.toLowerCase() === key) ?? null;
}

let busy = false;

// iOS only changes the icon while the app is open, and shows a system notice when it
// does. Android changes it when the user leaves the app, because some launchers reload
// or move the home-screen shortcut.
export async function syncAppIcon(f: Festival | null, state: AppStateStatus): Promise<void> {
  // Until the theme file is read there is no festival yet; changing the icon then would put
  // the normal one back, with a system notice, every time the app opens.
  if (!Icons?.supportsAlternateIcons || busy || !isThemeFileLoaded()) return;
  if (Platform.OS === 'ios' ? state !== 'active' : state !== 'background') return;
  const want = appIconFor(f);
  let current: string | null = null;
  try {
    current = Icons.getAppIconName() || null;
  } catch {
    return;
  }
  if (current === want) return;
  busy = true;
  try {
    await Icons.setAlternateAppIcon(want);
  } catch {
    // Icon change is best-effort; the app works the same with the default icon.
  } finally {
    busy = false;
  }
}
