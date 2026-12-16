import React, { RefObject, useEffect, useRef, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, Animated, useWindowDimensions, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme, makeStyles } from '../../theme';

// A step points at a view (targetRef) or, for UI the screen doesn't own such as
// the tab bar, at a window rect computed on demand (getRect).
export type CoachMarkStep = {
  targetRef?: RefObject<View | null>;
  getRect?: (area: { width: number; height: number }) => Rect;
  title: string;
  body: string;
};

type Props = {
  visible: boolean;
  steps: CoachMarkStep[];
  // Called before a step is measured, e.g. to scroll its target into view.
  onBeforeStep?: (index: number) => Promise<void> | void;
  onFinish: (completed: boolean) => void;
};

export type Rect = { x: number; y: number; width: number; height: number };

const PAD = 8;
const RADIUS = 16;
const CARD_GAP = 14;
const CARD_MARGIN = 16;
const ARROW = 14;
const CARD_MAX_W = 440;

// Full-screen dim with a rounded-rect hole cut out around the target (even-odd fill).
function holePath(screenW: number, screenH: number, r: Rect) {
  const x = r.x - PAD;
  const y = r.y - PAD;
  const w = r.width + PAD * 2;
  const h = r.height + PAD * 2;
  const rad = Math.min(RADIUS, w / 2, h / 2);
  return (
    `M0 0H${screenW}V${screenH}H0Z ` +
    `M${x + rad} ${y}H${x + w - rad}A${rad} ${rad} 0 0 1 ${x + w} ${y + rad}` +
    `V${y + h - rad}A${rad} ${rad} 0 0 1 ${x + w - rad} ${y + h}` +
    `H${x + rad}A${rad} ${rad} 0 0 1 ${x} ${y + h - rad}` +
    `V${y + rad}A${rad} ${rad} 0 0 1 ${x + rad} ${y}Z`
  );
}

// Position from the top-left of the screen (pageX/pageY). The tour is a Modal, which on
// Android is a separate window; measureInWindow counts each window from a different top
// with edge-to-edge on, so the spotlight sat a status-bar height off its target.
function measureView(node: View | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    node.measure((_x, _y, width, height, pageX, pageY) => {
      resolve(width > 0 && height > 0 && Number.isFinite(pageX) && Number.isFinite(pageY) ? { x: pageX, y: pageY, width, height } : null);
    });
  });
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

// Where this overlay's own top-left sits, measured the same way (normally 0, 0).
// Subtracting it puts the spotlight exactly over the target.
async function overlayOrigin(root: RefObject<View | null>): Promise<{ x: number; y: number }> {
  for (let i = 0; i < 10; i++) {
    const r = await measureView(root.current);
    if (r) return { x: r.x, y: r.y };
    await nextFrame();
  }
  return { x: 0, y: 0 };
}

async function measure(step: CoachMarkStep, root: RefObject<View | null>, area: { width: number; height: number }): Promise<Rect | null> {
  if (step.getRect) return step.getRect(area);
  const [r, origin] = await Promise.all([measureView(step.targetRef?.current), overlayOrigin(root)]);
  return r ? { ...r, x: r.x - origin.x, y: r.y - origin.y } : null;
}

export function CoachMarkTour({ visible, steps, onBeforeStep, onFinish }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const win = useWindowDimensions();
  // The overlay's own size: with the status and navigation bars translucent it covers the
  // whole screen, which can be taller than the window size on Android.
  const [area, setArea] = useState({ width: 0, height: 0 });
  const screenW = area.width || win.width;
  const screenH = area.height || win.height;
  const areaRef = useRef({ width: 0, height: 0 });
  areaRef.current = { width: screenW, height: screenH };
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardH, setCardH] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const rootRef = useRef<View>(null);

  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    fade.setValue(0);
    setRect(null);
    (async () => {
      await onBeforeStep?.(index);
      const r = await measure(steps[index], rootRef, areaRef.current);
      if (!active) return;
      if (!r) {
        // Target isn't on screen (e.g. hidden for this user) — skip it.
        if (index < steps.length - 1) setIndex(index + 1);
        else onFinish(true);
        return;
      }
      setRect(r);
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start();
      // Right after login, Home is still loading (orders, banners, images) and the
      // scroll may still be settling, so the target moves after this first
      // measurement. Keep following it while the step is shown.
      while (active) {
        await new Promise((res) => setTimeout(res, 250));
        if (!active) return;
        const next = await measure(steps[index], rootRef, areaRef.current);
        if (!active || !next) continue;
        setRect((prev) => (prev
          && Math.abs(prev.x - next.x) < 1 && Math.abs(prev.y - next.y) < 1
          && Math.abs(prev.width - next.width) < 1 && Math.abs(prev.height - next.height) < 1
          ? prev : next));
      }
    })();
    return () => { active = false; };
  }, [visible, index]);

  if (!visible) return null;

  const step = steps[index];
  const isLast = index === steps.length - 1;
  const next = () => (isLast ? onFinish(true) : setIndex(index + 1));
  const back = () => index > 0 && setIndex(index - 1);
  const skip = () => onFinish(false);

  // Prefer placing the card below the spotlight; flip above when it wouldn't fit.
  let cardTop = 0;
  let cardBelow = true;
  if (rect) {
    const below = rect.y + rect.height + PAD + CARD_GAP;
    const above = rect.y - PAD - CARD_GAP - cardH;
    cardBelow = below + cardH <= screenH - CARD_MARGIN || above < CARD_MARGIN;
    cardTop = cardBelow ? below : above;
    cardTop = Math.min(Math.max(cardTop, CARD_MARGIN), screenH - cardH - CARD_MARGIN);
  }
  // Full width on phones; on wider screens the card keeps a readable width and sits
  // under (or over) the middle of the target. The arrow points at that middle, only
  // when the card actually sits next to it (not pushed over it by the clamp).
  const cardW = Math.min(screenW - CARD_MARGIN * 2, CARD_MAX_W);
  const targetMid = rect ? rect.x + rect.width / 2 : screenW / 2;
  const cardLeft = Math.min(Math.max(targetMid - cardW / 2, CARD_MARGIN), screenW - CARD_MARGIN - cardW);
  const arrowLeft = Math.min(Math.max(targetMid - cardLeft - ARROW / 2, RADIUS), cardW - RADIUS - ARROW);
  const showArrow = !!rect && !!cardH && (cardBelow
    ? cardTop >= rect.y + rect.height + PAD
    : cardTop + cardH <= rect.y - PAD);

  return (
    // Skip (or the Android back button) ends the tour for good, like finishing it.
    // The full-screen layer swallows taps, so nothing behind it can be pressed.
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={skip}>
      <View
        ref={rootRef}
        collapsable={false}
        style={styles.root}
        onStartShouldSetResponder={() => true}
        onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setArea((a) => (a.width === width && a.height === height ? a : { width, height })); }}
      >
        {rect ? (
          <Svg width={screenW} height={screenH} style={styles.fill} pointerEvents="none">
            <Path d={holePath(screenW, screenH, rect)} fill={colors.overlay} fillRule="evenodd" />
          </Svg>
        ) : (
          <View style={[styles.fill, { backgroundColor: colors.overlay }]} pointerEvents="none" />
        )}

        {rect && (
          <Animated.View
            style={[styles.card, { top: cardTop, left: cardLeft, width: cardW, opacity: fade }]}
            onLayout={(e) => setCardH(e.nativeEvent.layout.height)}
          >
            {showArrow && (
              <View pointerEvents="none" style={[styles.arrow, { left: arrowLeft }, cardBelow ? { top: -ARROW / 2 } : { bottom: -ARROW / 2 }]} />
            )}
            <View style={styles.titleRow}>
              <Text style={styles.title}>{step.title}</Text>
              {steps.length > 1 && (
                <TouchableOpacity onPress={skip} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel="Skip the tour">
                  <Text style={styles.skipText}>Skip</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text style={styles.body}>{step.body}</Text>
            <View style={styles.footer}>
              {steps.length > 1 && (
                <View accessible accessibilityLabel={`Step ${index + 1} of ${steps.length}`}>
                  <Text style={styles.progress}>{index + 1} of {steps.length}</Text>
                  <View style={styles.dots}>
                    {steps.map((_, i) => (
                      <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
                    ))}
                  </View>
                </View>
              )}
              <View style={{ flex: 1 }} />
              {index > 0 && (
                <TouchableOpacity style={styles.backBtn} onPress={back} activeOpacity={0.85}>
                  <Text style={styles.backText}>Back</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.nextBtn} onPress={next} activeOpacity={0.85}>
                <Text style={styles.nextText}>{isLast ? 'Got it' : 'Next'}</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1 },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  card: {
    position: 'absolute',
    backgroundColor: c.surface,
    borderRadius: 18,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  arrow: { position: 'absolute', width: ARROW, height: ARROW, backgroundColor: c.surface, transform: [{ rotate: '45deg' }] },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 6 },
  title: { flex: 1, fontSize: 17, fontWeight: '800', color: c.text },
  skipText: { fontSize: 14, fontWeight: '700', color: c.textMuted, paddingTop: 1 },
  body: { fontSize: 14, lineHeight: 20, color: c.textMuted },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 12 },
  progress: { fontSize: 13, fontWeight: '700', color: c.textMuted, marginBottom: 6 },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.border },
  dotActive: { width: 16, backgroundColor: c.primary },
  backBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: c.border },
  backText: { fontSize: 14, fontWeight: '700', color: c.text },
  nextBtn: { backgroundColor: c.primary, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999 },
  nextText: { fontSize: 14, fontWeight: '800', color: c.onPrimary },
}));
