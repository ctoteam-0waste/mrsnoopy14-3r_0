import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import type { EffectStrength, FestivalEffect } from '../../theme/festival';

const NATIVE = Platform.OS !== 'web';

const COUNTS: Record<'header' | 'screen', Record<EffectStrength, number>> = {
  header: { light: 8, normal: 12, heavy: 18 },
  screen: { light: 14, normal: 26, heavy: 40 },
};

const PALETTE: Record<FestivalEffect, string[]> = {
  snow: ['#ffffff'],
  coins: ['#f5c542', '#fbbf24', '#eab308'],
  confetti: ['#22c55e', '#38bdf8', '#f472b6', '#facc15', '#a78bfa', '#fb923c'],
  petals: ['#f97316', '#fb923c', '#fbbf24', '#f472b6'],
  lights: ['#facc15', '#f87171', '#4ade80', '#60a5fa', '#f472b6'],
  fireworks: ['#facc15', '#f472b6', '#38bdf8', '#4ade80', '#ffffff'],
};

// Same numbers on every render so particles don't jump when the parent re-renders.
function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function useReduceMotion() {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((r) => { if (alive) setReduce(!!r); });
    return () => { alive = false; };
  }, []);
  return reduce;
}

type Size = { w: number; h: number };

function Faller({ type, size, i, n, loop, color, accent }: { type: FestivalEffect; size: Size; i: number; n: number; loop: boolean; color: string; accent?: string }) {
  const r = useMemo(() => rng(i * 9301 + 49297), [i]);
  const p = useMemo(() => {
    const big = type === 'snow' ? 3 + r() * 4 : type === 'coins' ? 10 + r() * 6 : 6 + r() * 5;
    return {
      x: ((i + r() * 0.8) / n) * size.w,
      sway: 10 + r() * 24,
      spin: (r() > 0.5 ? 1 : -1) * (180 + r() * 360),
      dur: (type === 'snow' ? 6000 : 4200) + r() * 3500,
      delay: loop ? r() * 5000 : r() * 1800,
      size: big,
    };
  }, [i, n, r, size.w, type]);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const fall = Animated.timing(v, { toValue: 1, duration: p.dur, easing: Easing.linear, useNativeDriver: NATIVE });
    const anim = loop
      ? Animated.sequence([Animated.delay(p.delay), Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: NATIVE }), fall]))])
      : Animated.sequence([Animated.delay(p.delay), fall]);
    anim.start();
    return () => anim.stop();
  }, [v, p, loop]);

  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [-p.size * 2, size.h + p.size * 2] });
  const translateX = v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [p.x, p.x + p.sway, p.x, p.x - p.sway, p.x] });
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
  const scaleX = type === 'coins' ? v.interpolate({ inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1], outputRange: [1, 0.15, 1, 0.15, 1, 0.15, 1, 0.15, 1] }) : 1;

  let shape: object;
  if (type === 'snow') shape = { width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: color, opacity: 0.85 };
  else if (type === 'coins') shape = { width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: color, borderWidth: 1.5, borderColor: '#a16207' };
  else if (type === 'petals') shape = { width: p.size, height: p.size * 1.6, borderTopLeftRadius: p.size, borderBottomRightRadius: p.size, backgroundColor: color, opacity: 0.9 };
  else shape = { width: p.size * 0.6, height: p.size * 1.2, borderRadius: 1.5, backgroundColor: i % 5 === 0 && accent ? accent : color };

  return <Animated.View style={[styles.abs, shape, { transform: [{ translateX }, { translateY }, { rotate }, { scaleX }] as any }]} />;
}

function Bulb({ x, color, i }: { x: number; color: string; i: number }) {
  const v = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const d = 700 + (i % 4) * 220;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: d, useNativeDriver: NATIVE }),
      Animated.timing(v, { toValue: 0.35, duration: d, useNativeDriver: NATIVE }),
    ]));
    a.start();
    return () => a.stop();
  }, [v, i]);
  const y = 6 + Math.sin(i * 0.9) * 4 + 6;
  return (
    <Animated.View style={[styles.abs, { left: x - 4, top: y, width: 8, height: 11, borderRadius: 5, backgroundColor: color, opacity: v, shadowColor: color, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } }]} />
  );
}

function Lights({ size }: { size: Size }) {
  const n = Math.max(6, Math.floor(size.w / 30));
  const colors = PALETTE.lights;
  return (
    <>
      <View style={[styles.abs, { left: 0, right: 0, top: 8, height: 1, backgroundColor: 'rgba(255,255,255,0.25)' }]} />
      {Array.from({ length: n }).map((_, i) => <Bulb key={i} i={i} x={((i + 0.5) / n) * size.w} color={colors[i % colors.length]} />)}
    </>
  );
}

function Burst({ size, i, loop }: { size: Size; i: number; loop: boolean }) {
  const r = useMemo(() => rng(i * 7919 + 13), [i]);
  const p = useMemo(() => ({
    cx: size.w * (0.15 + r() * 0.7),
    cy: size.h * (0.15 + r() * 0.45),
    radius: 28 + r() * 30,
    delay: r() * 2500 + i * 500,
    color: PALETTE.fireworks[i % PALETTE.fireworks.length],
  }), [i, r, size.w, size.h]);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const pop = Animated.timing(v, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    const anim = loop
      ? Animated.sequence([Animated.delay(p.delay), Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: NATIVE }), pop, Animated.delay(1800 + (i % 3) * 700)]))])
      : Animated.sequence([Animated.delay(p.delay), pop]);
    anim.start();
    return () => anim.stop();
  }, [v, p, loop, i]);
  const opacity = v.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 0.8, 0] });
  return (
    <>
      {Array.from({ length: 10 }).map((_, k) => {
        const a = (k / 10) * Math.PI * 2;
        const tx = v.interpolate({ inputRange: [0, 1], outputRange: [p.cx, p.cx + Math.cos(a) * p.radius] });
        const ty = v.interpolate({ inputRange: [0, 1], outputRange: [p.cy, p.cy + Math.sin(a) * p.radius + 8] });
        return <Animated.View key={k} style={[styles.abs, { width: 4, height: 4, borderRadius: 2, backgroundColor: p.color, opacity, transform: [{ translateX: tx }, { translateY: ty }] }]} />;
      })}
    </>
  );
}

// Decorative effect behind or over content. It never takes taps. "header" loops quietly
// inside a header; "screen" plays once over the whole screen and then removes itself.
export function FestiveEffect({ type, strength = 'normal', mode = 'header', accent, onDone }: {
  type: FestivalEffect;
  strength?: EffectStrength;
  mode?: 'header' | 'screen';
  accent?: string;
  onDone?: () => void;
}) {
  const reduce = useReduceMotion();
  const [size, setSize] = useState<Size | null>(null);
  const loop = mode === 'header';

  useEffect(() => {
    if (loop || !onDone) return;
    const t = setTimeout(onDone, reduce ? 0 : 9500);
    return () => clearTimeout(t);
  }, [loop, onDone, reduce]);

  if (reduce !== false) return null;
  const n = COUNTS[mode][strength];
  const colors = PALETTE[type];
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      aria-hidden
    >
      {size && size.w > 0 && (
        type === 'lights' ? <Lights size={size} />
          : type === 'fireworks' ? Array.from({ length: Math.ceil(n / 6) }).map((_, i) => <Burst key={i} i={i} size={size} loop={loop} />)
            : Array.from({ length: n }).map((_, i) => (
              <Faller key={i} type={type} size={size} i={i} n={n} loop={loop} color={colors[i % colors.length]} accent={accent} />
            ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
});
