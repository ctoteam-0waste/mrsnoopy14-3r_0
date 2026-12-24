import React, { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, Text, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Minus, Plus, Wallet, Gift, ShoppingCart, PackageX, Truck, ShieldCheck, Info } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { DELIVERY_CHARGE, maxQty, productById, linesCount, isSoldOut, stockTag, arrivalWindow } from '../services/haat';
import { haatTrack, messageSource } from '../utils/haatTrack';
import { streakService } from '../services/streak';
import { haatCart, useHaatCart } from '../utils/haatCart';
import { showAlert } from '../utils/alert';
import { PICKUP_RATE, STREAK_FREEZE_COST } from '../utils/streakTiers';
import { CartButton, HaatHeader, ProductGallery, fmt, rs, useAccent, useHaatWallet, useTones } from '../components/haat/HaatUI';

export function HaatProductScreen({ navigation, route }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const tones = useTones();
  const a = useAccent();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  const web = Platform.OS === 'web';
  const cart = useHaatCart();
  const { balances: b, subscriber, reload } = useHaatWallet();
  const p = productById(route?.params?.id);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('App', { screen: 'Store' }));
  const pid: string | undefined = route?.params?.id;
  useFocusEffect(useCallback(() => { haatTrack.screen('product'); if (pid && productById(pid)) haatTrack.productViewed(pid); }, [pid]));
  const src = messageSource(route?.params?.src);
  useEffect(() => { if (src) haatTrack.messageOpened(src, 'product'); }, [src]);

  if (!p) {
    return (
      <View style={s.root}>
        <HaatHeader title="Product" onBack={back} />
        <View style={s.missing}><Text style={s.missingText}>This product is no longer in the store.</Text></View>
      </View>
    );
  }

  const tone = tones(p.tone);
  const inCart = cart.find((l) => l.id === p.id)?.qty || 0;
  const T = p.inr * qty;
  const pc = Math.min(b.pickup / PICKUP_RATE, T);
  const rc = Math.min(Math.floor(b.reward / b.rate), T);
  const most = maxQty(p);
  const atMax = inCart >= most;
  const sold = isSoldOut(p);
  const tag = stockTag(p);
  const ships = !p.perk && !p.donate;

  const addToCart = () => { haatCart.set(p.id, inCart + qty); haatTrack.addToCart(p.id, qty, 'product'); setQty(1); };
  const buyNow = () => navigation.navigate('HaatCheckout', { buy: p.id, qty });
  const getPerk = () => {
    const cost = p.reward || STREAK_FREEZE_COST;
    if (b.reward < cost) {
      showAlert('Not enough reward coins', `${p.name} costs ${fmt(cost)} reward coins. You have ${fmt(b.reward)}, so you need ${fmt(cost - b.reward)} more.`);
      return;
    }
    showAlert(`Get ${p.name.toLowerCase()}?`, `This uses ${fmt(cost)} reward coins.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: `Use ${fmt(cost)} coins`,
        onPress: async () => {
          setBusy(true);
          try {
            await streakService.purchaseFreeze();
            showAlert('Streak saved!', 'Your reward streak is protected. Keep it going today with a quiz, a pickup or a referral.');
            reload();
          } catch (e: any) {
            showAlert('Could not freeze streak', e?.response?.data?.message || 'Please try again.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const meter = (label: string, right: string, pct: number, color: string) => (
    <View style={s.way}>
      <View style={s.wayL}><Text style={s.wayText}>{label}</Text><Text style={s.wayText}>{right}</Text></View>
      <View style={s.meter}><View style={[s.meterFill, { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color }]} /></View>
    </View>
  );

  const info = (
    <View style={{ gap: 14 }}>
      <View style={s.tags}>
        {!!tag && <Text style={[s.tag, sold ? s.tagSold : tag !== 'In stock' ? s.tagLow : null]}>{tag}</Text>}
        <Text style={s.tag}>{p.eco}</Text>
      </View>
      <Text style={s.pname}>{p.name}</Text>
      <View style={s.price}>
        {p.perk ? (
          <Text style={[s.priceMain, { color: a.reward }]}>{fmt(p.reward || 0)} reward coins</Text>
        ) : (
          <>
            <Text style={s.priceMain}>{rs(p.inr)}</Text>
            {!!p.mrp && <Text style={s.mrp}>{rs(p.mrp)}</Text>}
            {!!p.mrp && <Text style={s.off}>{Math.round((1 - p.inr / p.mrp) * 100)}% off</Text>}
          </>
        )}
      </View>
      <Text style={s.desc}>{p.desc}</Text>

      {ships && (
        <View style={s.card}>
          <View style={s.row}>
            <Truck size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{subscriber ? 'Free home delivery' : `Home delivery ${rs(DELIVERY_CHARGE)}`}</Text>
              <Text style={s.rowSub}>
                {sold ? 'Not available while sold out' : `Arrives ${arrivalWindow()} if you order today.${subscriber ? '' : ' Free for subscribers.'} Collection from our office is always free.`}
              </Text>
            </View>
          </View>
          <View style={s.row}>
            <ShieldCheck size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>Warranty and returns</Text>
              <Text style={s.rowSub}>{p.warranty || 'No warranty on this item'}. No returns from the app.</Text>
            </View>
          </View>
          <View style={s.row}>
            <PackageX size={20} color={colors.textMuted} />
            <Text style={[s.rowSub, { flex: 1 }]}>If it arrives defective or damaged, email us a photo of it with your order ID.</Text>
          </View>
          {p.approval && (
            <View style={s.row}>
              <Info size={20} color={colors.textMuted} />
              <Text style={[s.rowSub, { flex: 1 }]}>Our team approves every order for this item before it is packed. One per person.</Text>
            </View>
          )}
        </View>
      )}

      {!p.perk && !sold && (
        <View style={[s.card, s.qtyCard]}>
          <Text style={s.qtyLabel}>{p.donate ? 'Trees' : 'Quantity'}</Text>
          <View style={s.qty}>
            <TouchableOpacity style={s.qtyBtn} onPress={() => setQty((n) => Math.max(1, n - 1))} accessibilityLabel="Fewer"><Minus size={18} color={colors.text} /></TouchableOpacity>
            <Text style={s.qtyNum}>{qty}</Text>
            <TouchableOpacity style={s.qtyBtn} onPress={() => setQty((n) => Math.max(1, Math.min(most - inCart, n + 1)))} accessibilityLabel="More"><Plus size={18} color={colors.text} /></TouchableOpacity>
          </View>
        </View>
      )}

      {p.perk ? (
        <View style={s.card}>
          <View style={s.chead}><Text style={s.cheadText}>How you pay</Text><Gift size={18} color={colors.textMuted} /></View>
          {meter('Reward coins', `${fmt(b.reward)} available`, 100, a.reward)}
          <Text style={s.note}>App perks are paid with reward coins only.</Text>
        </View>
      ) : (
        <View style={s.card}>
          <View style={s.chead}><Text style={s.cheadText}>How you can pay {rs(T)}</Text><Wallet size={18} color={colors.textMuted} /></View>
          {meter('Pickup coins', `cover ${rs(pc)}`, (pc / T) * 100, colors.primary)}
          {meter(`Reward coins · ${b.tier}`, `cover ${rs(rc)}`, (rc / T) * 100, a.reward)}
          {meter('Cash · UPI or card', 'any amount', 100, a.cash)}
          {pc < T && <Text style={[s.warn, { backgroundColor: a.warnBg, color: a.warnFg }]}>Pickup coins cover {rs(pc)}. Add reward coins or pay the other {rs(T - pc)} in cash at checkout.</Text>}
          <Text style={s.note}>Reward coins cost less at a higher tier: {fmt(T * 50)} at Gold, {fmt(T * 10)} at Royal.</Text>
        </View>
      )}

    </View>
  );

  const buttons = p.perk ? (
    <>
      <TouchableOpacity style={[s.go, (busy || b.reward < (p.reward || 0)) && s.goOff]} onPress={getPerk} disabled={busy} activeOpacity={0.85}>
        <Gift size={18} color="#fff" /><Text style={s.goText}>Get it for {fmt(p.reward || 0)} reward coins</Text>
      </TouchableOpacity>
      <Text style={s.fnote}>Reward coins only, bought on its own</Text>
    </>
  ) : sold ? (
    <>
      <View style={[s.go, s.goOff, { backgroundColor: colors.surfaceAlt }]} accessibilityLabel={`${p.name} is sold out`} accessible>
        <Text style={[s.goText, { color: colors.textMuted }]}>Sold out</Text>
      </View>
      <Text style={s.fnote}>This item is sold out right now. Check back soon.</Text>
    </>
  ) : (
    <>
      <View style={s.two}>
        <TouchableOpacity style={[s.go, s.goAlt, atMax && s.goOff]} onPress={addToCart} disabled={atMax} activeOpacity={0.85}>
          <ShoppingCart size={18} color={colors.primary} /><Text style={[s.goText, { color: colors.primary }]}>Add to cart</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.go} onPress={buyNow} activeOpacity={0.85}>
          <Text style={s.goText}>Buy now · {rs(T)}</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.fnote}>{inCart ? (atMax ? `You have the most allowed, ${most}` : `${inCart} already in your cart`) : 'Pay with coins, cash or both at checkout'}</Text>
    </>
  );

  const hero = (
    <View style={wide ? { flex: 1 } : undefined}>
      <ProductGallery p={p} height={wide ? 340 : 230} bg={tone.bg} fg={tone.fg} iconSize={wide ? 130 : 96} />
    </View>
  );

  return (
    <View style={s.root}>
      <HaatHeader title="Product" onBack={back} right={<CartButton small count={linesCount(cart)} onPress={() => navigation.navigate('HaatCart')} />} />
      <ScrollView contentContainerStyle={[s.body, wide && s.bodyWide]} showsVerticalScrollIndicator={false}>
        {wide ? (
          <View style={s.wtwo}>
            {hero}
            <View style={{ flex: 1, gap: 14 }}>{info}{buttons}</View>
          </View>
        ) : (
          <>{hero}{info}</>
        )}
        {web && <View style={{ marginTop: 24, marginHorizontal: -20 }}><WebFooter /></View>}
      </ScrollView>
      {!wide && <View style={[s.foot, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>{buttons}</View>}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  missing: { padding: 32, alignItems: 'center' },
  missingText: { color: c.textMuted, fontWeight: '700', fontSize: 14 },
  body: { padding: 20, gap: 14, paddingBottom: 32 },
  bodyWide: { maxWidth: 1100, width: '100%', alignSelf: 'center' },
  wtwo: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },

  tags: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tag: { fontSize: 11, fontWeight: '800', color: c.primary, backgroundColor: c.primarySoft, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 100, overflow: 'hidden' },
  pname: { fontSize: 22, fontWeight: '900', color: c.text, lineHeight: 28 },
  price: { flexDirection: 'row', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' },
  priceMain: { fontSize: 24, fontWeight: '900', color: c.text },
  mrp: { fontSize: 15, fontWeight: '600', color: c.textFaint, textDecorationLine: 'line-through' },
  off: { fontSize: 13, fontWeight: '800', color: c.primary },
  desc: { fontSize: 14.5, color: c.textMuted, fontWeight: '500', lineHeight: 22 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 24, padding: 18, gap: 12 },
  qtyCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 16 },
  qtyLabel: { fontWeight: '800', fontSize: 15, color: c.text },
  qty: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qtyBtn: { width: 44, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  qtyNum: { fontSize: 17, fontWeight: '900', color: c.text, minWidth: 16, textAlign: 'center' },
  chead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 12 },
  cheadText: { fontSize: 15, fontWeight: '800', color: c.text },
  way: { gap: 6 },
  wayL: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  wayText: { fontSize: 13, fontWeight: '700', color: c.text },
  meter: { height: 8, borderRadius: 4, backgroundColor: c.surfaceAlt, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 4 },
  warn: { fontSize: 12.5, fontWeight: '700', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, lineHeight: 18, overflow: 'hidden' },
  note: { fontSize: 12.5, fontWeight: '700', color: c.textMuted, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, lineHeight: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  rowTitle: { fontSize: 14, fontWeight: '800', color: c.text },
  rowSub: { fontSize: 12.5, fontWeight: '600', color: c.textMuted, marginTop: 2, lineHeight: 18 },
  tagSold: { color: c.danger, backgroundColor: c.dangerSoft },
  tagLow: { color: '#b45309', backgroundColor: '#fef3c7' },
  foot: { backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12, paddingHorizontal: 20, gap: 6 },
  two: { flexDirection: 'row', gap: 10 },
  go: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 16, backgroundColor: '#16a34a', paddingHorizontal: 10 },
  goAlt: { backgroundColor: c.primarySoft },
  goOff: { opacity: 0.5 },
  goText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  fnote: { textAlign: 'center', fontSize: 12, fontWeight: '600', color: c.textMuted },
}));
