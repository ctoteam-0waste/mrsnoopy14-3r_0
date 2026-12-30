import { GestureResponderEvent, Platform, Share, ShareContent, ShareOptions, findNodeHandle } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// React Native's Share asks iOS for a popover, and newer iOS shows it cut off at the edge of an
// iPhone screen. On iOS the app's own ShareSheet module (modules/share-sheet) opens the sheet from
// the bottom instead. Android, web and builds without the module use React Native's Share.
const NativeShareSheet = Platform.OS === 'ios'
  ? requireOptionalNativeModule<{ share(message: string, subject: string | null): Promise<boolean>; copy?(text: string): Promise<void> }>('ShareSheet')
  : null;

// On iPhone the system share sheet can still open cut off on some iOS versions, so screens with
// their own share menu (Refer & earn) show that menu on iOS instead.
export const useOwnShareMenu = Platform.OS === 'ios';

// Copies text without opening any sheet: the browser clipboard on web, the app's own module on
// iOS. Returns false where neither is available (Android), so the caller can fall back.
export async function copyText(text: string): Promise<boolean> {
  const nav: any = typeof navigator !== 'undefined' ? navigator : null;
  if (nav?.clipboard?.writeText) {
    try { await nav.clipboard.writeText(text); return true; } catch { /* blocked: try the module */ }
  }
  if (NativeShareSheet?.copy) {
    try { await NativeShareSheet.copy(text); return true; } catch { return false; }
  }
  return false;
}

// The tapped button, for React Native's Share on iPad. Read it before any await: React clears
// currentTarget after the tap is handled.
export function anchorOf(e?: GestureResponderEvent | null): number | null {
  if (Platform.OS !== 'ios' || !e) return null;
  const target: any = e.currentTarget;
  if (typeof target === 'number') return target;
  try {
    const tag = target ? findNodeHandle(target) : null;
    return typeof tag === 'number' ? tag : null;
  } catch {
    return null;
  }
}

export async function shareSheet(content: ShareContent, options: ShareOptions = {}, anchor: number | null = null) {
  const message = 'message' in content && content.message ? content.message : 'url' in content ? content.url : '';
  if (NativeShareSheet && message) {
    const shared = await NativeShareSheet.share(message, options.subject ?? null);
    return { action: shared ? Share.sharedAction : Share.dismissedAction } as const;
  }
  return Share.share(content, anchor === null ? options : { ...options, anchor });
}
