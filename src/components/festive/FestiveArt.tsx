import React, { useMemo, useState } from 'react';
import { Animated, Image, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, LinearGradient as SvgGradient, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { rngSeq, useLoop, useReduceMotion } from './ChristmasNight';

// Building blocks of the festival frame that any theme can use from the theme file:
// page backdrops (fireworks, confetti, petals, gulal, coins), a glowing sign and a picture
// figure. Snow and the Christmas drawings live in ChristmasNight.tsx.

type Box = { w: number; h: number; floor?: number };

const FIREWORK_DARK = ['#fde047', '#f472b6', '#60a5fa', '#4ade80', '#c084fc', '#fb923c'];
const FIREWORK_LIGHT = ['#f59e0b', '#ec4899', '#3b82f6', '#10b981', '#8b5cf6', '#ef4444'];
const CONFETTI = ['#22c55e', '#38bdf8', '#f472b6', '#facc15', '#a78bfa', '#fb923c'];
const PETALS = ['#f97316', '#fb923c', '#fbbf24', '#f472b6', '#f43f5e'];
const GULAL = ['#ec4899', '#22c55e', '#facc15', '#3b82f6', '#a855f7', '#f97316'];
const COIN = ['#fbbf24'];

function Backdrop({ dark, children }: { dark: boolean; children: (box: Box, run: boolean) => React.ReactNode }) {
  const reduce = useReduceMotion();
  const [box, setBox] = useState<Box | null>(null);
  return (
    <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <LinearGradient style={StyleSheet.absoluteFill} locations={[0, 0.55, 1]}
        colors={dark ? ['#0b1022', '#0a130d', '#0d1020'] : ['#eef2ff', '#f8fafc', '#fdf8ec']} />
      {box && children(box, reduce === false)}
    </View>
  );
}

// ---------------------------------------------------------------------------------------
// Fireworks: a rocket climbs with a glowing trail, flashes, and opens into coloured sparks
// that streak out, droop under gravity and glitter as they fade. Three kinds take turns:
// peony (outer ring + inner ring in a second colour), rainbow (every spark a different
// colour) and willow (long gold sparks that drift down slowly).

type Kind = 'peony' | 'rainbow' | 'willow';
const KINDS: Kind[] = ['peony', 'rainbow', 'peony', 'willow'];
const WILLOW = '#fcd34d';
const HEAD = '#fffbeb';
const BOOM = 0.26;
const clear = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? `${c}00` : 'transparent');

function Spark({ v, x, y, angle, radius, color, len, fall, fade }: {
  v: Animated.Value; x: number; y: number; angle: number; radius: number; color: string; len: number; fall: number[]; fade: number;
}) {
  const spread = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.12, BOOM + 0.32, 1], outputRange: [0, 0, 0.78, 0.96, 1] });
  const tx = Animated.multiply(spread, Math.cos(angle) * radius);
  const ty = Animated.add(Animated.multiply(spread, Math.sin(angle) * radius),
    v.interpolate({ inputRange: [0, BOOM, BOOM + 0.25, 1], outputRange: [0, 0, fall[0], fall[1]] }));
  const opacity = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.02, fade, Math.min(1, fade + 0.2)], outputRange: [0, 0, 1, 0.85, 0], extrapolate: 'clamp' });
  const stretch = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.08, BOOM + 0.3, 1], outputRange: [0.2, 0.2, 1.2, 0.7, 0.35] });
  return (
    <Animated.View style={[st.abs, { left: x - len / 2, top: y - 1.5, width: len, height: 3, opacity,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${angle}rad` }, { scaleX: stretch }] }]}>
      <LinearGradient start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} locations={[0, 0.7, 1]}
        colors={[clear(color), color, HEAD]} style={{ flex: 1, borderRadius: 2 }} />
    </Animated.View>
  );
}

function Glitter({ v, x, y, angle, radius, color, fall }: { v: Animated.Value; x: number; y: number; angle: number; radius: number; color: string; fall: number }) {
  const spread = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.14, 1], outputRange: [0, 0, 0.85, 1] });
  const opacity = v.interpolate({
    inputRange: [0, BOOM + 0.02, BOOM + 0.05, 0.5, 0.56, 0.62, 0.68, 0.74, 0.8, 0.86, 0.92, 1],
    outputRange: [0, 0, 1, 1, 0.2, 1, 0.15, 0.9, 0.1, 0.7, 0.1, 0],
  });
  return (
    <Animated.View style={[st.abs, { left: x - 2, top: y - 2, width: 4, height: 4, borderRadius: 2, backgroundColor: color, opacity,
      transform: [
        { translateX: Animated.multiply(spread, Math.cos(angle) * radius) },
        { translateY: Animated.add(Animated.multiply(spread, Math.sin(angle) * radius), v.interpolate({ inputRange: [0, BOOM, 1], outputRange: [0, 0, fall] })) },
      ] }]} />
  );
}

function Burst({ k, box, colors, run }: { k: number; box: Box; colors: string[]; run: boolean }) {
  const p = useMemo(() => {
    const r = rngSeq(k * 4421 + 17);
    const kind = KINDS[k % KINDS.length];
    const y = box.h * (0.12 + r() * 0.55);
    const radius = Math.min(box.h * 0.42, (kind === 'willow' ? 46 : 38) + r() * 42);
    return {
      kind, x: box.w * (0.08 + r() * 0.84), y, radius,
      rise: Math.min((box.floor ?? box.h) - y, 260), drift: (r() - 0.5) * 30,
      dur: (kind === 'willow' ? 4200 : 3400) + r() * 1400, delay: r() * 3200,
      a: colors[k % colors.length], b: colors[(k + 2) % colors.length], turn: r() * Math.PI,
      sparks: kind === 'rainbow' ? 20 : kind === 'willow' ? 22 : 16,
    };
  }, [k, box.w, box.h, box.floor, colors]);
  const v = useLoop(p.dur, run, p.delay);
  const climb = v.interpolate({ inputRange: [0, BOOM, 1], outputRange: [p.rise, 0, 0] });
  const sway = v.interpolate({ inputRange: [0, BOOM * 0.5, BOOM, 1], outputRange: [p.drift, p.drift * 0.4, 0, 0] });
  const rocket = v.interpolate({ inputRange: [0, 0.02, BOOM - 0.02, BOOM, 1], outputRange: [0, 1, 1, 0, 0] });
  const flash = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.03, BOOM + 0.14, 1], outputRange: [0, 0, 0.95, 0, 0] });
  const flashScale = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.14, 1], outputRange: [0.2, 0.2, 1.6, 1.6] });
  const halo = v.interpolate({ inputRange: [0, BOOM, BOOM + 0.08, BOOM + 0.45, 1], outputRange: [0, 0, 0.5, 0, 0] });
  const willow = p.kind === 'willow';
  const len = willow ? 22 : 16;
  const fall = willow ? [14, 70] : [5, 26];
  const fade = willow ? 0.78 : 0.68;
  const trailColor = willow ? WILLOW : p.a;
  return (
    <>
      <Animated.View style={[st.abs, { left: p.x - 2, top: p.y - 2, width: 4, height: 34, opacity: rocket,
        transform: [{ translateX: sway }, { translateY: climb }] }]}>
        <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: HEAD }} />
        <LinearGradient colors={[trailColor, clear(trailColor)]} style={{ width: 2, height: 30, marginLeft: 1, borderRadius: 1 }} />
      </Animated.View>
      <Animated.View style={[st.abs, { left: p.x - p.radius * 1.2, top: p.y - p.radius * 1.2, opacity: halo }]}>
        <Svg width={p.radius * 2.4} height={p.radius * 2.4}>
          <Defs>
            <RadialGradient id={`fw${k}`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor={willow ? WILLOW : p.a} stopOpacity="0.7" />
              <Stop offset="1" stopColor={willow ? WILLOW : p.a} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx={p.radius * 1.2} cy={p.radius * 1.2} rx={p.radius * 1.2} ry={p.radius * 1.2} fill={`url(#fw${k})`} />
        </Svg>
      </Animated.View>
      <Animated.View style={[st.abs, { left: p.x - 9, top: p.y - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: HEAD,
        opacity: flash, transform: [{ scale: flashScale }] }]} />
      {Array.from({ length: p.sparks }).map((_, i) => {
        const angle = p.turn + (i / p.sparks) * Math.PI * 2;
        const color = willow ? WILLOW : p.kind === 'rainbow' ? colors[i % colors.length] : p.a;
        return <Spark key={i} v={v} x={p.x} y={p.y} angle={angle} radius={p.radius} color={color} len={len} fall={fall} fade={fade} />;
      })}
      {!willow && Array.from({ length: 10 }).map((_, i) => {
        const angle = p.turn + ((i + 0.5) / 10) * Math.PI * 2;
        return <Glitter key={`g${i}`} v={v} x={p.x} y={p.y} angle={angle} radius={p.radius * 0.5}
          color={p.kind === 'rainbow' ? HEAD : p.b} fall={18} />;
      })}
    </>
  );
}

export function FireworksBackdrop({ dark, colors }: { dark: boolean; colors?: string[] }) {
  const palette = colors?.length ? colors : dark ? FIREWORK_DARK : FIREWORK_LIGHT;
  return (
    <Backdrop dark={dark}>
      {(box, run) => Array.from({ length: Math.round(Math.min(7, Math.max(3, box.w / 160))) })
        .map((_, k) => <Burst key={k} k={k} box={box} colors={palette} run={run} />)}
    </Backdrop>
  );
}

// Fireworks with no background of their own, for a header. Rockets rise from the bottom
// and burst in the top part.
export function FireworksLayer({ colors, count }: { colors?: string[]; count?: number }) {
  const reduce = useReduceMotion();
  const [box, setBox] = useState<Box | null>(null);
  const palette = colors?.length ? colors : FIREWORK_DARK;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setBox({ w: width, h: height * 0.62, floor: height });
      }}>
      {box && Array.from({ length: count ?? Math.round(Math.min(5, Math.max(3, box.w / 240))) })
        .map((_, k) => <Burst key={k} k={k + 20} box={box} colors={palette} run={reduce === false} />)}
    </View>
  );
}

// ---------------------------------------------------------------------------------------
// Falling particles: confetti, petals, gulal (soft clouds of colour) or coins.

export type ParticleKind = 'confetti' | 'petals' | 'gulal' | 'coins';

function Particle({ kind, k, box, colors, dark, run }: { kind: ParticleKind; k: number; box: Box; colors: string[]; dark: boolean; run: boolean }) {
  const p = useMemo(() => {
    const r = rngSeq(k * 7919 + 233);
    const slow = kind === 'gulal';
    return {
      x: r() * box.w, phase: r(), dur: (slow ? 18000 : 10000) + r() * 9000, sway: (slow ? 30 : 14) + r() * 24,
      spin: (r() > 0.5 ? 1 : -1) * (kind === 'confetti' ? 360 + r() * 360 : 60 + r() * 140),
      size: kind === 'gulal' ? 16 + r() * 22 : kind === 'coins' ? 10 + r() * 6 : 7 + r() * 5,
      color: colors[k % colors.length], alpha: 0.55 + r() * 0.4,
    };
  }, [k, box.w, kind, colors]);
  const v = useLoop(p.dur, run);
  const t = Animated.modulo(Animated.add(v, p.phase), 1);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-40, box.h + 40] });
  const translateX = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [p.x, p.x + p.sway, p.x, p.x - p.sway, p.x] });
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
  let shape: object;
  if (kind === 'confetti') shape = { width: p.size * 0.7, height: p.size * 1.4, borderRadius: 1.5, backgroundColor: p.color };
  else if (kind === 'petals') shape = { width: p.size, height: p.size * 1.5, borderTopLeftRadius: p.size, borderBottomRightRadius: p.size, backgroundColor: p.color };
  else if (kind === 'coins') shape = { width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: p.color, borderWidth: 1.5, borderColor: '#b45309' };
  else shape = { width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: p.color };
  const opacity = kind === 'gulal' ? p.alpha * (dark ? 0.45 : 0.4) : p.alpha * (dark ? 0.9 : 1);
  return <Animated.View style={[st.abs, shape, { opacity, transform: [{ translateX }, { translateY }, { rotate }] }]} />;
}

export function ParticleBackdrop({ kind, dark, colors }: { kind: ParticleKind; dark: boolean; colors?: string[] }) {
  const palette = colors?.length ? colors
    : kind === 'confetti' ? CONFETTI : kind === 'petals' ? PETALS : kind === 'gulal' ? GULAL : COIN;
  return (
    <Backdrop dark={dark}>
      {(box, run) => Array.from({ length: Math.round(kind === 'gulal' ? Math.min(30, Math.max(12, box.w / 30)) : Math.min(60, Math.max(24, box.w / 14))) })
        .map((_, k) => <Particle key={k} kind={kind} k={k} box={box} colors={palette} dark={dark} run={run} />)}
    </Backdrop>
  );
}

// ---------------------------------------------------------------------------------------
// A glowing gold sign (e.g. "2027") for a figure slot, with twinkling sparkles. Drawn in a
// 200 × 110 box; the width is `size` × 1.5.

const SIGN_FONT = Platform.OS === 'web' ? '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' : undefined;

const SPARKLES: [number, number, number][] = [[16, 22, 7], [184, 18, 6], [30, 92, 5], [176, 90, 7], [100, 8, 5]];

export function GlowSign({ text, size }: { text: string; size: number }) {
  const reduce = useReduceMotion();
  const pulse = useLoop(2400, reduce === false);
  const twinkle = useLoop(1500, reduce === false, 400);
  const id = useMemo(() => Math.random().toString(36).slice(2, 8), []);
  const w = size * 1.5;
  const h = (w * 110) / 200;
  const fontSize = text.length <= 4 ? 64 : Math.max(26, 64 - (text.length - 4) * 7);
  return (
    <View style={{ width: w, height: h }}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.45, 0.9, 0.45] }) }]}>
        <Svg width={w} height={h} viewBox="0 0 200 110">
          <Defs>
            <RadialGradient id={`halo${id}`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor="#fde68a" stopOpacity="0.55" />
              <Stop offset="1" stopColor="#fde68a" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx={100} cy={58} rx={100} ry={46} fill={`url(#halo${id})`} />
        </Svg>
      </Animated.View>
      <Svg width={w} height={h} viewBox="0 0 200 110" style={StyleSheet.absoluteFill as any}>
        <Defs>
          <SvgGradient id={`gold${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fff7d6" />
            <Stop offset="0.45" stopColor="#fcd34d" />
            <Stop offset="1" stopColor="#d97706" />
          </SvgGradient>
        </Defs>
        <SvgText x={100} y={56 + fontSize * 0.35} fontSize={fontSize} fontWeight="900" fontFamily={SIGN_FONT} textAnchor="middle"
          fill={`url(#gold${id})`} stroke="#92400e" strokeWidth={1.6} letterSpacing={1}>{text}</SvgText>
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: twinkle.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 1, 0.25] }) }]}>
        <Svg width={w} height={h} viewBox="0 0 200 110">
          {SPARKLES.map(([x, y, r], i) => (
            <Path key={i} d={`M${x},${y - r} L${x + r * 0.28},${y - r * 0.28} L${x + r},${y} L${x + r * 0.28},${y + r * 0.28} L${x},${y + r} L${x - r * 0.28},${y + r * 0.28} L${x - r},${y} L${x - r * 0.28},${y - r * 0.28} Z`} fill="#fde047" />
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
}

// A cut-out picture from the theme folder in a figure slot; same box as the snowman.
export function PictureFigure({ uri, size }: { uri: string; size: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <Image source={{ uri }} resizeMode="contain" onError={() => setFailed(true)} accessibilityIgnoresInvertColors
    style={{ width: size, height: (size * 4) / 3 }} />;
}

const st = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
});
