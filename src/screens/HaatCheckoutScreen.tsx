import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MapPin, ChevronRight, Wallet, Receipt, Recycle, Gift, Banknote, Check } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { Line, haatOrders, isSoldOut, linesCount, linesTotal, maxPickup, maxReward, payBreakdown, productById, shipsSomething } from '../services/haat';
import { haatTrack } from '../utils/haatTrack';
import { addressService, SavedAddress } from '../services/address';
import { haatCart, useHaatCart } from '../utils/haatCart';
import { showAlert } from '../utils/alert';
import { PICKUP_RATE } from '../utils/streakTiers';
import { BottomSheet, CoinSlider, HaatHeader, PolicyCheck, ProductIcon, SplitBar, fmt, items, rs, useAccent, useHaatWallet, useTones } from '../components/haat/HaatUI';

type Preset = 'pickup' | 'coins' | 'cash' | '';

const addrLine = (a: SavedAddress) => [a.houseNo, a.apartment, a.fullAddress].filter(Boolean).join(', ');

export function HaatCheckoutScreen({ navigation, route }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const tones = useTones();
  const a = useAccent();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  const web = Platform.OS === 'web';
  const cart = useHaatCart();
  const { balances: b, loaded } = useHaatWallet();
  const buyId: string | undefined = route?.params?.buy;
  const buyQty = Math.max(1, Math.min(9, Number(route?.params?.qty) || 1));
  const now: Line | null = useMemo(() => (buyId && productById(buyId) && !productById(buyId)?.perk ? { id: buyId, qty: buyQty } : null), [buyId, buyQty]);
  const lines = (now ? [now] : cart).filter((l) => productById(l.id));
  const total = linesTotal(lines);
  const ships = shipsSomething(lines);

  const [useP, setUseP] = useState(true);
  const [useR, setUseR] = useState(false);
  const [p, setP] = useState(0);
  const [r, setR] = useState(0);
  const [pre, setPre] = useState<Preset>('pickup');
  const [method, setMethod] = useState<'upi' | 'card'>('upi');
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addrId, setAddrId] = useState<string | null>(null);
  const [addrOpen, setAddrOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const placingRef = useRef(false);
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HaatCart'));

  useFocusEffect(useCallback(() => { haatTrack.screen('checkout'); }, []));
  useEffect(() => { if (now) haatTrack.checkoutStarted(now.qty, linesTotal([now])); }, [now]);

  useFocusEffect(useCallback(() => {
    if (!ships) return;
    addressService.list().then((list) => {
      setAddresses(list);
      setAddrId((cur) => (cur && list.some((x) => x._id === cur) ? cur : (list.find((x) => x.isDefault) || list[0])?._id || null));
    }).catch(() => {});
  }, [ships]));

  const preset = useCallback((k: Preset, user?: boolean) => {
    setPre(k);
    if (user) haatTrack.paymentMethod(k === 'pickup' ? 'pickup_first' : k === 'coins' ? 'all_coins' : 'cash_only');
    const up = k === 'pickup' || k === 'coins';
    const ur = k === 'coins';
    const np = up ? maxPickup(total, 0, b) : 0;
    const nr = ur ? maxReward(total, np, b) : 0;
    setUseP(up); setUseR(ur); setP(np); setR(nr);
  }, [total, b]);

  // Start with "Pickup coins first" once the balances are in, and again if the total changes.
  useEffect(() => { if (loaded) preset('pickup'); }, [loaded, total]); // eslint-disable-line react-hooks/exhaustive-deps

  const mp = maxPickup(total, r, b);
  const mr = maxReward(total, p, b);
  const { pv, rv, cash } = useMemo(() => payBreakdown(total, p, r, b.rate), [total, p, r, b.rate]);
  const address = addresses.find((x) => x._id === addrId) || null;

  const setPickup = (v: number) => { setPre(''); setP(v); setR((cur) => Math.min(cur, maxReward(total, v, b))); };
  const setReward = (v: number) => { setPre(''); setR(v); setP((cur) => Math.min(cur, maxPickup(total, v, b))); };
  const toggle = (k: 'p' | 'r') => {
    setPre('');
    if (k === 'p') { const on = !useP; setUseP(on); setPickup(on ? maxPickup(total, r, b) : 0); }
    else { const on = !useR; setUseR(on); setReward(on ? maxReward(total, p, b) : 0); }
  };

  const place = async () => {
    if (placingRef.current || !agreed || !lines.length) return;
    if (lines.some((l) => isSoldOut(productById(l.id)))) {
      showAlert('An item is sold out', 'Remove the sold out item from your cart, then place the order.');
      return;
    }
    if (ships && !address) {
      showAlert('Add a delivery address', 'Add an address in Profile > Saved addresses, then come back to place the order.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open profile', onPress: () => navigation.navigate('Profile') },
      ]);
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    let placed = false;
    try {
      const order = await haatOrders.place({
        lines,
        pickupCoins: p,
        rewardCoins: r,
        cash,
        cashMethod: cash ? method : undefined,
        address: ships && address ? addrLine(address) : undefined,
      });
      placed = true;
      haatTrack.orderPlaced(linesCount(lines), total, cash ? (p || r ? 'coins_and_' + method : method) : 'coins');
      if (!now) haatCart.clear();
      navigation.reset({ index: 1, routes: [{ name: 'App', params: { screen: 'Store' } }, { name: 'HaatOrders', params: { placed: order.id } }] });
    } catch {
      showAlert('Could not place the order', 'Please try again.');
    } finally {
      // After a placed order the screen goes away; keep the guard on so a second tap does nothing.
      if (!placed) placingRef.current = false;
      setPlacing(false);
    }
  };

  const ledger = (k: 'p' | 'r', on: boolean, name: string, sub: string, used: number, max: number, step: number, val: number, tone: 'g' | 'p', Icon: any, color: string) => {
    const t = tones(tone);
    return (
      <View style={[s.led, on && s.ledOn]}>
        <TouchableOpacity style={s.ledb} onPress={() => toggle(k)} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={name}>
          <View style={[s.lico, { backgroundColor: t.bg }]}><Icon size={22} color={t.fg} /></View>
          <View style={{ flex: 1 }}><Text style={s.ledName}>{name}</Text><Text style={s.ledSub}>{sub}</Text></View>
          <View style={[s.sw, on && s.swOn]}><View style={[s.swKnob, on && s.swKnobOn]} /></View>
        </TouchableOpacity>
        {on && (
          <>
            <CoinSlider value={used} max={max} step={step} color={color} label={`${name} to use`} onChange={k === 'p' ? setPickup : setReward} />
            <View style={s.use}>
              <Text style={s.useText}>Using <Text style={s.useB}>{fmt(used)}</Text> coins · <Text style={s.useB}>{rs(val)}</Text></Text>
              <TouchableOpacity onPress={() => (k === 'p' ? setPickup(mp) : setReward(mr))} style={s.max}><Text style={s.maxText}>Use max</Text></TouchableOpacity>
            </View>
          </>
        )}
      </View>
    );
  };

  const addrCard = !ships ? null : (
    <TouchableOpacity style={s.tx} onPress={() => (addresses.length ? setAddrOpen(true) : place())} activeOpacity={0.85} accessibilityLabel="Delivery address">
      <View style={[s.tico, { backgroundColor: tones('g').bg }]}><MapPin size={20} color={tones('g').fg} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.txTitle}>{address ? `Deliver to · ${address.label}` : 'Add a delivery address'}</Text>
        <Text style={s.txSub} numberOfLines={2}>{address ? addrLine(address) : 'Needed to ship your order'}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );

  const itemCard = (
    <View style={s.card}>
      <View style={s.chead}>
        <Text style={s.cheadText}>{now ? 'Your item' : 'Your items'}</Text>
        {!now && <TouchableOpacity onPress={() => navigation.navigate('HaatCart')}><Text style={s.lnkText}>Edit cart</Text></TouchableOpacity>}
      </View>
      {lines.map((l) => {
        const x = productById(l.id)!;
        const t = tones(x.tone);
        return (
          <View key={l.id} style={s.mini}>
            <View style={[s.miniBox, { backgroundColor: t.bg }]}><ProductIcon icon={x.icon} size={20} color={t.fg} /></View>
            <View style={{ flex: 1 }}><Text style={s.miniName}>{x.name}</Text><Text style={s.miniSub}>Qty {l.qty}</Text></View>
            <Text style={s.miniPrice}>{rs(x.inr * l.qty)}</Text>
          </View>
        );
      })}
    </View>
  );

  const payCard = (
    <View style={s.card}>
      <View style={s.chead}><Text style={s.cheadText}>Pay with</Text><Wallet size={18} color={colors.textMuted} /></View>
      <View style={s.presets}>
        {([['pickup', 'Pickup coins first'], ['coins', 'All coins'], ['cash', 'Cash only']] as [Preset, string][]).map(([k, l]) => (
          <TouchableOpacity key={k} style={[s.pre, pre === k && s.preOn]} onPress={() => preset(k, true)} accessibilityState={{ selected: pre === k }}>
            <Text style={[s.preText, pre === k && s.preTextOn]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {ledger('p', useP, 'Pickup coins', `${fmt(b.pickup)} available · always ${PICKUP_RATE}:1`, p, mp, PICKUP_RATE, pv, 'g', Recycle, colors.primary)}
      {ledger('r', useR, 'Reward coins', `${fmt(b.reward)} available · ${b.tier} ${b.rate}:1`, r, mr, b.rate, rv, 'p', Gift, a.reward)}
      <View style={s.led}>
        <View style={s.cashRow}>
          <View style={s.cashL}><Banknote size={20} color={colors.text} /><Text style={s.cashText}>Rest in cash</Text></View>
          <Text style={s.cashText}>{rs(cash)}</Text>
        </View>
        {cash > 0 ? (
          <View style={s.meth}>
            {(['upi', 'card'] as const).map((m) => (
              <TouchableOpacity key={m} style={[s.m, method === m && s.mOn]} onPress={() => { setMethod(m); haatTrack.paymentMethod(m); }} accessibilityState={{ selected: method === m }}>
                <Text style={[s.mText, method === m && s.mTextOn]}>{m === 'upi' ? 'UPI' : 'Card'}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <Text style={s.ledSub}>Coins cover the full price. Nothing to pay in cash.</Text>
        )}
      </View>
    </View>
  );

  const sumCard = (
    <View style={s.card}>
      <View style={s.chead}><Text style={s.cheadText}>Price details</Text><Receipt size={18} color={colors.textMuted} /></View>
      <SplitBar parts={[{ value: pv, color: colors.primary }, { value: rv, color: a.reward }, { value: cash, color: a.cash }]} />
      <View style={s.legend}>
        {[['Pickup coins', colors.primary], ['Reward coins', a.reward], ['Cash', a.cash]].map(([l, col]) => (
          <View key={l} style={s.legendItem}><View style={[s.legendDot, { backgroundColor: col }]} /><Text style={s.legendText}>{l}</Text></View>
        ))}
      </View>
      <View style={s.srow}><Text style={s.srowL}>{items(linesCount(lines))}</Text><Text style={s.srowR}>{rs(total)}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Delivery</Text><Text style={[s.srowR, { color: colors.primary }]}>{ships ? 'Free' : 'None'}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Pickup coins</Text><Text style={s.srowR}>−{rs(pv)}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Reward coins</Text><Text style={s.srowR}>−{rs(rv)}</Text></View>
      <View style={s.cfoot}><Text style={s.cfootL}>To pay in cash</Text><Text style={s.cfootR}>{rs(cash)}</Text></View>
    </View>
  );

  const blocked = placing || !agreed || !lines.length;
  const payBtn = (
    <>
      <PolicyCheck
        checked={agreed}
        onChange={setAgreed}
        onOpenTerms={() => navigation.navigate('Legal', { type: 'terms' })}
        onOpenPrivacy={() => navigation.navigate('Legal', { type: 'privacy' })}
      />
      <TouchableOpacity style={[s.go, blocked && { opacity: 0.5 }]} onPress={place} disabled={blocked} activeOpacity={0.85} accessibilityState={{ disabled: blocked }}>
        <Text style={s.goText}>{placing ? 'Placing order' : cash ? `Pay ${rs(cash)} and place order` : 'Place order'}</Text>
      </TouchableOpacity>
      <Text style={s.fnote}>{agreed ? `Left after this: ${fmt(b.pickup - p)} pickup · ${fmt(b.reward - r)} reward coins` : 'Tick the box above to place the order'}</Text>
    </>
  );

  const note = <Text style={s.note}>Coins leave your wallet when you place the order. Cash is paid on the next screen by UPI or card.</Text>;

  return (
    <View style={s.root}>
      <HaatHeader title="Checkout" onBack={back} />
      <ScrollView contentContainerStyle={[s.body, wide && s.bodyWide]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {!lines.length ? (
          <View style={s.emptyBox}>
            <Text style={s.emptyText}>Nothing to check out. Your cart is empty.</Text>
            <TouchableOpacity style={[s.go, { flex: 0, paddingHorizontal: 28 }]} onPress={() => navigation.navigate('App', { screen: 'Store' })}><Text style={s.goText}>Browse the store</Text></TouchableOpacity>
          </View>
        ) : wide ? (
          <View style={s.wtwo}>
            <View style={{ flex: 1, gap: 14 }}>{addrCard}{itemCard}{sumCard}</View>
            <View style={{ flex: 1, gap: 14 }}>{payCard}{payBtn}{note}</View>
          </View>
        ) : (
          <>{addrCard}{itemCard}{payCard}{sumCard}{note}</>
        )}
        {web && <View style={{ marginTop: 24, marginHorizontal: -20 }}><WebFooter /></View>}
      </ScrollView>
      {!wide && lines.length > 0 && <View style={[s.foot, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>{payBtn}</View>}

      <BottomSheet visible={addrOpen} title="Deliver to" onClose={() => setAddrOpen(false)}>
        {addresses.map((x) => (
          <TouchableOpacity key={x._id} style={[s.addrOpt, x._id === addrId && s.addrOptOn]} onPress={() => { setAddrId(x._id); setAddrOpen(false); }} accessibilityState={{ selected: x._id === addrId }}>
            <View style={{ flex: 1 }}><Text style={s.txTitle}>{x.label}</Text><Text style={s.txSub} numberOfLines={2}>{addrLine(x)}</Text></View>
            {x._id === addrId && <Check size={20} color={colors.primary} />}
          </TouchableOpacity>
        ))}
        <TouchableOpacity onPress={() => { setAddrOpen(false); navigation.navigate('Profile'); }} style={s.lnk}>
          <Text style={s.lnkText}>Add or edit addresses in Profile</Text>
        </TouchableOpacity>
      </BottomSheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  body: { padding: 20, gap: 14, paddingBottom: 32 },
  bodyWide: { maxWidth: 1100, width: '100%', alignSelf: 'center' },
  wtwo: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 24, padding: 18, gap: 12 },
  chead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 12 },
  cheadText: { fontSize: 15, fontWeight: '800', color: c.text },
  tx: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 16 },
  tico: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontSize: 14.5, fontWeight: '800', color: c.text },
  txSub: { fontSize: 12.5, fontWeight: '600', color: c.textMuted, marginTop: 2 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  miniBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  miniName: { fontSize: 13.5, fontWeight: '700', color: c.text },
  miniSub: { fontSize: 12, fontWeight: '600', color: c.textMuted },
  miniPrice: { fontSize: 13.5, fontWeight: '800', color: c.text },
  presets: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  pre: { borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, borderRadius: 100, paddingHorizontal: 12, minHeight: 38, justifyContent: 'center' },
  preOn: { backgroundColor: c.primary, borderColor: c.primary },
  preText: { fontSize: 12, fontWeight: '800', color: c.text },
  preTextOn: { color: c.onPrimary },
  led: { gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt },
  ledOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  ledb: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
  lico: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  ledName: { fontSize: 14.5, fontWeight: '800', color: c.text },
  ledSub: { fontSize: 12, fontWeight: '600', color: c.textMuted, marginTop: 2 },
  sw: { width: 44, height: 26, borderRadius: 13, backgroundColor: c.borderStrong, justifyContent: 'center' },
  swOn: { backgroundColor: '#16a34a' },
  swKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', marginLeft: 3 },
  swKnobOn: { marginLeft: 21 },
  use: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  useText: { fontSize: 12.5, fontWeight: '600', color: c.textMuted },
  useB: { color: c.text, fontWeight: '900' },
  max: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 4 },
  maxText: { color: c.primary, fontWeight: '900', fontSize: 13 },
  cashRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cashL: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cashText: { fontSize: 15, fontWeight: '900', color: c.text },
  meth: { flexDirection: 'row', gap: 8 },
  m: { flex: 1, minHeight: 44, borderRadius: 100, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  mOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  mText: { fontWeight: '800', fontSize: 13, color: c.text },
  mTextOn: { color: c.primary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 11.5, fontWeight: '600', color: c.textMuted },
  srow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  srowL: { fontSize: 13.5, fontWeight: '600', color: c.textMuted },
  srowR: { fontSize: 13.5, fontWeight: '800', color: c.text },
  cfoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.surfaceAlt, padding: 14, borderRadius: 16 },
  cfootL: { fontSize: 14, fontWeight: '700', color: c.text },
  cfootR: { fontSize: 16, fontWeight: '900', color: c.primary },
  note: { fontSize: 12.5, fontWeight: '700', color: c.textMuted, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, lineHeight: 18, overflow: 'hidden' },
  foot: { backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12, paddingHorizontal: 20, gap: 6 },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 16, backgroundColor: '#16a34a', paddingHorizontal: 10 },
  goText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  fnote: { textAlign: 'center', fontSize: 12, fontWeight: '600', color: c.textMuted },
  lnk: { minHeight: 40, justifyContent: 'center' },
  lnkText: { color: c.primary, fontWeight: '800', fontSize: 13.5 },
  emptyBox: { alignItems: 'center', gap: 14, paddingTop: 40 },
  emptyText: { fontSize: 14, fontWeight: '700', color: c.textMuted },
  addrOpt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  addrOptOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
}));
