import { Image, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ThemeColors } from './colors';

// Festival themes come from one file on the website, so a new theme needs no app release:
// https://karmaverse.earth/theme/current.json (format: public/theme/README.md).
// The app keeps the last good file on the phone and works offline; with no file, a broken
// file or "enabled": false, it looks normal. Unknown fields are ignored.

export type FestivalEffect = 'snow' | 'coins' | 'confetti' | 'petals' | 'lights' | 'fireworks';
export type EffectStrength = 'light' | 'normal' | 'heavy';

export const BANNER_TARGETS = [
  'SchedulePickup', 'Wallet', 'Quiz', 'Referral', 'Store', 'Orders', 'KnowledgeHub', 'Redeem', 'Profile',
] as const;
export type BannerTarget = (typeof BANNER_TARGETS)[number];

export type FestivalBanner = {
  layout: 'card' | 'receipt';
  title: string;
  subtitle?: string;
  image?: string;
  // A cut-out picture (transparent PNG) at the card's right edge, e.g. the mascot.
  figure?: string;
  cta?: string;
  target?: BannerTarget;
  colors?: Gradient;
  textColor: string;
  date?: string;
  lines?: [string, string][];
  stamp?: string;
  stampCenter?: string;
};

export type FestivalLanding = {
  eyebrow?: string;
  headline?: string;
  headlineAccent?: string;
  sub?: string;
  cta?: string;
  badge?: { big: string; label: string; sub?: string; ring?: string };
};

export type Gradient = [string, string, ...string[]];
export type HeaderScene = 'night';
// Built-in fly-by ('sleigh'), or any cut-out picture from the theme folder.
export type Flyby = 'sleigh' | { image: string };
export type Backdrop = 'snow' | 'fireworks' | 'confetti' | 'petals' | 'gulal' | 'coins';
export type SceneGround = 'village' | 'city' | 'none';
// Along the top of the night scene: fairy lights, gold stars hanging on strings, or nothing.
export type SceneLights = 'fairy' | 'stars' | 'none';
// What stands in a figure slot: a built-in drawing, a cut-out picture, or a glowing sign.
export type FestiveFigure =
  | { kind: 'snowman' }
  | { kind: 'tree' }
  | { kind: 'image'; uri: string }
  | { kind: 'sign'; text: string };
export type FigureSlot = 'header' | 'success' | 'landing';

export type MascotHat = { kind: 'santa' } | { kind: 'party' } | { kind: 'image'; uri: string };

function parseMascotHat(v: any): MascotHat | null {
  if (v === 'santa' || v === 'party') return { kind: v };
  const uri = v && typeof v === 'object' ? assetUrl(v.image) : undefined;
  return uri ? { kind: 'image', uri } : null;
}

export type Festival = {
  id: string;
  enabled: boolean;
  name: string;
  start: number;
  end: number;
  // scene: a built-in illustrated header ('night': moon, lights, snowy village).
  // ground: what stands along the bottom of the night scene; moon and lights can be switched off.
  header: {
    colors: Gradient; watermark?: string; image?: string; imageOpacity: number; scene?: HeaderScene;
    ground: SceneGround; moon: boolean; lights: SceneLights; fireworks: boolean;
  } | null;
  accent: string | null;
  onAccent: string;
  darkColors: Partial<ThemeColors> | null;
  ticker: string[];
  banner: FestivalBanner | null;
  scheduleNote?: string;
  coinMultiplier: number;
  effect: { type: FestivalEffect; strength: EffectStrength } | null;
  // Built-in moment that crosses the Home header ('sleigh': Santa's sleigh); how often: flybyEvery.
  flyby: Flyby | null;
  // How often the fly-by crosses Home: "day" = once a day, "visit" = every time Home
  // opens, but not again within flybyGapMinutes. Never repeats while the user stays.
  flybyEvery: 'day' | 'visit';
  flybyGapMinutes: number;
  // Snow resting on top of themed cards.
  snowCaps: boolean;
  // Built-in snowman: Home header, landing hero and the pickup-booked screen.
  snowman: boolean;
  // Built-in Christmas tree: end of Home, landing hero and the pickup-booked screen.
  tree: boolean;
  // Built-in page background on Home, between the header and the footer.
  backdrop: Backdrop | null;
  // Optional colours for the backdrop's particles (confetti, gulal, fireworks...).
  backdropColors: string[];
  // Figure slots: Home header, pickup-booked screen, website landing hero.
  figures: Record<FigureSlot, FestiveFigure | null>;
  // Hat on Earth Buddy (carbon footprint card and screens): built-in "santa" or "party",
  // or { "image": url } for any other event. Without it the mascot wears nothing.
  mascotHat: MascotHat | null;
  logo?: string;
  appIcon?: string;
  landing: FestivalLanding | null;
};

const SITE = 'https://karmaverse.earth';
const FILE_PATH = '/theme/current.json';
const CACHE_KEY = 'festivalThemes_v1';
const REFRESH_EVERY = 5 * 60 * 1000;
const FETCH_TIMEOUT = 10000;

const EFFECTS: FestivalEffect[] = ['snow', 'coins', 'confetti', 'petals', 'lights', 'fireworks'];
const STRENGTHS: EffectStrength[] = ['light', 'normal', 'heavy'];
const COLOR_KEYS: (keyof ThemeColors)[] = [
  'bg', 'surface', 'surfaceAlt', 'text', 'textMuted', 'textFaint', 'border', 'borderStrong',
  'primarySoft', 'successSoft', 'inputBg',
];

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

function isColor(v: unknown): v is string {
  return typeof v === 'string'
    && (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) || /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\)$/i.test(v));
}

function hexLuminance(c: string): number | null {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})(?:[0-9a-f]{2})?$/i.exec(c);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Header text and icons are white, so header colours must be dark enough to read them.
const darkEnoughForWhite = (c: string) => {
  const l = hexLuminance(c);
  return l === null || l <= 0.3;
};

function gradient(v: unknown): Gradient | undefined {
  if (!Array.isArray(v)) return undefined;
  const cs = v.filter(isColor).slice(0, 4);
  if (!cs.length) return undefined;
  return (cs.length === 1 ? [cs[0], cs[0]] : cs) as Gradient;
}

// "2026-12-20" or "2026-12-20T18:00" without an offset is IST.
function time(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  let s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) s += '+05:30';
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

const GROUNDS = ['village', 'city', 'none'];
const BACKDROPS = ['snow', 'fireworks', 'confetti', 'petals', 'gulal', 'coins'];

function parseFigure(v: any): FestiveFigure | null {
  if (v === 'snowman') return { kind: 'snowman' };
  if (v === 'tree') return { kind: 'tree' };
  if (v && typeof v === 'object') {
    const uri = assetUrl(v.image);
    if (uri) return { kind: 'image', uri };
    const text = str(v.text, 14);
    if (text) return { kind: 'sign', text };
  }
  return null;
}

function parseFlyby(v: any): Flyby | null {
  if (v === 'sleigh') return 'sleigh';
  const image = v && typeof v === 'object' ? assetUrl(v.image) : undefined;
  return image ? { image } : null;
}

function assetUrl(v: unknown): string | undefined {
  const s = str(v, 500);
  if (!s) return undefined;
  if (/^https:\/\//i.test(s)) return s;
  if (s.startsWith('/')) return Platform.OS === 'web' ? s : SITE + s;
  return undefined;
}

function parseBanner(b: any): FestivalBanner | null {
  if (!b || typeof b !== 'object') return null;
  const title = str(b.title, 80);
  if (!title) return null;
  const target = BANNER_TARGETS.includes(b.target) ? (b.target as BannerTarget) : undefined;
  const lines = Array.isArray(b.lines)
    ? b.lines
        .filter((l: unknown) => Array.isArray(l) && typeof l[0] === 'string' && typeof l[1] === 'string')
        .slice(0, 4)
        .map((l: string[]) => [l[0].slice(0, 20), l[1].slice(0, 10)] as [string, string])
    : undefined;
  return {
    layout: b.layout === 'receipt' && lines?.length ? 'receipt' : 'card',
    title,
    subtitle: str(b.subtitle, 160),
    image: assetUrl(b.image),
    figure: assetUrl(b.figure),
    cta: str(b.cta, 30),
    target,
    colors: gradient(b.colors),
    textColor: isColor(b.textColor) ? b.textColor : '#ffffff',
    date: str(b.date, 20),
    lines,
    stamp: str(b.stamp, 60),
    stampCenter: str(b.stampCenter, 4),
  };
}

function parseLanding(l: any): FestivalLanding | null {
  if (!l || typeof l !== 'object') return null;
  const badge = l.badge && typeof l.badge === 'object' && str(l.badge.big, 4)
    ? { big: str(l.badge.big, 4)!, label: str(l.badge.label, 20) || '', sub: str(l.badge.sub, 30), ring: str(l.badge.ring, 80) }
    : undefined;
  return {
    eyebrow: str(l.eyebrow, 60),
    headline: str(l.headline, 40),
    headlineAccent: str(l.headlineAccent, 40),
    sub: str(l.sub, 240),
    cta: str(l.cta, 30),
    badge,
  };
}

export function parseFestival(t: any): Festival | null {
  if (!t || typeof t !== 'object') return null;
  const id = str(t.id, 40);
  if (!id || !/^[a-z0-9-]+$/i.test(id)) return null;
  const start = time(t.start);
  const end = time(t.end);
  if (start === null || end === null || end <= start) return null;

  const headerColors = gradient(t.header?.colors);
  const header = headerColors && headerColors.every(darkEnoughForWhite)
    ? {
      colors: headerColors,
      watermark: str(t.header?.watermark, 24),
      image: assetUrl(t.header?.image),
      imageOpacity: typeof t.header?.imageOpacity === 'number' ? Math.min(1, Math.max(0, t.header.imageOpacity)) : 0.35,
      scene: t.header?.scene === 'night' ? ('night' as const) : undefined,
      ground: GROUNDS.includes(t.header?.ground) ? t.header.ground as SceneGround : 'village',
      moon: t.header?.moon !== false,
      lights: (t.header?.lights === false || t.header?.lights === 'none' ? 'none' : t.header?.lights === 'stars' ? 'stars' : 'fairy') as SceneLights,
      fireworks: t.header?.fireworks === true,
    }
    : null;

  let darkColors: Partial<ThemeColors> | null = null;
  if (t.darkColors && typeof t.darkColors === 'object') {
    darkColors = {};
    for (const k of COLOR_KEYS) if (isColor(t.darkColors[k])) darkColors[k] = t.darkColors[k];
  }

  const effectType = EFFECTS.includes(t.effect?.type) ? (t.effect.type as FestivalEffect) : null;
  const multiplier = typeof t.coinMultiplier === 'number' && t.coinMultiplier > 1 && t.coinMultiplier <= 5
    ? Math.round(t.coinMultiplier * 10) / 10
    : 1;

  return {
    id,
    enabled: t.enabled !== false,
    name: str(t.name, 40) || id,
    start,
    end,
    header,
    accent: isColor(t.accent) ? t.accent : null,
    onAccent: isColor(t.onAccent) ? t.onAccent : '#111111',
    darkColors,
    ticker: Array.isArray(t.ticker) ? t.ticker.map((x: unknown) => str(x, 50)).filter(Boolean).slice(0, 6) as string[] : [],
    banner: parseBanner(t.banner),
    scheduleNote: str(t.scheduleNote, 90),
    coinMultiplier: multiplier,
    effect: effectType
      ? { type: effectType, strength: STRENGTHS.includes(t.effect?.strength) ? t.effect.strength : 'normal' }
      : null,
    flyby: parseFlyby(t.flyby),
    flybyEvery: t.flybyEvery === 'visit' ? 'visit' : 'day',
    flybyGapMinutes: typeof t.flybyGapMinutes === 'number' && t.flybyGapMinutes >= 0 && t.flybyGapMinutes <= 240 ? t.flybyGapMinutes : 2,
    snowCaps: t.snowCaps === true,
    snowman: t.snowman === true,
    tree: t.tree === true,
    backdrop: BACKDROPS.includes(t.backdrop) ? t.backdrop as Backdrop : null,
    backdropColors: Array.isArray(t.backdropColors) ? t.backdropColors.filter(isColor).slice(0, 8) : [],
    figures: {
      header: parseFigure(t.figures?.header) ?? (t.snowman === true ? { kind: 'snowman' } : null),
      success: parseFigure(t.figures?.success) ?? (t.snowman === true ? { kind: 'snowman' } : null),
      landing: parseFigure(t.figures?.landing) ?? (t.snowman === true ? { kind: 'snowman' } : null),
    },
    mascotHat: parseMascotHat(t.mascotHat),
    logo: assetUrl(t.logo),
    appIcon: str(t.appIcon, 30),
    landing: parseLanding(t.landing),
  };
}

export function parseThemeFile(raw: any): Festival[] {
  if (!raw || typeof raw !== 'object' || raw.enabled === false || !Array.isArray(raw.themes)) return [];
  return raw.themes.slice(0, 50).map(parseFestival).filter(Boolean) as Festival[];
}

// Text and on/off switch for the "Redemption opens" note on Home and its popup, from
// "notices": { "redeem": { ... } } in the theme file. Any field left out keeps the app's own.
export type RedeemNotice = { show?: boolean; title?: string; banner?: string; popup?: string };

function parseRedeemNotice(raw: any): RedeemNotice | null {
  const n = raw?.notices?.redeem;
  if (!n || typeof n !== 'object') return null;
  const text = (v: any) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : undefined);
  return { show: typeof n.show === 'boolean' ? n.show : undefined, title: text(n.title), banner: text(n.banner), popup: text(n.popup) };
}

let themes: Festival[] = [];
let redeemNotice: RedeemNotice | null = null;
export const remoteRedeemNotice = () => redeemNotice;
let loaded = false;
const loadWaiters: (() => void)[] = [];

// Resolves once the theme file (or its cached copy) is in, or after maxWait.
export function themeFileLoaded(maxWait = 3000): Promise<void> {
  if (loaded) return Promise.resolve();
  return new Promise((resolve) => { loadWaiters.push(resolve); setTimeout(resolve, maxWait); });
}
export const isThemeFileLoaded = () => loaded;
let fresh = false;
let lastFetch = 0;
let started = false;
// A theme id to show whatever the date, 'off' for none, null to follow the dates.
let preview: string | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((fn) => fn());

export function subscribeFestival(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// True while a theme is forced with ?theme=<id> (QA preview).
export const isFestivalPreview = () => !!preview && preview !== 'off';

export function activeFestival(now: number = Date.now()): Festival | null {
  if (preview === 'off') return null;
  if (preview) return themes.find((t) => t.id === preview) ?? null;
  let best: Festival | null = null;
  for (const t of themes) {
    if (t.enabled && now >= t.start && now < t.end && (!best || t.start >= best.start)) best = t;
  }
  return best;
}

export function msToNextFestivalChange(now: number = Date.now()): number | null {
  let next = Infinity;
  for (const t of themes) {
    if (!t.enabled) continue;
    if (t.start > now) next = Math.min(next, t.start);
    if (t.end > now) next = Math.min(next, t.end);
  }
  return Number.isFinite(next) ? next - now : null;
}

// Coins multiplier a theme announces for bookings made in its window. The backend applies
// the real bonus; this only changes the estimate the app shows.
export function festivalMultiplierAt(at: number): number {
  let m = 1;
  for (const t of themes) if (t.enabled && at >= t.start && at < t.end) m = Math.max(m, t.coinMultiplier);
  return m;
}

function prefetchImages(list: Festival[]) {
  const soon = Date.now() + 3 * 24 * 3600 * 1000;
  for (const t of list) {
    if (!t.enabled || t.end < Date.now() || t.start > soon) continue;
    for (const u of [t.header?.image, t.banner?.image, t.logo]) {
      if (u) Image.prefetch(u).catch(() => {});
    }
  }
}

function apply(raw: any) {
  themes = parseThemeFile(raw);
  redeemNotice = parseRedeemNotice(raw);
  prefetchImages(themes);
  loaded = true;
  loadWaiters.splice(0).forEach((fn) => fn());
  emit();
}

function setPreview(v: string | null) {
  if (v === preview) return;
  preview = v;
  emit();
}

// ?theme=<id> shows that theme now (also one with "enabled": false, to check a draft), ?theme=off shows none, ?theme=auto follows the dates.
// On the website it is kept for the tab; in the app, open a karmaverse.earth link with it,
// for example https://karmaverse.earth/Dashboard?theme=christmas-2026.
function previewFromUrl(url: string | null | undefined): string | null | undefined {
  if (!url) return undefined;
  const m = /[?&]theme=([a-z0-9-]+)/i.exec(url);
  if (!m) return undefined;
  const v = m[1].toLowerCase();
  return v === 'auto' ? null : v;
}

function readWebPreview() {
  try {
    const fromUrl = previewFromUrl(window.location.search);
    if (fromUrl !== undefined) {
      if (fromUrl === null) sessionStorage.removeItem('kvThemePreview');
      else sessionStorage.setItem('kvThemePreview', fromUrl);
    }
    const saved = sessionStorage.getItem('kvThemePreview');
    preview = saved || null;
  } catch {}
}

export function refreshFestivalThemes(force = false) {
  const now = Date.now();
  if (!force && now - lastFetch < REFRESH_EVERY) return;
  lastFetch = now;
  const url = (Platform.OS === 'web' ? FILE_PATH : SITE + FILE_PATH) + `?t=${Math.floor(now / 60000)}`;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), FETCH_TIMEOUT);
  fetch(url, { cache: 'no-store', signal: ctrl?.signal } as RequestInit)
    .then(async (res) => {
      if (res.status === 404) return { themes: [] };
      if (!res.ok) throw new Error(`theme file ${res.status}`);
      try {
        return await res.json();
      } catch {
        return { themes: [] };
      }
    })
    .then((raw) => {
      fresh = true;
      apply(raw);
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(raw)).catch(() => {});
    })
    .catch(() => { lastFetch = 0; })
    .finally(() => clearTimeout(timer));
}

export function startFestivalThemes() {
  if (started) return;
  started = true;
  if (Platform.OS === 'web') readWebPreview();
  else {
    Linking.getInitialURL().then((u) => { const p = previewFromUrl(u); if (p !== undefined) setPreview(p); }).catch(() => {});
    Linking.addEventListener('url', ({ url }) => { const p = previewFromUrl(url); if (p !== undefined) setPreview(p); });
  }
  AsyncStorage.getItem(CACHE_KEY)
    .then((raw) => { if (raw && !fresh) apply(JSON.parse(raw)); })
    .catch(() => {});
  refreshFestivalThemes(true);
}

// Helpers for screens. Each takes the normal value and returns the theme's version of it.

export const festival = () => activeFestival();

export function festiveHeaderColors(normal: Gradient | string[]): Gradient {
  return activeFestival()?.header?.colors ?? (normal as Gradient);
}

export function festiveStatusColor(normal: string): string {
  return activeFestival()?.header?.colors[0] ?? normal;
}

export function festiveAccent(normal = '#f5c542'): string {
  return activeFestival()?.accent ?? normal;
}

export function festiveMultiplier(): number {
  return activeFestival()?.coinMultiplier ?? 1;
}

export const hasFestiveHeader = () => !!activeFestival()?.header;

// A thin accent line under a themed header.
export function festiveEdge() {
  const f = activeFestival();
  if (!f?.header) return undefined;
  return { borderBottomWidth: 2, borderColor: f.accent ?? 'transparent', overflow: 'hidden' as const };
}

// For screens whose header sits on the page background: a full-width band in the theme colour.
export function festivePlainHeader() {
  const f = activeFestival();
  if (!f?.header) return undefined;
  return { ...festiveEdge(), backgroundColor: f.header.colors[0], maxWidth: '100%' as const };
}

export const festiveGhostBtn = () => (hasFestiveHeader() ? { backgroundColor: 'rgba(255,255,255,0.14)', elevation: 0 } : undefined);

export const festiveHeaderText = (normal: string) => (hasFestiveHeader() ? '#ffffff' : normal);
