import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Path, Text as SvgText, TextPath } from 'react-native-svg';
import { ArrowRight } from 'lucide-react-native';
import { useTheme } from '../../theme';
import type { BannerTarget, Festival, FigureSlot } from '../../theme/festival';
import { FestiveEffect } from './FestiveEffect';
import { ChristmasTree, GiftPile, NightScene, SleighFlyby, SnowBackdrop, SnowCap, Snowman } from './ChristmasNight';
import { FireworksBackdrop, FireworksLayer, GlowSign, ParticleBackdrop, PictureFigure } from './FestiveArt';
import { isFestivalPreview } from '../../theme/festival';

const NATIVE = Platform.OS !== 'web';

function useLoop(duration: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (!alive || reduce) return;
      loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: NATIVE }));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [v, duration]);
  return v;
}

const accentOf = (f: Festival) => f.accent ?? '#f5c542';

// Two rows of large, faint words drifting in opposite directions.
function Watermark({ text }: { text: string }) {
  const t = useLoop(30000);
  const [w, setW] = useState(0);
  const word = `${text.toUpperCase()}   `;
  const row = (key: string, top: any, dir: 1 | -1) => (
    <Animated.View key={key} style={[s.wmRow, { top, transform: [{ translateX: w ? t.interpolate({ inputRange: [0, 1], outputRange: dir === 1 ? [0, -w] : [-w, 0] }) : 0 }] }]}>
      {Array.from({ length: 6 }).map((_, i) => (
        <Text key={i} numberOfLines={1} style={s.wmText} onLayout={i === 0 && key === 'a' ? (e) => setW(e.nativeEvent.layout.width) : undefined}>{word}</Text>
      ))}
    </Animated.View>
  );
  return (
    <>
      {row('a', '6%', 1)}
      {row('b', '52%', -1)}
    </>
  );
}

// Everything a theme draws inside a header: picture, watermark and a quiet looping effect.
// Put it first inside the header so the header's own content sits on top.
// flyby: this header is where the theme's fly-by (Santa's sleigh) crosses, on Home.
// moonRight: moves the night scene's moon clear of a top-right button.
export function FestiveHeaderDecor({ effect = true, flyby = false, moonRight }: { effect?: boolean; flyby?: boolean; moonRight?: number }) {
  const { festival: f } = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  if (!f?.header) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} aria-hidden>
      {f.header.scene === 'night' && <NightScene moon={flyby && f.header.moon} moonRight={moonRight} ground={f.header.ground} lights={f.header.lights} />}
      {f.header.image && !imgFailed && (
        <Image source={{ uri: f.header.image }} resizeMode="cover" onError={() => setImgFailed(true)}
          style={[StyleSheet.absoluteFill, { opacity: f.header.imageOpacity }]} />
      )}
      {f.header.watermark && <Watermark text={f.header.watermark} />}
      {f.header.fireworks && <FireworksLayer colors={f.backdropColors} />}
      {effect && f.effect && <FestiveEffect type={f.effect.type} strength="light" accent={f.accent ?? undefined} />}
      {flyby && f.flyby && <SleighFlyby themeId={f.id} loop={isFestivalPreview()} image={f.flyby === 'sleigh' ? undefined : f.flyby.image} every={f.flybyEvery} gapMinutes={f.flybyGapMinutes} />}
    </View>
  );
}

// Snow on the top edge of a card, while the theme asks for it.
export function FestiveCardCap({ height }: { height?: number }) {
  const { festival: f } = useTheme();
  return f?.snowCaps ? <SnowCap height={height} /> : null;
}

// The theme's page background (snow, fireworks, confetti, petals, gulal or coins), while the
// theme asks for it. Place it first inside a full-size parent and make the page's own
// background transparent.
export function FestiveBackdrop() {
  const { festival: f, isDark } = useTheme();
  if (!f?.backdrop) return null;
  if (f.backdrop === 'snow') return <SnowBackdrop dark={isDark} />;
  if (f.backdrop === 'fireworks') return <FireworksBackdrop dark={isDark} colors={f.backdropColors} />;
  return <ParticleBackdrop kind={f.backdrop} dark={isDark} colors={f.backdropColors} />;
}

// What the theme puts in a figure slot (Home header, pickup booked, landing hero): the
// snowman, the tree, a cut-out picture or a glowing sign. Nothing when the slot is empty.
export function FestiveFigure({ slot, size, pose, mound, style }: { slot: FigureSlot; size: number; pose?: 'wave' | 'thumbs'; mound?: boolean; style?: object }) {
  const { festival: f } = useTheme();
  const fig = f?.figures[slot];
  if (!fig) return null;
  let body: React.ReactNode;
  if (fig.kind === 'snowman') body = <Snowman size={size} pose={pose} mound={mound} />;
  else if (fig.kind === 'tree') body = <ChristmasTree size={size} />;
  else if (fig.kind === 'image') body = <PictureFigure uri={fig.uri} size={size} />;
  else body = <GlowSign text={fig.text} size={size} />;
  return <View pointerEvents="none" aria-hidden style={style}>{body}</View>;
}

// The Home header's figures: the theme's header figure, with the Christmas tree beside it
// when the theme has one. Both stand on the same line, so they line up wherever they go.
export function FestiveHeaderFigures({ size, mound, style }: { size: number; mound?: boolean; style?: object }) {
  const { festival: f } = useTheme();
  const fig = f?.figures.header;
  if (!fig && !f?.tree) return null;
  return (
    <View pointerEvents="none" aria-hidden style={[{ flexDirection: 'row', alignItems: 'flex-end' }, style]}>
      {f?.tree && fig?.kind !== 'tree' && <View style={{ marginRight: -size * 0.12, marginBottom: mound ? size * 0.06 : 0 }}><ChristmasTree size={size * 1.02} /></View>}
      {fig && <FestiveFigure slot="header" size={size} pose="wave" mound={mound} />}
    </View>
  );
}

// The theme's Christmas tree, while the theme asks for it.
export function FestiveTree({ size, style }: { size: number; style?: object }) {
  const { festival: f } = useTheme();
  if (!f?.tree) return null;
  return <View pointerEvents="none" aria-hidden style={style}><ChristmasTree size={size} /></View>;
}

// End of Home: snowman, tree and gifts on a snow drift.
export function FestiveWinterScene() {
  const { festival: f, isDark } = useTheme();
  if (!f?.tree) return null;
  return (
    <View pointerEvents="none" aria-hidden style={{ height: 196, marginTop: 24, justifyContent: 'flex-end' }}>
      <Svg width="100%" height={46} viewBox="0 0 400 46" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <Path d="M0,22 C60,8 120,18 200,12 C280,6 340,18 400,10 L400,46 L0,46 Z" fill={isDark ? '#cbd5e1' : '#ffffff'} opacity={isDark ? 0.9 : 1} />
        <Path d="M0,30 C80,22 160,34 240,26 C310,20 360,30 400,24 L400,46 L0,46 Z" fill={isDark ? '#94a3b8' : '#e2e8f0'} opacity={0.7} />
      </Svg>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', marginBottom: 14 }}>
        {f.snowman && <View style={{ marginRight: -6 }}><Snowman size={76} pose="wave" /></View>}
        <ChristmasTree size={128} />
        <View style={{ marginLeft: -14, marginBottom: 4 }}><GiftPile size={66} /></View>
      </View>
    </View>
  );
}

const playedOnce = new Set<string>();

// The theme's effect over the whole screen, once per app session.
export function FestiveScreenEffect() {
  const { festival: f } = useTheme();
  const [done, setDone] = useState(false);
  const id = f?.id;
  useEffect(() => { if (id) playedOnce.add(id); }, [id]);
  const show = useMemo(() => !!id && !playedOnce.has(id), [id]);
  if (!f?.effect || !show || done) return null;
  return <FestiveEffect type={f.effect.type} strength={f.effect.strength} mode="screen" accent={f.accent ?? undefined} onDone={() => setDone(true)} />;
}

export function FestiveTicker({ style }: { style?: object }) {
  const { festival: f } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!w) return;
    x.setValue(0);
    const loop = Animated.loop(Animated.timing(x, { toValue: -w, duration: w * 28, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [w, x]);
  if (!f?.ticker.length) return null;
  const row = (key: string, onLayout?: (e: any) => void) => (
    <View key={key} style={s.tickRow} onLayout={onLayout}>
      {f.ticker.map((t) => (
        <Text key={t} style={[s.tickText, { color: f.onAccent }]}>{t.toUpperCase()}<Text style={{ opacity: 0.4 }}>   /   </Text></Text>
      ))}
    </View>
  );
  return (
    <View style={[s.ticker, { backgroundColor: accentOf(f) }, style]} accessibilityLabel={f.ticker.join(', ')}>
      <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: x }] }}>
        {row('a', (e) => setW(e.nativeEvent.layout.width))}
        {row('b')}
        {row('c')}
      </Animated.View>
    </View>
  );
}

// Circular text that turns slowly around a fixed centre, like a spinning stamp.
export function SpinRing({ size, text, color, fontSize, children }: { size: number; text: string; color: string; fontSize: number; children?: React.ReactNode }) {
  const t = useLoop(16000);
  const id = useMemo(() => 'ring' + Math.random().toString(36).slice(2, 8), []);
  const r = size / 2 - fontSize * 0.95;
  const c = size / 2;
  const d = `M ${c},${c} m -${r},0 a ${r},${r} 0 1,1 ${2 * r},0 a ${r},${r} 0 1,1 -${2 * r},0`;
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width={size} height={size}>
          <Defs><Path id={id} d={d} /></Defs>
          <SvgText fill={color} fontSize={fontSize} fontWeight="900" letterSpacing={fontSize * 0.18}>
            <TextPath href={`#${id}`}>{text}</TextPath>
          </SvgText>
        </Svg>
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>{children}</View>
    </View>
  );
}

// Website landing hero badge, e.g. "2X KarmaCoins" inside a spinning ring.
export function FestiveHeroBadge() {
  const { festival: f } = useTheme();
  const b = f?.landing?.badge;
  if (!f || !b) return null;
  const accent = accentOf(f);
  return (
    <View style={[s.heroBadge, { borderColor: accent, shadowColor: accent }]}>
      <SpinRing size={250} fontSize={15} color={accent} text={b.ring || `${f.name.toUpperCase()}  ·  `}>
        <View style={{ alignItems: 'center' }}>
          <Text style={[s.heroBadgeBig, { color: accent }]}>{b.big}</Text>
          {!!b.label && <Text style={s.heroBadgeLabel}>{b.label}</Text>}
          {!!b.sub && <Text style={s.heroBadgeSub}>{b.sub}</Text>}
        </View>
      </SpinRing>
    </View>
  );
}

// "2X" chip for a coins offer. Renders nothing when the theme has no offer.
export function FestiveOfferChip({ style, dark }: { style?: object; dark?: boolean }) {
  const { festival: f } = useTheme();
  if (!f || f.coinMultiplier <= 1) return null;
  const accent = accentOf(f);
  return (
    <View style={[s.chip, { backgroundColor: dark ? '#000000' : accent }, style]}>
      <Text style={[s.chipText, { color: dark ? accent : f.onAccent }]}>{`${f.coinMultiplier}X`}</Text>
    </View>
  );
}

// Multiplier chip on a booking made during a coins offer. Not tied to the theme showing now.
export function BoostChip({ multiplier, style }: { multiplier: number; style?: object }) {
  if (multiplier <= 1) return null;
  return (
    <View style={[s.chip, { backgroundColor: '#f5c542' }, style]}>
      <Text style={[s.chipText, { color: '#111111' }]}>{`${multiplier}X`}</Text>
    </View>
  );
}

export function FestiveStrip() {
  const { festival: f } = useTheme();
  if (!f?.scheduleNote) return null;
  return (
    <View style={s.stripWrap}>
      <View style={[s.strip, { backgroundColor: accentOf(f) }]}>
        <FestiveOfferChip dark />
        <Text style={[s.stripText, { color: f.onAccent }]}>{f.scheduleNote}</Text>
      </View>
    </View>
  );
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });
const RECEIPT_BARS = [2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 1, 3, 2, 1, 3, 1, 1, 2, 1, 4, 1, 2];

function Perforation({ edge, bg, wide }: { edge: 'top' | 'bottom'; bg: string; wide?: boolean }) {
  return (
    <View style={[s.perf, edge === 'top' ? { top: -5 } : { bottom: -5 }, wide && { justifyContent: 'flex-start', gap: 4 }]} pointerEvents="none">
      {Array.from({ length: wide ? 150 : 40 }).map((_, i) => <View key={i} style={[s.perfDot, { backgroundColor: bg }]} />)}
    </View>
  );
}

function ReceiptLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.rLine}>
      <Text style={[s.rText, strong && s.rStrong]}>{label}</Text>
      <Text style={s.rDots} numberOfLines={1} ellipsizeMode="clip">{' .'.repeat(140)}</Text>
      <Text style={[s.rText, strong && s.rStrong]}>{value}</Text>
    </View>
  );
}

// Home banner from the theme file. "card": colours or picture with title, subtitle and a
// button. "receipt": the Black Friday receipt.
export function FestiveHomeBanner({ onNavigate, wide }: { onNavigate: (target: BannerTarget) => void; wide?: boolean }) {
  const { festival: f, colors } = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const [cardH, setCardH] = useState(0);
  const b = f?.banner;
  if (!f || !b) return null;
  const press = b.target ? () => onNavigate(b.target!) : undefined;
  const label = [b.title, b.subtitle, b.cta].filter(Boolean).join('. ');

  if (b.layout === 'receipt' && b.lines) {
    return (
      <TouchableOpacity activeOpacity={0.92} onPress={press} disabled={!press} accessibilityRole="button" accessibilityLabel={label} style={[s.bannerWrap, wide && { maxWidth: '100%' }]}>
        <View style={[s.receipt, wide && { paddingHorizontal: 22, transform: [{ rotate: '-0.3deg' }] }]}>
          <Perforation edge="top" bg={colors.bg} wide={wide} />
          <View style={s.rHead}>
            <Text style={s.rBrand} numberOfLines={1}>{b.title}</Text>
            {!!b.date && <Text style={s.rDate}>{b.date}</Text>}
          </View>
          <View style={s.rRule} />
          <View style={s.rBody}>
            <View style={{ flex: 1, gap: 3 }}>
              {b.lines.map(([l, v], i) => <ReceiptLine key={i} label={l} value={v} strong={i === b.lines!.length - 1} />)}
            </View>
            {!!b.stampCenter && (
              <View style={s.stamp}>
                <SpinRing size={74} fontSize={7.6} color="#15803d" text={b.stamp || `${f.name.toUpperCase()} • `}>
                  <View style={s.stampInner}><Text style={s.stampBig}>{b.stampCenter}</Text></View>
                </SpinRing>
              </View>
            )}
          </View>
          <View style={s.rFoot}>
            <View style={s.rBars}>{RECEIPT_BARS.map((w, i) => <View key={i} style={{ width: w, backgroundColor: i % 2 ? 'transparent' : '#1b1b1b' }} />)}</View>
            {!!b.cta && (
              <View style={s.rBtn}>
                <Text style={s.rBtnText}>{b.cta}</Text>
                <ArrowRight size={14} color="#ffffff" />
              </View>
            )}
          </View>
          <Perforation edge="bottom" bg={colors.bg} wide={wide} />
        </View>
      </TouchableOpacity>
    );
  }

  const bg = b.colors ?? f.header?.colors ?? ['#052e16', '#15803d'];
  const figW = wide ? 168 : 118;
  // The figure fits inside the card: a one-line banner on a wide screen is shorter than it.
  const figSize = cardH ? Math.min(figW, cardH - 12) : figW;
  return (
    <TouchableOpacity activeOpacity={0.92} onPress={press} disabled={!press} accessibilityRole="button" accessibilityLabel={label} style={[s.bannerWrap, wide && { maxWidth: '100%' }]}>
      <LinearGradient colors={bg as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.card} onLayout={(e) => setCardH(e.nativeEvent.layout.height)}>
        {b.image && !imgFailed && (
          <Image source={{ uri: b.image }} resizeMode="cover" onError={() => setImgFailed(true)} style={StyleSheet.absoluteFill} />
        )}
        {f.snowCaps && <SnowCap height={wide ? 20 : 16} />}
        {!!b.figure && (
          // Centred on the card's height, so it isn't cut off at the bottom.
          <View pointerEvents="none" style={{ position: 'absolute', right: wide ? 10 : 2, top: 0, bottom: 0, width: figW, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={{ uri: b.figure }} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: figSize, height: figSize }} />
          </View>
        )}
        <View style={[s.cardBody, f.snowCaps && { paddingTop: 26 }, !!b.figure && { paddingRight: figW + (wide ? 6 : -4) }]}>
          <Text style={[s.cardTitle, { color: b.textColor }]} numberOfLines={2}>{b.title}</Text>
          {!!b.subtitle && <Text style={[s.cardSub, { color: b.textColor }]} numberOfLines={3}>{b.subtitle}</Text>}
          {!!b.cta && (
            <View style={[s.cardBtn, { backgroundColor: accentOf(f) }]}>
              <Text style={[s.cardBtnText, { color: f.onAccent }]}>{b.cta}</Text>
              <ArrowRight size={14} color={f.onAccent} />
            </View>
          )}
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}

// In-app logo: the theme's logo when it has one and it loads, otherwise the normal one.
export function FestiveLogo({ fallback, style }: { fallback: any; style: any }) {
  const { festival: f } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [f?.logo]);
  if (f?.logo && !failed) return <Image source={{ uri: f.logo }} style={style} resizeMode="contain" onError={() => setFailed(true)} accessibilityLabel="KarmaVerse" />;
  return <Image source={fallback} style={style} resizeMode="contain" accessibilityLabel="KarmaVerse" />;
}

const s = StyleSheet.create({
  ticker: { borderRadius: 3, overflow: 'hidden', paddingVertical: 6, marginTop: 14, transform: [{ rotate: '-1deg' }], borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(0,0,0,0.18)' },
  tickRow: { flexDirection: 'row', paddingLeft: 14 },
  tickText: { fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
  chip: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  chipText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  stripWrap: { marginTop: 12, marginHorizontal: 16, borderRadius: 12, overflow: 'hidden' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 9 },
  stripText: { fontWeight: '800', fontSize: 12.5, flex: 1 },
  bannerWrap: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingVertical: 2 },
  card: { borderRadius: 18, overflow: 'hidden', minHeight: 128 },
  cardBody: { padding: 18, gap: 6 },
  cardTitle: { fontSize: 19, fontWeight: '900', letterSpacing: -0.3 },
  cardSub: { fontSize: 13, lineHeight: 18, opacity: 0.9 },
  cardBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 6 },
  cardBtnText: { fontWeight: '900', fontSize: 13 },
  receipt: { backgroundColor: '#fbf8f1', borderRadius: 4, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 10, transform: [{ rotate: '-0.8deg' }], shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  perf: { position: 'absolute', left: 0, right: 0, height: 10, flexDirection: 'row', justifyContent: 'space-between', overflow: 'hidden' },
  perfDot: { width: 10, height: 10, borderRadius: 5 },
  rHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rBrand: { flexShrink: 1, fontFamily: MONO, fontSize: 10, fontWeight: '800', letterSpacing: 0.6, color: '#1b1b1b' },
  rDate: { fontFamily: MONO, fontSize: 10, fontWeight: '700', color: '#6b6b6b' },
  rRule: { height: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: '#b9b2a3', marginTop: 6, marginBottom: 4 },
  rBody: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rLine: { flexDirection: 'row', alignItems: 'flex-end' },
  rText: { fontFamily: MONO, fontSize: 12, fontWeight: '700', color: '#1b1b1b' },
  rStrong: { fontSize: 13, fontWeight: '900' },
  rDots: { flex: 1, fontFamily: MONO, fontSize: 12, color: '#b9b2a3', marginHorizontal: 4, overflow: 'hidden' },
  stamp: { width: 80, height: 80, borderRadius: 40, borderWidth: 2.5, borderColor: '#15803d', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-12deg' }], opacity: 0.94 },
  stampInner: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#15803d', alignItems: 'center', justifyContent: 'center' },
  stampBig: { fontSize: 20, lineHeight: 22, fontWeight: '900', color: '#15803d', letterSpacing: -1 },
  rFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 12 },
  rBars: { flexDirection: 'row', height: 26, gap: 1.5, overflow: 'hidden', flexShrink: 1 },
  rBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#111111', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  rBtnText: { color: '#ffffff', fontWeight: '900', fontSize: 13 },
  wmRow: { position: 'absolute', left: 0, flexDirection: 'row' },
  wmText: { fontSize: 64, lineHeight: 70, fontWeight: '900', letterSpacing: -1, color: 'rgba(255,255,255,0.055)', flexShrink: 0, ...(Platform.OS === 'web' ? ({ whiteSpace: 'pre' } as any) : null) },
  heroBadge: { width: 270, height: 270, borderRadius: 135, backgroundColor: '#050505', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.35, shadowRadius: 40, shadowOffset: { width: 0, height: 0 } },
  heroBadgeBig: { fontSize: 86, lineHeight: 88, fontWeight: '900', letterSpacing: -5 },
  heroBadgeLabel: { fontSize: 18, fontWeight: '900', color: '#ffffff', marginTop: -4 },
  heroBadgeSub: { fontSize: 12, fontWeight: '700', color: '#4ade80' },
});
