import React, { useCallback, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, PanResponder, StatusBar, Platform, LayoutChangeEvent, Modal, Pressable } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Sparkles, ShoppingBag, Milk, Sandwich, Sprout, NotebookPen, Shirt, Trees, Snowflake,
  ChevronLeft, ShoppingCart, Minus, Plus, Trash2, Recycle, Gift, Info, Mail, PackageX, X, Check, Phone,
} from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { KarmaCoin } from '../shared/KarmaCoin';
import { StatusBarFiller } from '../shared/StatusBarFiller';
import { FestiveHeaderDecor } from '../festive/Festival';
import { festiveHeaderColors, festiveEdge, festiveStatusColor } from '../../theme/festival';
import { formatNumber } from '../../utils/numberFormat';
import { PICKUP_RATE } from '../../utils/streakTiers';
import { profileService } from '../../services/profile';
import { streakService } from '../../services/streak';
import { Balances, HaatIcon, HaatProduct, MAX_QTY, Tone, TrailStep } from '../../services/haat';
import { SUPPORT_EMAIL, SUPPORT_PHONES } from '../../utils/support';
import { callPhone } from '../../utils/phoneCall';
import { openEmail } from '../../utils/email';
import { showAlert } from '../../utils/alert';

export const fmt = (n: number) => formatNumber(Math.round(n));
export const rs = (n: number) => '₹' + fmt(n);
export const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

const ICONS: Record<HaatIcon, any> = {
  sparkles: Sparkles, bag: ShoppingBag, bottle: Milk, wrap: Sandwich, sprout: Sprout,
  notebook: NotebookPen, shirt: Shirt, trees: Trees, snowflake: Snowflake,
};

export function ProductIcon({ icon, size, color }: { icon: HaatIcon; size: number; color: string }) {
  const I = ICONS[icon] || ShoppingBag;
  return <I size={size} color={color} />;
}

// Tinted tiles behind product icons, light and dark.
export function useTones() {
  const { isDark } = useTheme();
  return useCallback((t: Tone) => (isDark
    ? { g: { bg: '#15271c', fg: '#4ade80' }, b: { bg: '#10232f', fg: '#38bdf8' }, y: { bg: '#2a2214', fg: '#fbbf24' }, p: { bg: '#221a38', fg: '#a78bfa' } }
    : { g: { bg: '#dcfce7', fg: '#16a34a' }, b: { bg: '#e0f2fe', fg: '#0284c7' }, y: { bg: '#fef3c7', fg: '#d97706' }, p: { bg: '#ede9fe', fg: '#7c3aed' } })[t], [isDark]);
}

export function useAccent() {
  const { isDark } = useTheme();
  return { reward: isDark ? '#a78bfa' : '#7c3aed', rewardSoft: isDark ? '#221a38' : '#ede9fe', cash: '#f59e0b', warnBg: isDark ? '#2a2214' : '#fef3c7', warnFg: isDark ? '#fbbf24' : '#d97706', infoBg: isDark ? '#0c2a3a' : '#e0f2fe', infoFg: isDark ? '#7dd3fc' : '#0369a1' };
}

// Pickup and reward balances plus the reward tier rate, refreshed when a store screen is focused.
export function useHaatWallet() {
  const [b, setB] = useState<Balances>({ pickup: 0, reward: 0, rate: 100, tier: 'Bronze' });
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const [profile, streak]: [any, any] = await Promise.all([
      profileService.getProfile().catch(() => ({})),
      streakService.getStatus().catch(() => null),
    ]);
    setB({
      pickup: Number(profile?.pickupCoins) || 0,
      reward: Number(profile?.rewardCoins ?? profile?.coins ?? profile?.balance) || 0,
      rate: Number(streak?.rewardRate) || 100,
      tier: streak?.tier || 'Bronze',
    });
    setLoaded(true);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return { balances: b, loaded, reload: load };
}

// Green header used by every store screen after the store home.
export function HaatHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  const s = useStyles();
  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#052e16" />
      <StatusBarFiller color={festiveStatusColor('#052e16')} />
      <LinearGradient colors={festiveHeaderColors(['#052e16', '#166534', '#15803d'])} style={[s.subHeader, festiveEdge()]}>
        <FestiveHeaderDecor />
        <SafeAreaView edges={['top']}>
          <View style={s.subRow}>
            <TouchableOpacity style={s.iconBtnSm} onPress={onBack} accessibilityLabel="Back">
              <ChevronLeft size={22} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>KARMA HAAT</Text>
              <Text style={s.subTitle} numberOfLines={1}>{title}</Text>
            </View>
            {right}
          </View>
        </SafeAreaView>
      </LinearGradient>
    </>
  );
}

export function CartButton({ count, onPress, small }: { count: number; onPress: () => void; small?: boolean }) {
  const s = useStyles();
  return (
    <TouchableOpacity style={small ? s.iconBtnSm : s.iconBtn} onPress={onPress} accessibilityLabel={`Cart, ${items(count)}`}>
      <ShoppingCart size={small ? 20 : 24} color="#fff" />
      {count > 0 && <View style={s.badge}><Text style={s.badgeText}>{count}</Text></View>}
    </TouchableOpacity>
  );
}

export function WalletCard({ b }: { b: Balances }) {
  const s = useStyles();
  return (
    <View style={s.wcard}>
      <View style={s.wtop}>
        <Text style={s.wlab}>You can spend</Text>
        <View style={s.tierPill}><View style={s.tierDot} /><Text style={s.tierText}>{b.tier} · {b.rate}:1</Text></View>
      </View>
      <View style={s.wrow}>
        <View style={{ flex: 1 }}>
          <View style={s.wl}><Recycle size={13} color="rgba(255,255,255,0.7)" /><Text style={s.wlText}>Pickup coins</Text></View>
          <View style={s.wv}><KarmaCoin size={18} /><Text style={s.wvText}>{fmt(b.pickup)}</Text></View>
          <Text style={s.ws}>Always {PICKUP_RATE}:1 · {rs(b.pickup / PICKUP_RATE)}</Text>
        </View>
        <View style={s.wdiv} />
        <View style={{ flex: 1 }}>
          <View style={s.wl}><Gift size={13} color="rgba(255,255,255,0.7)" /><Text style={s.wlText}>Reward coins</Text></View>
          <View style={s.wv}><KarmaCoin size={18} /><Text style={s.wvText}>{fmt(b.reward)}</Text></View>
          <Text style={s.ws}>{b.tier} {b.rate}:1 · {rs(b.reward / b.rate)}</Text>
        </View>
      </View>
    </View>
  );
}

export function Stepper({ qty, onDec, onInc, name, trashAtOne }: { qty: number; onDec: () => void; onInc: () => void; name: string; trashAtOne?: boolean }) {
  const s = useStyles();
  const Dec = qty === 1 && trashAtOne ? Trash2 : Minus;
  return (
    <View style={s.step}>
      <TouchableOpacity style={s.stepBtn} onPress={onDec} accessibilityLabel={`${qty === 1 ? 'Remove' : 'One fewer'} ${name}`}><Dec size={17} color="#fff" /></TouchableOpacity>
      <Text style={s.stepNum}>{qty}</Text>
      <TouchableOpacity style={[s.stepBtn, qty >= MAX_QTY && { opacity: 0.4 }]} onPress={onInc} disabled={qty >= MAX_QTY} accessibilityLabel={`One more ${name}`}><Plus size={17} color="#fff" /></TouchableOpacity>
    </View>
  );
}

export function ProductCard({ p, b, qty, onOpen, onSet, width }: { p: HaatProduct; b: Balances; qty: number; onOpen: () => void; onSet: (n: number) => void; width?: number }) {
  const s = useStyles();
  const tone = useTones()(p.tone);
  const a = useAccent();
  const short = !p.perk && b.pickup >= PICKUP_RATE && p.inr * PICKUP_RATE > b.pickup;
  return (
    <View style={[s.pc, width ? { width } : { flex: 1 }]}>
      <TouchableOpacity onPress={onOpen} activeOpacity={0.85} accessibilityLabel={`${p.name}, open`}>
        <View style={[s.pimg, { backgroundColor: tone.bg }]}>
          <ProductIcon icon={p.icon} size={44} color={tone.fg} />
          <View style={s.eco}><Text style={s.ecoText} numberOfLines={1}>{p.eco}</Text></View>
        </View>
        <View style={s.pb}>
          <Text style={s.pn} numberOfLines={2}>{p.name}</Text>
          {p.perk ? (
            <>
              <View style={s.cv}><KarmaCoin size={16} /><Text style={[s.cvText, { color: a.reward }]}>{fmt(p.reward || 0)}</Text></View>
              <Text style={s.pm}>Reward coins only</Text>
            </>
          ) : (
            <>
              <View style={s.cv}><KarmaCoin size={16} /><Text style={s.cvText}>{fmt(p.inr * PICKUP_RATE)}</Text></View>
              <Text style={s.pm}>or {rs(p.inr)} cash</Text>
            </>
          )}
          {short && (
            <View style={[s.short, { backgroundColor: a.warnBg }]}>
              <KarmaCoin size={13} />
              <Text style={[s.shortText, { color: a.warnFg }]}>{fmt(b.pickup)} + {rs(p.inr - b.pickup / PICKUP_RATE)} cash</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
      <View style={s.addWrap}>
        {p.perk ? (
          <TouchableOpacity style={s.add} onPress={onOpen}><Text style={s.addText}>View</Text></TouchableOpacity>
        ) : qty > 0 ? (
          <Stepper qty={qty} name={p.name} trashAtOne onDec={() => onSet(qty - 1)} onInc={() => onSet(qty + 1)} />
        ) : (
          <TouchableOpacity style={s.add} onPress={() => onSet(1)} accessibilityLabel={`Add ${p.name} to cart`}><Plus size={16} color="#16a34a" /><Text style={s.addText}>Add</Text></TouchableOpacity>
        )}
      </View>
    </View>
  );
}

// Coin slider that works on phones and the website. Values snap to `step`.
export function CoinSlider({ value, max, step, color, label, onChange }: { value: number; max: number; step: number; color: string; label: string; onChange: (v: number) => void }) {
  const s = useStyles();
  const width = useRef(1);
  const latest = useRef({ max, step, onChange });
  latest.current = { max, step, onChange };
  const at = (x: number) => {
    const { max: m, step: st } = latest.current;
    const raw = Math.max(0, Math.min(1, x / width.current)) * m;
    return Math.min(m, Math.round(raw / st) * st);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => latest.current.onChange(at(e.nativeEvent.locationX)),
    onPanResponderMove: (e) => latest.current.onChange(at(e.nativeEvent.locationX)),
  })).current;
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <View
      style={s.slider}
      onLayout={(e: LayoutChangeEvent) => { width.current = Math.max(1, e.nativeEvent.layout.width); }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.max(0, Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? step : -step))))}
      {...pan.panHandlers}
    >
      <View style={s.track} pointerEvents="none">
        <View style={[s.fill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      <View pointerEvents="none" style={[s.thumb, { left: `${pct}%`, borderColor: color }]} />
    </View>
  );
}

export function SplitBar({ parts }: { parts: { value: number; color: string }[] }) {
  const s = useStyles();
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <View style={s.split}>
      {parts.map((p, i) => <View key={i} style={{ width: `${(p.value / total) * 100}%`, backgroundColor: p.color }} />)}
    </View>
  );
}

export function InfoNote({ title, text }: { title: string; text: string }) {
  const s = useStyles();
  const a = useAccent();
  return (
    <View style={[s.info, { backgroundColor: a.infoBg }]}>
      <Info size={22} color={a.infoFg} />
      <View style={{ flex: 1 }}>
        <Text style={[s.infoTitle, { color: a.infoFg }]}>{title}</Text>
        <Text style={s.infoText}>{text}</Text>
      </View>
    </View>
  );
}

export function emailDefect(orderId?: string) {
  openEmail(
    {
      to: SUPPORT_EMAIL,
      subject: orderId ? `Defective item in order ${orderId}` : 'Defective item from Karma Haat',
      body: `Order ID: ${orderId || ''}\nItem:\nWhat is wrong with it:\n\nPhoto attached: yes`,
    },
    () => showAlert('Could not open email', `Please write to ${SUPPORT_EMAIL} with your order ID and a photo of the item attached.`),
  );
}

export const DEFECT_STEPS = [
  'Take a clear photo of the item, and of the box if that is damaged too.',
  `Email us at ${SUPPORT_EMAIL} with your order ID and attach the photo.`,
  'Tell us what is wrong with it. We reply by email and sort it out.',
];

// No returns from the app. A defective, broken or damaged item is reported to us by email with a photo.
export function DamageNote({ orderId }: { orderId?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.damage}>
      <View style={s.damageHead}>
        <PackageX size={20} color={colors.textMuted} />
        <Text style={s.damageTitle} accessibilityRole="header">Got a defective or damaged item?</Text>
      </View>
      <Text style={s.damageText}>Orders cannot be returned from the app. If an item arrives defective, broken or damaged:</Text>
      {DEFECT_STEPS.map((t, i) => (
        <View key={i} style={s.stepRow}>
          <View style={s.stepNumBox}><Text style={s.stepNumText}>{i + 1}</Text></View>
          <Text style={[s.damageText, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
      <TouchableOpacity style={s.damageBtn} onPress={() => emailDefect(orderId)} activeOpacity={0.85} accessibilityLabel="Email us about a defective item">
        <Mail size={16} color={colors.primary} />
        <Text style={s.damageBtnText}>Email us with a photo</Text>
      </TouchableOpacity>
    </View>
  );
}

// Help for one order: email the support desk with the order ID filled in, or call.
export function HelpSheet({ visible, orderId, onClose }: { visible: boolean; orderId: string; onClose: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const email = () => openEmail(
    { to: SUPPORT_EMAIL, subject: `Help with order ${orderId}`, body: `Order ID: ${orderId}\nHow can we help?\n` },
    () => showAlert('Could not open email', `Please write to ${SUPPORT_EMAIL} with your order ID ${orderId}.`),
  );
  const row = (Icon: any, title: string, sub: string, onPress: () => void, label: string) => (
    <TouchableOpacity style={s.helpRow} onPress={onPress} activeOpacity={0.85} accessibilityLabel={label}>
      <View style={s.helpIco}><Icon size={20} color={colors.primary} /></View>
      <View style={{ flex: 1 }}><Text style={s.helpTitle}>{title}</Text><Text style={s.helpSub}>{sub}</Text></View>
    </TouchableOpacity>
  );
  return (
    <BottomSheet visible={visible} title="Need help?" onClose={onClose}>
      <Text style={s.helpSub}>Order #{orderId}. Our support team answers within 48 hours.</Text>
      {row(Mail, 'Email support', `${SUPPORT_EMAIL} · order ID filled in`, email, 'Email support about this order')}
      {SUPPORT_PHONES.map((ph) => row(Phone, `Call ${ph}`, 'Support desk', () => { callPhone(ph, 'support'); }, `Call support ${ph}`))}
      {row(PackageX, 'Defective or damaged item', 'Email us a photo with your order ID', () => { onClose(); emailDefect(orderId); }, 'Report a defective or damaged item')}
    </BottomSheet>
  );
}

// One bottom sheet for every store screen: slides up on phones, a centred box on the website.
export function BottomSheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType={isWeb ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={s.overlayHit} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { paddingBottom: Math.max(20, insets.bottom + 12) }]} accessibilityViewIsModal>
          {!isWeb && <View style={s.grab} />}
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
            <TouchableOpacity style={s.sheetClose} onPress={onClose} accessibilityLabel="Close"><X size={22} color={colors.textMuted} /></TouchableOpacity>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

const trailDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Order timeline, e.g. Placed → Packed → Shipped → Delivered. Each step says in words whether it is done.
export function StatusTrail({ steps }: { steps: TrailStep[] }) {
  const s = useStyles();
  const { colors } = useTheme();
  const current = steps.reduce((n, st, i) => (st.done ? i : n), -1);
  return (
    <View accessibilityRole="list">
      {steps.map((st, i) => {
        const last = i === steps.length - 1;
        const now = i === current;
        const state = st.done ? (now && !last ? 'Now' : 'Done') : 'Next';
        return (
          <View key={`${st.label}${i}`} style={s.trow} accessible accessibilityLabel={`${st.label}, ${state === 'Next' ? 'not yet' : state === 'Now' ? 'current step' : 'done'}${st.done && st.at ? `, ${trailDate(st.at)}` : ''}`}>
            <View style={s.trailCol}>
              <View style={[s.dot, st.done && s.dotDone, now && s.dotNow, st.label === 'Cancelled' && { backgroundColor: colors.danger, borderColor: colors.danger }]}>
                {st.done && (st.label === 'Cancelled' ? <X size={13} color="#fff" /> : <Check size={13} color="#fff" />)}
              </View>
              {!last && <View style={[s.trailLine, steps[i + 1].done && { backgroundColor: colors.primary }]} />}
            </View>
            <View style={[s.trailText, last && { paddingBottom: 0 }]}>
              <Text style={[s.trailLabel, !st.done && { color: colors.textMuted }]}>{st.label}</Text>
              <Text style={s.trailSub}>{st.done ? (st.at ? trailDate(st.at) : 'Done') : 'Not yet'}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// Policy box: unticked by default (PRD 10.4). The links open the policy pages.
export function PolicyCheck({ checked, onChange, onOpenTerms, onOpenPrivacy }: { checked: boolean; onChange: (v: boolean) => void; onOpenTerms: () => void; onOpenPrivacy: () => void }) {
  const s = useStyles();
  return (
    <View style={s.policy}>
      <TouchableOpacity style={s.policyHit} onPress={() => onChange(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel="I agree to the Terms and conditions and the Privacy policy">
        <View style={[s.box, checked && s.boxOn]}>{checked && <Check size={15} color="#fff" />}</View>
      </TouchableOpacity>
      <Text style={s.policyText}>
        I agree to the <Text style={s.policyLink} onPress={onOpenTerms} accessibilityRole="link">Terms and conditions</Text> and the <Text style={s.policyLink} onPress={onOpenPrivacy} accessibilityRole="link">Privacy policy</Text>. Orders cannot be returned from the app.
      </Text>
    </View>
  );
}

export const isWeb = Platform.OS === 'web';

export const useStyles = makeStyles((c) => ({
  subHeader: { paddingBottom: 18, paddingHorizontal: 20 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  eyebrow: { color: '#86efac', fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 2 },
  subTitle: { color: '#fff', fontSize: 22, fontWeight: '900' },
  iconBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  iconBtnSm: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -2, top: -2, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: '#f59e0b', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#1f1300', fontSize: 11.5, fontWeight: '900' },

  wcard: { backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', borderRadius: 24, paddingVertical: 16, paddingHorizontal: 18 },
  wtop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  wlab: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '700' },
  tierPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.12)', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20 },
  tierDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#d97706' },
  tierText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  wrow: { flexDirection: 'row', alignItems: 'stretch' },
  wl: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  wlText: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' },
  wv: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wvText: { color: '#fff', fontSize: 22, fontWeight: '900' },
  ws: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '600', marginTop: 4 },
  wdiv: { width: 1, backgroundColor: 'rgba(255,255,255,0.16)', marginHorizontal: 14 },

  pc: { justifyContent: 'space-between', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 20, overflow: 'hidden', shadowColor: c.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 2 },
  pimg: { height: 110, alignItems: 'center', justifyContent: 'center', borderRadius: 16, marginTop: 8, marginHorizontal: 8 },
  eco: { position: 'absolute', left: 6, top: 6, maxWidth: '90%', paddingVertical: 3, paddingHorizontal: 8, borderRadius: 100, backgroundColor: c.surface },
  ecoText: { fontSize: 10, fontWeight: '800', color: c.primary },
  pb: { padding: 12, paddingBottom: 10, gap: 3 },
  pn: { fontSize: 14, fontWeight: '800', color: c.text, lineHeight: 18, minHeight: 36 },
  cv: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  cvText: { fontSize: 15, fontWeight: '900', color: c.primary },
  pm: { fontSize: 12, fontWeight: '600', color: c.textMuted },
  short: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: 8, paddingVertical: 4, paddingHorizontal: 7, marginTop: 4 },
  shortText: { fontSize: 11.5, fontWeight: '800' },
  addWrap: { paddingHorizontal: 12, paddingBottom: 12 },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 100, borderWidth: 1.5, borderColor: '#16a34a', backgroundColor: c.surface },
  addText: { color: c.primary, fontWeight: '800', fontSize: 13.5 },
  step: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, borderRadius: 100, backgroundColor: '#16a34a' },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 100 },
  stepNum: { color: '#fff', fontWeight: '900', fontSize: 15, minWidth: 18, textAlign: 'center' },

  slider: { height: 36, justifyContent: 'center', ...(Platform.OS === 'web' ? { cursor: 'pointer', userSelect: 'none', touchAction: 'none' } as any : null) },
  track: { height: 8, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden' },
  fill: { height: '100%' },
  thumb: { position: 'absolute', width: 24, height: 24, borderRadius: 12, marginLeft: -12, backgroundColor: '#fff', borderWidth: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.25, shadowRadius: 3, elevation: 3 },

  split: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: c.surfaceAlt },

  info: { flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 },
  infoTitle: { fontSize: 13, fontWeight: '900', marginBottom: 2 },
  infoText: { fontSize: 12.5, fontWeight: '600', color: c.textMuted, lineHeight: 18 },

  damage: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 16, gap: 8 },
  damageHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  damageTitle: { fontSize: 14.5, fontWeight: '900', color: c.text, flex: 1 },
  damageText: { fontSize: 13, fontWeight: '600', color: c.textMuted, lineHeight: 19 },
  damageBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, borderRadius: 100, backgroundColor: c.primarySoft },
  damageBtnText: { color: c.primary, fontWeight: '800', fontSize: 13.5 },
  stepRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNumBox: { width: 22, height: 22, borderRadius: 11, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumText: { fontSize: 12, fontWeight: '900', color: c.primary },

  helpRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  helpIco: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  helpTitle: { fontSize: 14.5, fontWeight: '800', color: c.text },
  helpSub: { fontSize: 12.5, fontWeight: '600', color: c.textMuted, marginTop: 2, lineHeight: 18 },

  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', padding: Platform.OS === 'web' ? 20 : 0 },
  overlayHit: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: Platform.OS === 'web' ? 24 : 0, borderBottomRightRadius: Platform.OS === 'web' ? 24 : 0, paddingHorizontal: 20, paddingTop: 12, width: '100%', maxWidth: 520, gap: 10 },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.borderStrong, marginBottom: 2 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontWeight: '900', color: c.text, flex: 1 },
  sheetClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },

  trow: { flexDirection: 'row', gap: 12 },
  trailCol: { alignItems: 'center', width: 24 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: c.borderStrong, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: c.primary, borderColor: c.primary },
  dotNow: { shadowColor: '#16a34a', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 6, elevation: 3 },
  trailLine: { width: 2, flex: 1, minHeight: 18, backgroundColor: c.border, marginVertical: 2 },
  trailText: { flex: 1, paddingBottom: 16 },
  trailLabel: { fontSize: 14.5, fontWeight: '800', color: c.text },
  trailSub: { fontSize: 12, fontWeight: '600', color: c.textMuted, marginTop: 2 },

  policy: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  policyHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10, marginTop: -10 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: c.borderStrong, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  policyText: { flex: 1, fontSize: 13, fontWeight: '600', color: c.textMuted, lineHeight: 19 },
  policyLink: { color: c.primary, fontWeight: '800', textDecorationLine: 'underline' },
}));
