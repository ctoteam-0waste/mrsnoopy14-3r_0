import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MapPin, ChevronRight, Wallet, Receipt, Recycle, Gift, Banknote, Check, Store, Truck, CircleAlert } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { DELIVERY_CHARGE, Fulfil, Line, OrderDraft, PinCheck, haatDelivery, haatPayment, isSoldOut, linesCount, linesTotal, maxPickup, maxReward, maxQty, payBreakdown, pinFromText, productById, shipsSomething, validPin } from '../services/haat';
import { completeOrder } from './HaatPaymentScreen';
import { haatTrack } from '../utils/haatTrack';
import { addressService, SavedAddress } from '../services/address';
import { useHaatCart } from '../utils/haatCart';
import { showAlert } from '../utils/alert';
import { PICKUP_RATE } from '../utils/streakTiers';
import { BottomSheet, CoinSlider, CoinStepper, HaatHeader, PolicyCheck, ProductIcon, SplitBar, fmt, items, rs, useAccent, useHaatWallet, useTones } from '../components/haat/HaatUI';

type Preset = 'both' | 'coins' | 'cash' | '';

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
  const buyQty = Math.max(1, Math.min(maxQty(productById(buyId || '')), Number(route?.params?.qty) || 1));
  const now: Line | null = useMemo(() => (buyId && productById(buyId) && !productById(buyId)?.perk ? { id: buyId, qty: buyQty } : null), [buyId, buyQty]);
  const lines = (now ? [now] : cart).filter((l) => productById(l.id));
  const itemsTotal = linesTotal(lines);
  const ships = shipsSomething(lines);
  const [fulfil, setFulfil] = useState<Fulfil>('deliver');
  const [pinText, setPinText] = useState('');
  const [pin, setPin] = useState<PinCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [pinFailed, setPinFailed] = useState(false);
  const delivering = ships && fulfil === 'deliver';
  const charge = delivering && pin?.served ? pin.charge : 0;
  const total = itemsTotal + charge;

  const [useP, setUseP] = useState(true);
  const [useR, setUseR] = useState(false);
  const [p, setP] = useState(0);
  const [r, setR] = useState(0);
  const [pre, setPre] = useState<Preset>('both');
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

  const checkPin = useCallback(async (code: string) => {
    if (!validPin(code)) { setPin({ pin: code, served: false, charge: 0 }); return; }
    setChecking(true);
    try {
      const res = await haatDelivery.check(code);
      setPin(res);
      setPinFailed(!res.served);
      if (!res.served) setFulfil('collect');
    } catch {
      setPin(null);
      showAlert('Could not check the PIN code', 'Please try again.');
    } finally {
      setChecking(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (!ships) return;
    addressService.list().then((list) => {
      setAddresses(list);
      setAddrId((cur) => (cur && list.some((x) => x._id === cur) ? cur : (list.find((x) => x.isDefault) || list[0])?._id || null));
    }).catch(() => {});
  }, [ships]));

  const preset = useCallback((k: Preset, user?: boolean) => {
    setPre(k);
    if (user) haatTrack.paymentMethod(k === 'both' ? 'both' : k === 'coins' ? 'coins' : 'money');
    const up = k === 'both' || k === 'coins';
    const ur = k === 'coins';
    const np = up ? maxPickup(total, 0, b) : 0;
    const nr = ur ? maxReward(total, np, b) : 0;
    setUseP(up); setUseR(ur); setP(np); setR(nr);
  }, [total, b]);

  // Start with "Both" (pickup coins first, the rest in money) once the balances are in. When the total changes
  // (delivery or collection, PIN check), keep the shopper's choice: re-apply it, or fit their own amounts to the new total.
  const preRef = useRef<Preset>('both');
  preRef.current = pre;
  useEffect(() => {
    if (!loaded) return;
    const k = preRef.current;
    if (k) { preset(k); return; }
    const np = Math.min(p, maxPickup(total, 0, b));
    setP(np);
    setR(Math.min(r, maxReward(total, np, b)));
  }, [loaded, total]); // eslint-disable-line react-hooks/exhaustive-deps

  const mp = maxPickup(total, r, b);
  const mr = maxReward(total, p, b);
  const { pv, rv, cash } = useMemo(() => payBreakdown(total, p, r, b.rate), [total, p, r, b.rate]);
  const address = addresses.find((x) => x._id === addrId) || null;
  const coinValue = Math.floor(b.pickup / PICKUP_RATE) + Math.floor(b.reward / b.rate);
  const short = Math.max(0, total - coinValue);

  // The PIN code comes from the chosen address when it has one; otherwise the shopper types it.
  useEffect(() => {
    if (!ships || !address) return;
    const code = pinFromText(addrLine(address));
    setPinText(code);
    if (code) checkPin(code); else setPin(null);
  }, [ships, address?._id]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (delivering && !address) {
      showAlert('Add a delivery address', 'Add an address in Profile > Saved addresses, or pick collection from our office.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open profile', onPress: () => navigation.navigate('Profile') },
      ]);
      return;
    }
    if (delivering && !pin?.served) {
      showAlert('Check your PIN code', 'Enter the PIN code of your address to see if we deliver there, or pick collection from our office.');
      return;
    }
    const draft: OrderDraft = {
      lines,
      pickupCoins: p,
      rewardCoins: r,
      cash,
      cashMethod: cash ? method : undefined,
      fulfil: ships ? fulfil : undefined,
      deliveryCharge: charge,
      address: delivering && address ? addrLine(address) : undefined,
    };
    if (cash > 0) {
      haatPayment.start(draft, !now);
      navigation.navigate('HaatPay');
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    let placed = false;
    try {
      await completeOrder(draft, !now, navigation);
      placed = true;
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
            <CoinStepper value={used} max={max} step={step} label={name.toLowerCase()} onChange={k === 'p' ? setPickup : setReward} />
            <View style={s.use}>
              <Text style={s.useText}>Using <Text style={s.useB}>{fmt(used)}</Text> coins · <Text style={s.useB}>{rs(val)}</Text></Text>
              <TouchableOpacity onPress={() => (k === 'p' ? setPickup(mp) : setReward(mr))} style={s.max}><Text style={s.maxText}>Use max</Text></TouchableOpacity>
            </View>
          </>
        )}
      </View>
    );
  };

  const notServed = !!pin && !pin.served && validPin(pin.pin);
  const option = (k: Fulfil, title: string, sub: string, price: string, Icon: any, off?: boolean) => (
    <TouchableOpacity
      style={[s.opt, fulfil === k && s.optOn, off && s.optOff]}
      onPress={() => { if (!off) setFulfil(k); }}
      disabled={off}
      activeOpacity={0.85}
      accessibilityRole="radio"
      accessibilityState={{ selected: fulfil === k, disabled: !!off }}
      accessibilityLabel={`${title}, ${price}`}
    >
      <View style={[s.tico, { backgroundColor: tones('g').bg }]}><Icon size={20} color={tones('g').fg} /></View>
      <View style={{ flex: 1 }}><Text style={s.txTitle}>{title}</Text><Text style={s.txSub}>{sub}</Text></View>
      <Text style={[s.optPrice, price === 'Free' && { color: colors.primary }]}>{price}</Text>
    </TouchableOpacity>
  );

  const addrCard = !ships ? null : (
    <View style={s.card}>
      <View style={s.chead}><Text style={s.cheadText}>How you get it</Text></View>
      {option('collect', 'Collect from our office', 'We message you the address and hours when it is ready. Bring your order ID.', 'Free', Store)}
      {option('deliver', 'Home delivery', notServed ? `We do not deliver to ${pin!.pin} yet` : `${rs(DELIVERY_CHARGE)}, anywhere in India`, notServed ? 'Not available' : pin?.served ? (pin.charge ? rs(pin.charge) : 'Free') : 'Check PIN', Truck, notServed)}
      {(fulfil === 'deliver' || pinFailed) && (
        <>
          <TouchableOpacity style={s.tx} onPress={() => (addresses.length ? setAddrOpen(true) : place())} activeOpacity={0.85} accessibilityLabel="Delivery address">
            <View style={[s.tico, { backgroundColor: tones('g').bg }]}><MapPin size={20} color={tones('g').fg} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.txTitle}>{address ? `Deliver to · ${address.label}` : 'Add a delivery address'}</Text>
              <Text style={s.txSub} numberOfLines={2}>{address ? addrLine(address) : 'Needed to ship your order'}</Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </TouchableOpacity>
          <View style={s.pinRow}>
            <TextInput
              style={s.pinInput}
              value={pinText}
              onChangeText={(v) => { setPinText(v.replace(/[^0-9]/g, '').slice(0, 6)); setPin(null); }}
              onSubmitEditing={() => checkPin(pinText)}
              placeholder="PIN code"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              maxLength={6}
              returnKeyType="done"
              accessibilityLabel="Delivery PIN code"
            />
            <TouchableOpacity style={[s.pinBtn, (checking || pinText.length !== 6) && { opacity: 0.5 }]} onPress={() => checkPin(pinText)} disabled={checking || pinText.length !== 6} accessibilityLabel="Check PIN code">
              <Text style={s.pinBtnText}>{checking ? 'Checking' : 'Check'}</Text>
            </TouchableOpacity>
          </View>
          {pin?.served && <Text style={[s.pinMsg, { color: colors.primary }]}>We deliver to {pin.pin}. Delivery costs {rs(pin.charge)}.</Text>}
          {!!pin && !pin.served && <Text style={[s.pinMsg, { color: colors.danger }]}>{validPin(pin.pin) ? `We do not deliver to ${pin.pin} yet. Pick collection from our office.` : 'Enter a 6-digit PIN code.'}</Text>}
        </>
      )}
    </View>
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
        {([['coins', 'Coins'], ['cash', 'Money'], ['both', 'Both']] as [Preset, string][]).map(([k, l]) => (
          <TouchableOpacity key={k} style={[s.pre, pre === k && s.preOn]} onPress={() => preset(k, true)} accessibilityState={{ selected: pre === k }}>
            <Text style={[s.preText, pre === k && s.preTextOn]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {pre === 'coins' && short > 0 && (
        <View style={[s.short, { backgroundColor: a.warnBg }]}>
          <CircleAlert size={20} color={a.warnFg} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[s.shortTitle, { color: a.warnFg }]}>Not enough coins</Text>
            <Text style={s.ledSub}>Your coins cover {rs(coinValue)}. You need coins worth {rs(short)} more ({fmt(short * PICKUP_RATE)} pickup coins). Pay the rest in money, or book a pickup to earn more.</Text>
            <View style={s.shortBtns}>
              <TouchableOpacity style={s.shortBtn} onPress={() => preset('both', true)}><Text style={s.lnkText}>Pay the rest in money</Text></TouchableOpacity>
              <TouchableOpacity style={s.shortBtn} onPress={() => navigation.navigate('SchedulePickup')}><Text style={s.lnkText}>Book a pickup</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      )}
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
      <View style={s.srow}><Text style={s.srowL}>{items(linesCount(lines))}</Text><Text style={s.srowR}>{rs(itemsTotal)}</Text></View>
      <View style={s.srow}>
        <Text style={s.srowL}>{!ships ? 'Delivery' : fulfil === 'collect' ? 'Collection from our office' : 'Home delivery'}</Text>
        <Text style={[s.srowR, !charge && { color: colors.primary }]}>{!ships ? 'None' : charge ? rs(charge) : delivering && !pin?.served ? 'Check PIN' : 'Free'}</Text>
      </View>
      <View style={s.srow}><Text style={[s.srowL, { color: colors.text, fontWeight: '800' }]}>Total</Text><Text style={s.srowR}>{rs(total)}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Pickup coins</Text><Text style={s.srowR}>−{rs(pv)}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Reward coins</Text><Text style={s.srowR}>−{rs(rv)}</Text></View>
      <View style={s.cfoot}><Text style={s.cfootL}>To pay in cash</Text><Text style={s.cfootR}>{rs(cash)}</Text></View>
    </View>
  );

  const blocked = placing || !agreed || !lines.length || (pre === 'coins' && short > 0);
  const payBtn = (
    <>
      <PolicyCheck
        checked={agreed}
        onChange={setAgreed}
        onOpenTerms={() => navigation.navigate('Legal', { type: 'terms' })}
        onOpenPrivacy={() => navigation.navigate('Legal', { type: 'privacy' })}
      />
      <TouchableOpacity style={[s.go, blocked && { opacity: 0.5 }]} onPress={place} disabled={blocked} activeOpacity={0.85} accessibilityState={{ disabled: blocked }}>
        <Text style={s.goText}>{placing ? 'Placing order' : cash ? `Continue to pay ${rs(cash)}` : 'Place order'}</Text>
      </TouchableOpacity>
      <Text style={s.fnote}>{pre === 'coins' && short > 0 ? 'Not enough coins. Pick Money or Both.' : agreed ? `Left after this: ${fmt(b.pickup - p)} pickup · ${fmt(b.reward - r)} reward coins` : 'Tick the box above to place the order'}</Text>
    </>
  );

  const note = <Text style={s.note}>Coins leave your wallet only when the order is placed. Money is paid on the next screen by UPI or card. If the payment fails, no order is placed.</Text>;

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
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface },
  optOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  optOff: { opacity: 0.5 },
  optPrice: { fontSize: 13.5, fontWeight: '900', color: c.text },
  pinRow: { flexDirection: 'row', gap: 8 },
  pinInput: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, color: c.text, fontSize: 15, fontWeight: '700', paddingHorizontal: 14, letterSpacing: 2 },
  pinBtn: { minHeight: 46, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  pinBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  pinMsg: { fontSize: 12.5, fontWeight: '700' },
  short: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 16 },
  shortTitle: { fontSize: 14, fontWeight: '900' },
  shortBtns: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  shortBtn: { minHeight: 36, justifyContent: 'center' },
  addrOpt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  addrOptOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
}));
