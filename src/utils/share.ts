import { GestureResponderEvent, Platform, Share, ShareContent, ShareOptions, findNodeHandle } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// React Native's Share asks iOS for a popover, and newer iOS shows it cut off at the edge of an
// iPhone screen. On iOS the app's own ShareSheet module (modules/share-sheet) opens the sheet from
// the bottom instead. Android, web and builds without the module use React Native's Share.
const NativeShareSheet = Platform.OS === 'ios'
  ? requireOptionalNativeModule<{ share(message: string, subject: string | null): Promise<boolean> }>('ShareSheet')
  : null;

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
