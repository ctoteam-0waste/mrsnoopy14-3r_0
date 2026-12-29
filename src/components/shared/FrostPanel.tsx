import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Animated, Easing, StyleSheet, AccessibilityInfo, Platform, ViewStyle, StyleProp } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Polygon, Defs, LinearGradient as SvgGradient, Stop, G } from 'react-native-svg';

// Same "random" ice on every render, so it doesn't jump about.
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

// One frost feather: a stem with side needles that get shorter towards the tip, the
// way ice grows on a window.
function feather(x: number, y: number, angle: number, length: number, rand: () => number): string {
  const at = (px: number, py: number, a: number, d: number) => [px + Math.cos(a) * d, py + Math.sin(a) * d];
  const p = (n: number[]) => `${n[0].toFixed(1)} ${n[1].toFixed(1)}`;
  const tip = at(x, y, angle, length);
  let d = `M${x} ${y} L${p(tip)}`;
  const steps = Math.max(4, Math.round(length / 7));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const [bx, by] = at(x, y, angle, length * t);
    const needle = length * 0.36 * (1 - t * 0.8) * (0.75 + rand() * 0.5);
    for (const side of [-1, 1]) {
      const a = angle + side * 0.95;
      const end = at(bx, by, a, needle);
      d += ` M${bx.toFixed(1)} ${by.toFixed(1)} L${p(end)}`;
      if (needle > 9) {
        const mid = at(bx, by, a, needle * 0.55);
        d += ` M${p(mid)} L${p(at(mid[0], mid[1], a - side * 0.8, needle * 0.34))}`;
      }
    }
  }
  return d;
}

function buildIce(w: number, h: number) {
  const rand = seeded(29);
  const corner = (x: number, y: number, from: number, to: number, n: number, len: number) =>
    Array.from({ length: n }, (_, i) => feather(x, y, from + ((to - from) * i) / (n - 1), len * (0.65 + rand() * 0.5), rand)).join(' ');
  const reach = Math.min(h * 0.95, 88);
  const frost = [
    corner(0, 0, 0.12, 1.45, 4, reach),
    corner(w, h, Math.PI + 0.12, Math.PI + 1.45, 4, reach),
    corner(w, 0, Math.PI / 2 + 0.15, Math.PI - 0.1, 3, reach * 0.62),
    corner(0, h, -1.42, -0.12, 3, reach * 0.62),
  ].join(' ');

  // Small icicles along the top edge, in uneven groups.
  let icicles = '';
  for (let x = 16; x < w - 16;) {
    const wide = 6 + rand() * 8;
    const drop = 5 + rand() * rand() * 17;
    icicles += `M${x.toFixed(1)} 0 Q${(x + wide * 0.42).toFixed(1)} ${(drop * 0.45).toFixed(1)} ${(x + wide / 2).toFixed(1)} ${drop.toFixed(1)} Q${(x + wide * 0.58).toFixed(1)} ${(drop * 0.45).toFixed(1)} ${(x + wide).toFixed(1)} 0 Z `;
    x += wide + (rand() < 0.22 ? 14 + rand() * 34 : 0.5);
  }
  return { frost, icicles };
}

// A panel that looks like a slab of ice: pale blue, clear facets, frost growing in from
// the corners, icicles on the top edge, and a slow glint of light.
export function FrostPanel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { w, h } = size;
  const ice = useMemo(() => (w && h ? buildIce(w, h) : null), [w, h]);

  const glint = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (reduce || !alive) return;
      loop = Animated.loop(Animated.sequence([
        Animated.delay(2600),
        Animated.timing(glint, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(glint, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== 'web' }),
      ]));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [glint]);

  return (
    <View
      style={[s.panel, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((old) => (Math.abs(old.w - width) < 1 && Math.abs(old.h - height) < 1 ? old : { w: width, h: height }));
      }}
    >
      <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none', overflow: 'hidden' }]}>
        <LinearGradient colors={['#c9e5f0', '#dff0f6', '#b5d8e7']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        {ice && (
          <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgGradient id="kv-icicle" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0.95} />
                <Stop offset="1" stopColor="#9ccbe0" stopOpacity={0.9} />
              </SvgGradient>
            </Defs>
            <G>
              <Polygon points={`${w * 0.18},0 ${w * 0.44},0 ${w * 0.3},${h} ${w * 0.1},${h}`} fill="#ffffff" fillOpacity={0.34} />
              <Polygon points={`${w * 0.5},0 ${w * 0.57},0 ${w * 0.45},${h} ${w * 0.37},${h}`} fill="#ffffff" fillOpacity={0.22} />
              <Polygon points={`${w * 0.72},0 ${w},0 ${w},${h * 0.55} ${w * 0.62},${h}`} fill="#8fc0d6" fillOpacity={0.14} />
            </G>
            <Path d={ice.frost} stroke="#5d9ab6" strokeOpacity={0.38} strokeWidth={2.6} strokeLinecap="round" fill="none" />
            <Path d={ice.frost} stroke="#ffffff" strokeOpacity={1} strokeWidth={1.25} strokeLinecap="round" fill="none" />
            <Path d={ice.icicles} fill="url(#kv-icicle)" stroke="#6ba6c0" strokeOpacity={0.6} strokeWidth={0.8} />
          </Svg>
        )}
        {w > 0 && (
          <Animated.View style={[s.glint, { transform: [{ translateX: glint.interpolate({ inputRange: [0, 1], outputRange: [-160, w + 80] }) }, { rotate: '18deg' }] }]}>
            <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.6)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
          </Animated.View>
        )}
      </View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { overflow: 'hidden', borderWidth: 1.5, borderColor: '#ffffff', backgroundColor: '#d3e9f2', boxShadow: '0px 0px 14px rgba(140,200,228,0.55)' },
  glint: { position: 'absolute', top: -60, bottom: -60, width: 70 },
});
