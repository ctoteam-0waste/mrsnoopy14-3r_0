import { GestureResponderEvent, Platform, Share, ShareContent, ShareOptions, findNodeHandle } from 'react-native';

// iOS 26+ shows the share sheet as a popover next to its anchor. Without one, React Native
// anchors it to the whole screen and the sheet ends up cut off at the edge, so tie it to the
// button that was tapped. Read the anchor before any await: React clears currentTarget after
// the tap is handled.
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

export function shareSheet(content: ShareContent, options: ShareOptions = {}, anchor: number | null = null) {
  return Share.share(content, anchor === null ? options : { ...options, anchor });
}
