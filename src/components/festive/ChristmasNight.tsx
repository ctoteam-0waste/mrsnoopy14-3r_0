import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle, ClipPath, Defs, Ellipse, G, LinearGradient as SvgGradient, Path, RadialGradient, Rect, Stop,
} from 'react-native-svg';

const NATIVE = Platform.OS !== 'web';
const SW = 1280;
const SH = 420;

function useReduceMotion() {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((r) => { if (alive) setReduce(!!r); });
    return () => { alive = false; };
  }, []);
  return reduce;
}

// 0 → 1 forever. Nothing moves while reduce motion is on (or not known yet).
function useLoop(duration: number, run: boolean, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!run) return;
    v.setValue(0);
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: NATIVE }));
    const t = setTimeout(() => loop.start(), delay);
    return () => { clearTimeout(t); loop.stop(); };
  }, [v, duration, run, delay]);
  return v;
}

const uid = () => Math.random().toString(36).slice(2, 8);

// ---------------------------------------------------------------------------------------
// Night scene: sky, moon, snowy village, fairy lights. Fills its parent (a header) and keeps
// the moon and the village in view: narrow headers crop the sides, wide ones show it whole.

const TREES: [number, number, number][] = [[380, 292, 0.95], [580, 288, 1], [700, 304, 1], [940, 290, 1], [1024, 282, 0.95], [204, 304, 0.95]];
const HOUSES: [number, number, string][] = [[450, 288, '#7f1d1d'], [520, 284, '#166534'], [790, 292, '#1e3a8a'], [862, 286, '#7f1d1d']];
const STARS: [number, number, number][] = [[70, 70, 0], [300, 60, 1], [470, 90, 2], [640, 70, 0], [900, 150, 1], [1000, 80, 2], [1120, 130, 0], [560, 150, 1], [700, 180, 2], [980, 40, 0], [520, 40, 1], [190, 120, 2], [1220, 70, 1]];
const BULBS = ['#facc15', '#f87171', '#4ade80', '#60a5fa'];

function Tree({ x, y, o }: { x: number; y: number; o: number }) {
  return (
    <G transform={`translate(${x} ${y})`} opacity={o}>
      <Path d="M0,-58 L16,-34 L-16,-34 Z M0,-44 L20,-14 L-20,-14 Z M0,-30 L24,2 L-24,2 Z" fill="#0f3d24" />
      <Path d="M0,-58 L6,-49 L-6,-49 Z M-12,-22 L-4,-26 L-16,-17 Z M12,-22 L4,-26 L16,-17 Z" fill="#dbe4ee" opacity={0.7} />
    </G>
  );
}

function House({ x, y, c }: { x: number; y: number; c: string }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Rect x={-20} y={-6} width={40} height={22} fill={c} opacity={0.85} />
      <Rect x={8} y={-28} width={7} height={14} fill={c} opacity={0.85} />
      <Path d="M-26,-4 L0,-26 L26,-4 Z" fill="#dbe4ee" opacity={0.75} />
      <Rect x={-6} y={0} width={11} height={10} fill="#fde68a" />
    </G>
  );
}

function FairyLights({ width, run }: { width: number; run: boolean }) {
  const blink = useLoop(1400, run);
  const a = blink.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.4, 1] });
  const b = blink.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 1, 0.4] });
  const seg = width < 600 ? 200 : 320;
  const n = Math.ceil(width / seg);
  let d = 'M0,8';
  for (let i = 0; i < n; i++) d += ` Q${i * seg + seg / 2},38 ${(i + 1) * seg},8`;
  const bulbs: { x: number; y: number; c: string; even: boolean }[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    for (const t of [0.25, 0.5, 0.75]) {
      const x = i * seg + t * seg;
      if (x > width) continue;
      bulbs.push({ x, y: 8 + 60 * t * (1 - t), c: BULBS[k % BULBS.length], even: k % 2 === 0 });
      k++;
    }
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height: 48 }]}>
      <Svg width={width} height={40} style={StyleSheet.absoluteFill as any}>
        <Path d={d} stroke="#475569" strokeWidth={2} fill="none" />
      </Svg>
      {bulbs.map((p, i) => (
        <Animated.View key={i} style={[s.bulbWrap, { left: p.x - 9, top: p.y - 2, opacity: p.even ? a : b }]}>
          <View style={[s.bulbGlow, { backgroundColor: p.c }]} />
          <View style={s.bulbCap} />
          <View style={[s.bulb, { backgroundColor: p.c }]} />
        </Animated.View>
      ))}
    </View>
  );
}

// moon: only on Home, where it has a free corner; other headers keep their top-right buttons
// clear. moonRight: distance from the right edge to the moon's centre (the app's bell).
// Short headers (a title bar) get just the sky and stars: no village over the title.
export function NightScene({ moon = true, moonRight }: { moon?: boolean; moonRight?: number } = {}) {
  const reduce = useReduceMotion();
  const run = reduce === false;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const id = useMemo(uid, []);
  const halo = useLoop(6000, run);
  const cloud = useLoop(28000, run);
  const cloud2 = useLoop(36000, run, 4000);
  const tw = [useLoop(2400, run), useLoop(3100, run, 500), useLoop(2700, run, 900)];

  const w = box?.w ?? 0;
  const h = box?.h ?? 0;
  const narrow = w < 700;
  const compact = h > 0 && h < 200;
  const showMoon = moon && !compact;
  // Moon in the top-right; the village is a low strip along the bottom so text stays readable.
  const R = narrow ? 30 : 32;
  const mx = moonRight != null ? w - moonRight : narrow ? w - 58 : w - 130;
  const my = narrow ? 70 : 58;
  const sv = narrow ? Math.max(w / SW, 0.42) : (w / SW) * 0.75;
  const vw = SW * sv;
  const vh = 200 * sv;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: '#0b1a3a' }]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box && (
        <>
          <Svg width={w} height={h} style={StyleSheet.absoluteFill as any}>
            <Defs>
              <SvgGradient id={`sky${id}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#0b1a3a" />
                <Stop offset="0.65" stopColor="#14304a" />
                <Stop offset="1" stopColor="#173b44" />
              </SvgGradient>
            </Defs>
            <Rect x={0} y={0} width={w} height={h} fill={`url(#sky${id})`} />
          </Svg>

          {showMoon && <Animated.View style={[s.abs, { left: mx - R * 3.6, top: my - R * 3.6, width: R * 7.2, height: R * 7.2,
            transform: [{ scale: halo.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.94, 1.06, 0.94] }) }] }]}>
            <Svg width="100%" height="100%" viewBox="0 0 300 300">
              <Defs>
                <RadialGradient id={`halo${id}`} cx="0.5" cy="0.5" r="0.5">
                  <Stop offset="0" stopColor="#fef9c3" stopOpacity="0.5" />
                  <Stop offset="0.35" stopColor="#fef9c3" stopOpacity="0.15" />
                  <Stop offset="1" stopColor="#fef9c3" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx={150} cy={150} r={150} fill={`url(#halo${id})`} />
            </Svg>
          </Animated.View>}
          {showMoon && <Svg width={R * 2.8} height={R * 2.8} viewBox="742 34 116 116" style={{ position: 'absolute', left: mx - R * 1.4, top: my - R * 1.4 }}>
            <Defs>
              <RadialGradient id={`moon${id}`} cx="0.36" cy="0.34" r="0.78">
                <Stop offset="0" stopColor="#fffdf2" />
                <Stop offset="0.55" stopColor="#fef3c7" />
                <Stop offset="1" stopColor="#f6cf5f" />
              </RadialGradient>
              <RadialGradient id={`crater${id}`} cx="0.4" cy="0.35" r="0.7">
                <Stop offset="0" stopColor="#e9c46a" stopOpacity="0.25" />
                <Stop offset="1" stopColor="#c9a227" stopOpacity="0.55" />
              </RadialGradient>
              <ClipPath id={`moonclip${id}`}><Circle cx={800} cy={92} r={42} /></ClipPath>
            </Defs>
            <Circle cx={800} cy={92} r={58} fill="#fef9c3" opacity={0.12} />
            <Circle cx={800} cy={92} r={42} fill={`url(#moon${id})`} />
            <G clipPath={`url(#moonclip${id})`}>
              <Circle cx={826} cy={106} r={46} fill="#c9a227" opacity={0.16} />
              <Circle cx={784} cy={80} r={9} fill={`url(#crater${id})`} />
              <Circle cx={785} cy={79} r={6} fill="#fff7d6" opacity={0.35} />
              <Circle cx={812} cy={102} r={7} fill={`url(#crater${id})`} />
              <Circle cx={804} cy={70} r={4} fill={`url(#crater${id})`} />
              <Circle cx={780} cy={104} r={5} fill={`url(#crater${id})`} />
              <Circle cx={820} cy={80} r={3.5} fill={`url(#crater${id})`} />
              <Circle cx={796} cy={96} r={2.5} fill={`url(#crater${id})`} />
            </G>
            <Circle cx={800} cy={92} r={42} fill="none" stroke="#fffbeb" strokeWidth={1.5} opacity={0.85} />
          </Svg>}

          {STARS.map(([x, y, g], i) => (
            <Animated.View key={`s${i}`} style={[s.star, { left: (x / SW) * w, top: 34 + (y / 200) * Math.max(60, h * 0.45),
              opacity: tw[g].interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.3, 1, 0.3] }) }]} />
          ))}

          {showMoon && <Animated.View style={[s.abs, { top: my + R * 0.35, width: R * 2.6, height: R * 0.95, opacity: 0.8,
            transform: [{ translateX: cloud.interpolate({ inputRange: [0, 1], outputRange: [mx - R * 4, mx + R * 1.6] }) }] }]}>
            <Svg width="100%" height="100%" viewBox="-20 -20 130 40">
              <Path d="M0,0 C10,-14 34,-16 44,-6 C54,-18 82,-14 86,2 C100,0 108,12 98,18 L-6,18 C-18,16 -16,2 0,0 Z" fill="#dbe3ee" />
            </Svg>
          </Animated.View>}
          {showMoon && <Animated.View style={[s.abs, { top: my - R * 1.2, width: R * 2, height: R * 0.62, opacity: 0.45,
            transform: [{ translateX: cloud2.interpolate({ inputRange: [0, 1], outputRange: [mx + R * 2, mx - R * 4] }) }] }]}>
            <Svg width="100%" height="100%" viewBox="-14 -14 84 26">
              <Path d="M0,0 C8,-10 26,-12 34,-4 C42,-12 62,-10 66,2 L-4,8 C-14,6 -10,0 0,0 Z" fill="#cbd5e1" />
            </Svg>
          </Animated.View>}

          {!compact && <Svg width={vw} height={vh} viewBox={`0 220 ${SW} 200`} style={{ position: 'absolute', left: (w - vw) / 2, bottom: 0 }}>
            <Path d="M0,318 C140,286 300,300 430,292 C560,284 680,310 820,300 C960,290 1110,270 1280,296 L1280,420 L0,420 Z" fill="#9fb3c8" opacity={0.2} />
            {TREES.map(([x, y], i) => <Tree key={`t${i}`} x={x} y={y} o={0.85} />)}
            {HOUSES.map(([x, y, c], i) => <House key={`h${i}`} x={x} y={y} c={c} />)}
            <Path d="M0,350 C180,320 360,346 540,334 C720,322 880,354 1040,340 C1150,330 1220,334 1280,330 L1280,420 L0,420 Z" fill="#dbe4ee" opacity={0.28} />
          </Svg>}

          {h >= 160 && <FairyLights width={w} run={run} />}
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------------------
// Santa's sleigh: a green KarmaVerse sleigh full of gifts, pulled by two reindeer (Rudolph
// in front). Drawn in a 700 × 260 box.

function SleighArt({ width }: { width: number }) {
  return (
    <Svg width={width} height={(width * 260) / 700} viewBox="0 0 700 260">
      <Path d="M262,132 C250,104 266,80 290,80 C316,80 330,104 322,132 Z" fill="#b45309" />
      <Rect x={272} y={58} width={30} height={28} rx={3} fill="#dc2626" />
      <Rect x={285} y={58} width={5} height={28} fill="#facc15" />
      <Rect x={272} y={69} width={30} height={5} fill="#facc15" />
      <Rect x={298} y={68} width={26} height={22} rx={3} fill="#2563eb" />
      <Rect x={309} y={68} width={4} height={22} fill="#ffffff" />
      <Circle cx={283} cy={56} r={5} fill="none" stroke="#facc15" strokeWidth={3} />
      <Circle cx={293} cy={56} r={5} fill="none" stroke="#facc15" strokeWidth={3} />
      <Path d="M280,86 L304,86" stroke="#78350f" strokeWidth={5} strokeLinecap="round" />
      <Path d="M372,132 C366,98 386,76 412,76 C440,76 456,98 452,132 Z" fill="#dc2626" />
      <Path d="M412,80 L412,132" stroke="#ffffff" strokeWidth={7} opacity={0.9} />
      <Rect x={376} y={112} width={72} height={10} fill="#111827" />
      <Rect x={405} y={110} width={14} height={14} fill="none" stroke="#facc15" strokeWidth={3} />
      <Path d="M440,92 C455,96 466,102 474,104" fill="none" stroke="#dc2626" strokeWidth={13} strokeLinecap="round" />
      <Circle cx={478} cy={104} r={7.5} fill="#166534" />
      <Circle cx={412} cy={62} r={17} fill="#fcd9b6" />
      <Circle cx={421} cy={66} r={4} fill="#fda4af" />
      <Circle cx={418} cy={58} r={2.3} fill="#111827" />
      <Path d="M394,62 C392,92 432,96 432,64 C424,74 404,74 394,62 Z" fill="#ffffff" />
      <Path d="M405,69 C411,65 417,65 423,69" fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" />
      <Circle cx={425} cy={64} r={3.5} fill="#f9a8a8" />
      <Path d="M396,52 C392,34 404,22 420,24 C432,26 436,38 432,50 Z" fill="#dc2626" />
      <Path d="M400,40 C388,30 372,34 366,44" fill="none" stroke="#dc2626" strokeWidth={12} strokeLinecap="round" />
      <Circle cx={364} cy={46} r={7.5} fill="#ffffff" />
      <Rect x={392} y={46} width={44} height={10} rx={5} fill="#ffffff" />
      <Path d="M255,196 L455,196 C478,196 492,176 488,146 L476,128 L300,128 C276,128 258,150 255,196 Z" fill="#15803d" />
      <Path d="M255,196 L455,196 C478,196 492,176 488,146 L476,128 L300,128 C276,128 258,150 255,196 Z" fill="none" stroke="#facc15" strokeWidth={5} strokeLinejoin="round" />
      <Path d="M302,138 L468,138" stroke="#4ade80" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <Path d="M350,182 C350,158 374,152 388,152 C388,172 374,184 350,182 Z" fill="#ffffff" />
      <Path d="M353,180 L379,160" stroke="#15803d" strokeWidth={3} strokeLinecap="round" />
      <Path d="M290,196 L290,212 M440,196 L440,212" stroke="#facc15" strokeWidth={6} strokeLinecap="round" />
      <Path d="M245,212 L470,212 C500,212 512,196 504,180 C498,170 486,172 486,182" fill="none" stroke="#facc15" strokeWidth={8} strokeLinecap="round" />
      <Path d="M478,104 C520,104 560,112 588,124" fill="none" stroke="#78350f" strokeWidth={3} />
      <Path d="M478,104 C540,92 620,86 668,96" fill="none" stroke="#78350f" strokeWidth={3} />
      {[{ dx: -20, dy: 0, body: '#92400e', belly: '#c2853f', snout: '#a16207', red: false }, { dx: 60, dy: -28, body: '#a16207', belly: '#d6a15c', snout: '#ca8a04', red: true }].map((r, i) => (
        <G key={i} transform={`translate(${r.dx} ${r.dy})`}>
          <Path d={i ? 'M584,160 L596,184 M578,162 L602,176 M546,160 L532,184 M552,162 L526,174' : 'M584,160 L604,178 M578,162 L594,184 M546,160 L524,176 M552,162 L536,184'} stroke="#7c2d12" strokeWidth={6} strokeLinecap="round" />
          <Ellipse cx={565} cy={150} rx={36} ry={17} fill={r.body} />
          <Ellipse cx={565} cy={156} rx={26} ry={9} fill={r.belly} />
          <Circle cx={530} cy={146} r={5} fill="#f8fafc" />
          <Path d="M560,134 L560,166" stroke="#dc2626" strokeWidth={4} />
          <Circle cx={560} cy={168} r={4.5} fill="#facc15" />
          <Path d="M590,142 L606,124" stroke={r.body} strokeWidth={12} strokeLinecap="round" />
          <Path d="M606,110 L598,92 M601,100 L592,96 M612,108 L616,88 M614,98 L623,93" stroke="#e7c48d" strokeWidth={4} strokeLinecap="round" />
          <Ellipse cx={612} cy={118} rx={13} ry={10} fill={r.body} />
          <Ellipse cx={624} cy={121} rx={7} ry={6} fill={r.snout} />
          <Circle cx={r.red ? 631 : 630} cy={120} r={r.red ? 5 : 3.5} fill={r.red ? '#ef4444' : '#1f2937'} />
          <Circle cx={612} cy={114} r={2} fill="#111827" />
        </G>
      ))}
    </Svg>
  );
}

const SPARKS = ['#fde047', '#ffffff', '#fb923c', '#facc15'];

function Spark({ k, i, run }: { k: number; i: number; run: boolean }) {
  const v = useLoop(1200, run, i * 100);
  const size = (i % 3 === 0 ? 12 : i % 3 === 1 ? 10 : 8) * k * 1.4;
  const dx = (190 + (i % 4) * 14) * k;
  const dy = (((i * 37) % 40) - 14) * k;
  const star = i % 4 === 1;
  return (
    <Animated.View style={[s.abs, {
      left: 246 * k - size / 2, top: 190 * k - size / 2, width: size, height: size,
      opacity: v.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0] }),
      transform: [
        { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, -dx] }) },
        { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
        { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.15] }) },
      ],
    }]}>
      {star ? (
        <Svg width="100%" height="100%" viewBox="-10 -10 20 20">
          <Path d="M0,-10 C1,-2 2,-1 10,0 C2,1 1,2 0,10 C-1,2 -2,1 -10,0 C-2,-1 -1,-2 0,-10 Z" fill="#ffffff" />
        </Svg>
      ) : (
        <View style={{ flex: 1, borderRadius: size, backgroundColor: SPARKS[i % SPARKS.length] }} />
      )}
    </Animated.View>
  );
}

function SleighWithTrail({ width, run }: { width: number; run: boolean }) {
  const k = width / 700;
  const id = useMemo(uid, []);
  const bob = useLoop(1600, run);
  const flame = useLoop(450, run);
  const nose = useLoop(1200, run);
  return (
    <View style={{ width, height: 260 * k }}>
      <Animated.View style={[s.abs, { left: 170 * k, top: 177 * k, width: 88 * k, height: 26 * k,
        transform: [{ scaleX: flame.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 1.25, 0.85, 1.15, 1] }) }] }]}>
        <Svg width="100%" height="100%" viewBox="0 0 88 26">
          <Defs>
            <RadialGradient id={`flame${id}`} cx="0.75" cy="0.5" r="0.75">
              <Stop offset="0" stopColor="#ffffff" stopOpacity="1" />
              <Stop offset="0.25" stopColor="#fef08a" stopOpacity="0.95" />
              <Stop offset="0.6" stopColor="#fb923c" stopOpacity="0.55" />
              <Stop offset="1" stopColor="#f97316" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx={44} cy={13} rx={44} ry={13} fill={`url(#flame${id})`} />
        </Svg>
      </Animated.View>
      {Array.from({ length: 14 }).map((_, i) => <Spark key={i} k={k} i={i} run={run} />)}
      <Animated.View style={{ transform: [{ translateY: bob.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -7 * k, 0] }) }] }}>
        <SleighArt width={width} />
        <Animated.View style={[s.abs, { left: 677 * k, top: 78 * k, width: 28 * k, height: 28 * k, borderRadius: 14 * k, backgroundColor: '#f87171',
          opacity: nose.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.15, 0.55, 0.15] }),
          transform: [{ scale: nose.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.8, 1.35, 0.8] }) }] }]} />
      </Animated.View>
    </View>
  );
}

const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const flownThisSession = new Set<string>();

// Santa crosses the header once a day (every time while previewing a theme), climbing past
// the moon with sparks streaming behind. Never shown with reduce motion on.
export function SleighFlyby({ themeId, loop }: { themeId: string; loop: boolean }) {
  const reduce = useReduceMotion();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [show, setShow] = useState<boolean | null>(loop ? true : null);
  const p = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (loop) return;
    const key = `kvFlyby_${themeId}`;
    if (flownThisSession.has(themeId)) { setShow(false); return; }
    AsyncStorage.getItem(key).then((d) => {
      const today = todayIST();
      if (d === today) { setShow(false); return; }
      flownThisSession.add(themeId);
      AsyncStorage.setItem(key, today).catch(() => {});
      setShow(true);
    }).catch(() => setShow(false));
  }, [themeId, loop]);

  const wide = (box?.w ?? 0) >= 900;
  useEffect(() => {
    if (!box || !show || reduce !== false) return;
    p.setValue(0);
    const fly = Animated.timing(p, { toValue: 1, duration: wide ? 9000 : 7000, easing: Easing.linear, useNativeDriver: NATIVE });
    const anim = loop
      ? Animated.loop(Animated.sequence([Animated.timing(p, { toValue: 0, duration: 0, useNativeDriver: NATIVE }), fly, Animated.delay(2500)]))
      : Animated.sequence([Animated.delay(900), fly]);
    anim.start(({ finished }) => { if (finished && !loop) setShow(false); });
    return () => anim.stop();
  }, [box, show, reduce, loop, wide, p]);

  const width = box ? (wide ? 340 : Math.min(240, box.w * 0.62)) : 0;
  const height = (width * 260) / 700;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box && show && reduce === false && (
        <Animated.View style={[s.abs, {
          transform: [
            { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-width - 30, box.w + 30] }) },
            { translateY: p.interpolate({ inputRange: [0, 1], outputRange: wide
              ? [Math.min(box.h * 0.3, 240) - height / 2, 30 - height / 2]
              : [box.h * 0.42 - height / 2, Math.max(4, box.h * 0.12 - height / 4)] }) },
            { rotate: '-4deg' },
          ],
        }]}>
          <SleighWithTrail width={width} run />
        </Animated.View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------------------
// Snow resting on the top edge of a card.
export function SnowCap({ height = 14 }: { height?: number }) {
  return (
    <View pointerEvents="none" style={[s.abs, { left: 0, right: 0, top: 0, height }]}>
      <Svg width="100%" height={height} viewBox="0 0 358 24" preserveAspectRatio="none">
        <Path d="M0,0 L358,0 L358,8 C340,14 330,10 322,16 C314,22 304,14 296,10 C280,4 268,14 252,12 C236,10 226,18 214,20 C202,22 196,10 182,10 C166,10 160,18 146,16 C130,14 124,6 108,8 C92,10 88,20 72,20 C58,20 52,10 38,10 C22,10 14,16 0,12 Z" fill="#f8fafc" />
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------------------------------
// Snowman in a green scarf and beanie, holding a recycling bin. Drawn in a 120 × 160 box.
// pose 'wave': waves now and then (Home header, landing page); 'thumbs': thumbs up and a
// small hop (pickup booked). mound: stands on a little heap of snow.

type SnowmanPose = 'wave' | 'thumbs';

export function Snowman({ size, pose = 'wave', mound = false }: { size: number; pose?: SnowmanPose; mound?: boolean }) {
  const reduce = useReduceMotion();
  const run = reduce === false;
  const id = useMemo(uid, []);
  const wave = useLoop(3600, run && pose === 'wave');
  const hop = useLoop(1800, run && pose === 'thumbs');
  const h = (size * 160) / 120;
  const snow = `url(#snow${id})`;
  return (
    <Animated.View pointerEvents="none" style={{ width: size, height: h,
      transform: [{ translateY: hop.interpolate({ inputRange: [0, 0.15, 0.3, 1], outputRange: [0, -size * 0.06, 0, 0] }) }] }}>
      <Svg width={size} height={h} viewBox="0 0 120 160">
        <Defs>
          <RadialGradient id={`snow${id}`} cx="0.38" cy="0.32" r="0.75">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.6" stopColor="#eef2f7" />
            <Stop offset="1" stopColor="#c7d2de" />
          </RadialGradient>
        </Defs>
        {mound
          ? <Ellipse cx={60} cy={150} rx={56} ry={9} fill="#e2e8f0" />
          : <Ellipse cx={60} cy={152} rx={40} ry={5} fill="#0f172a" opacity={0.14} />}
        <Path d="M38,90 L22,98" stroke="#78350f" strokeWidth={3.2} strokeLinecap="round" />
        <Path d="M8,100 L32,100 L29.5,122 L10.5,122 Z" fill="#16a34a" />
        <Rect x={6} y={95} width={28} height={6} rx={2.5} fill="#15803d" />
        <Path d="M20,104.5 L24.5,112.5 L15.5,112.5 Z" stroke="#ffffff" strokeWidth={1.6} strokeLinejoin="round" fill="none" />
        <Circle cx={60} cy={118} r={32} fill={snow} stroke="#b8c4d2" strokeWidth={1.2} />
        <Circle cx={60} cy={76} r={24} fill={snow} stroke="#b8c4d2" strokeWidth={1.2} />
        <Circle cx={60} cy={68} r={2.4} fill="#1e293b" />
        <Circle cx={60} cy={78} r={2.4} fill="#1e293b" />
        <Circle cx={60} cy={88} r={2.4} fill="#1e293b" />
        <Circle cx={60} cy={40} r={18} fill={snow} stroke="#b8c4d2" strokeWidth={1.2} />
        <Circle cx={53.5} cy={37} r={2.4} fill="#1e293b" />
        <Circle cx={66.5} cy={37} r={2.4} fill="#1e293b" />
        <Circle cx={54.3} cy={36.2} r={0.8} fill="#ffffff" />
        <Circle cx={67.3} cy={36.2} r={0.8} fill="#ffffff" />
        <Circle cx={49} cy={45} r={3} fill="#fca5a5" opacity={0.6} />
        <Circle cx={71} cy={45} r={3} fill="#fca5a5" opacity={0.6} />
        <Path d="M60,41 L80,45 L60,46.5 Z" fill="#f97316" />
        {[[53, 50], [57, 52], [61.5, 52.4], [66, 51]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={1.1} fill="#1e293b" />)}
        <Path d="M43,34 C41,15 79,15 77,34 Z" fill="#16a34a" />
        <Rect x={41} y={29} width={38} height={7} rx={3.5} fill="#15803d" />
        <Path d="M66,24 C70,18 76,19 77,21 C74,25 70,26 66,24 Z" fill="#4ade80" />
        <Circle cx={60} cy={16} r={5} fill="#f8fafc" stroke="#b8c4d2" strokeWidth={1} />
        <Rect x={41} y={54} width={38} height={8} rx={4} fill="#16a34a" />
        <Rect x={50} y={54} width={4} height={8} fill="#4ade80" />
        <Rect x={64} y={54} width={4} height={8} fill="#4ade80" />
        <Path d="M64,58 L73,58 L76,80 L67,81 Z" fill="#16a34a" />
        <Path d="M65.5,68 L74.5,67 L75.2,71.5 L66.2,72.5 Z" fill="#4ade80" />
        <Path d="M67,81 L67.5,85 M70,80.6 L70.5,84.6 M73,80.3 L73.5,84.3 M76,80 L76.5,84" stroke="#16a34a" strokeWidth={1.4} strokeLinecap="round" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `${(82 / 120) * 100}% ${(78 / 160) * 100}%`,
        transform: [{ rotate: wave.interpolate({ inputRange: [0, 0.08, 0.16, 0.24, 0.32, 1], outputRange: ['0deg', '-20deg', '6deg', '-20deg', '0deg', '0deg'] }) }] } as any]}>
        <Svg width={size} height={h} viewBox="0 0 120 160">
          {pose === 'wave' ? (
            <Path d="M82,78 L104,56 M97,63 L95,54 M104,56 L112,54 M104,56 L106,48" stroke="#78350f" strokeWidth={3.2} strokeLinecap="round" />
          ) : (
            <>
              <Path d="M82,80 L100,64" stroke="#78350f" strokeWidth={3.2} strokeLinecap="round" />
              <Circle cx={102} cy={60} r={7} fill="#16a34a" />
              <Rect x={99} y={46} width={6} height={11} rx={3} fill="#16a34a" />
              <Path d="M96,64 L108,64" stroke="#15803d" strokeWidth={2} strokeLinecap="round" />
            </>
          )}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------------------
// Page background between the header and the footer: a soft winter sky, snow falling
// gently and a low snow drift along the bottom. Place it first inside a full-size parent;
// it doesn't scroll. With reduce motion on the flakes stay still.

function rngSeq(seed: number) {
  let v = seed % 2147483647 || 1;
  return () => (v = (v * 16807) % 2147483647) / 2147483647;
}

function Flake({ k, w, h, dark, run }: { k: number; w: number; h: number; dark: boolean; run: boolean }) {
  const p = useMemo(() => {
    const r = rngSeq(k * 7919 + 101);
    const crystal = k % 3 === 0;
    return { x: r() * w, size: crystal ? 13 + r() * 10 : 4 + r() * 5, crystal, phase: r(), dur: 11000 + r() * 9000, sway: 12 + r() * 22, spin: (r() > 0.5 ? 1 : -1) * (90 + r() * 180), alpha: 0.6 + r() * 0.4 };
  }, [k, w]);
  const v = useLoop(p.dur, run);
  const t = Animated.modulo(Animated.add(v, p.phase), 1);
  const color = dark ? '#ffffff' : '#8fb0d3';
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-24, h + 24] });
  const translateX = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [p.x, p.x + p.sway, p.x, p.x - p.sway, p.x] });
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
  return (
    <Animated.View style={[s.abs, { opacity: p.alpha * (dark ? 0.85 : 1), transform: [{ translateX }, { translateY }, { rotate }] }]}>
      {p.crystal ? (
        <Svg width={p.size} height={p.size} viewBox="-10 -10 20 20">
          {[0, 60, 120].map((a) => (
            <G key={a} transform={`rotate(${a})`}>
              <Path d="M0,-9 L0,9 M0,-6 L-2.4,-8.2 M0,-6 L2.4,-8.2 M0,6 L-2.4,8.2 M0,6 L2.4,8.2" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
            </G>
          ))}
        </Svg>
      ) : (
        <View style={{ width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: color }} />
      )}
    </Animated.View>
  );
}

export function SnowBackdrop({ dark }: { dark: boolean }) {
  const reduce = useReduceMotion();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const n = box ? Math.round(Math.min(72, Math.max(30, box.w / 20))) : 0;
  return (
    <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <LinearGradient style={StyleSheet.absoluteFill}
        colors={dark ? ['#0b1626', '#0a130d', '#0c1a14'] : ['#e8f1fb', '#f6f9fc', '#eef6f1']} locations={[0, 0.55, 1]} />
      {box && (
        <>
          <Svg width={box.w} height={110} viewBox="0 0 1280 110" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, bottom: 0 }}>
            <Path d="M0,58 C160,30 330,52 500,42 C690,30 860,62 1040,48 C1140,40 1220,44 1280,40 L1280,110 L0,110 Z" fill={dark ? '#1b2b36' : '#ffffff'} opacity={dark ? 0.55 : 0.9} />
            <Path d="M0,82 C200,62 420,86 640,74 C860,62 1080,88 1280,72 L1280,110 L0,110 Z" fill={dark ? '#24384a' : '#e3ecf5'} opacity={dark ? 0.5 : 0.8} />
          </Svg>
          {Array.from({ length: n }).map((_, k) => <Flake key={k} k={k} w={box.w} h={box.h} dark={dark} run={reduce === false} />)}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  star: { position: 'absolute', width: 3.2, height: 3.2, borderRadius: 2, backgroundColor: '#ffffff' },
  bulbWrap: { position: 'absolute', width: 18, height: 22, alignItems: 'center' },
  bulbGlow: { position: 'absolute', top: 2, width: 18, height: 18, borderRadius: 9, opacity: 0.28 },
  bulbCap: { width: 5, height: 4, backgroundColor: '#475569' },
  bulb: { width: 9, height: 13, borderRadius: 6 },
});
