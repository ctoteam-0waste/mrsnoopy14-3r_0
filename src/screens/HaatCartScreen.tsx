import React, { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, Text, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trash2, Plus, Coins, ShoppingCart, CircleAlert } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { Line, coinCover, isSoldOut, linesCount, linesTotal, maxQty, productById } from '../services/haat';
import { haatTrack } from '../utils/haatTrack';
import { haatCart, useHaatCart } from '../utils/haatCart';
import { HaatHeader, ProductIcon, SplitBar, Stepper, items, rs, useAccent, useHaatWallet, useTones } from '../components/haat/HaatUI';

export function HaatCartScreen({ navigation }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const tones = useTones();
  const a = useAccent();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  const web = Platform.OS === 'web';
  const cart = useHaatCart();
  const { balances: b } = useHaatWallet();
  const [undo, setUndo] = useState<{ line: Line; index: number } | null>(null);
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('App', { screen: 'Store' }));
  const toStore = () => navigation.navigate('App', { screen: 'Store' });

  useFocusEffect(useCallback(() => { haatTrack.screen('cart'); }, []));
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 6000); return () => clearTimeout(t); }, [undo]);

  const lines = cart.filter((l) => productById(l.id));
  const soldLines = lines.filter((l) => isSoldOut(productById(l.id)));
  const total = linesTotal(lines);
  const count = linesCount(lines);
  const { pc, rc, left } = coinCover(total, b);
  const setQty = (id: string, n: number) => { const r = haatCart.set(id, n); if (r) setUndo(r); };

  const lineList = (
    <View style={[s.card, { gap: 0 }]}>
      {lines.map((l, i) => {
        const p = productById(l.id)!;
        const t = tones(p.tone);
        return (
          <View key={l.id} style={[s.line, i === lines.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 }, i === 0 && { paddingTop: 0 }]}>
            <View style={[s.obox, { backgroundColor: t.bg }]}><ProductIcon icon={p.icon} size={28} color={t.fg} /></View>
            <View style={{ flex: 1, gap: 6 }}>
              <TouchableOpacity onPress={() => navigation.navigate('HaatProduct', { id: p.id })}><Text style={s.nm}>{p.name}</Text></TouchableOpacity>
              <Text style={s.un}>{rs(p.inr)} each{p.donate ? ' · donation' : ''}</Text>
              {isSoldOut(p) && (
                <View style={[s.soldMsg, { backgroundColor: colors.dangerSoft }]}>
                  <CircleAlert size={14} color={colors.danger} />
                  <Text style={[s.soldMsgText, { color: colors.danger }]}>Sold out. Remove it to check out.</Text>
                </View>
              )}
              <View style={s.lrow}>
                <View style={{ width: 132 }}><Stepper qty={l.qty} name={p.name} max={maxQty(p)} onDec={() => setQty(p.id, l.qty - 1)} onInc={() => setQty(p.id, l.qty + 1)} /></View>
                <Text style={s.lp}>{rs(p.inr * l.qty)}</Text>
              </View>
              <TouchableOpacity style={s.rm} onPress={() => setQty(p.id, 0)} accessibilityLabel={`Remove ${p.name}`}>
                <Trash2 size={14} color={colors.textMuted} /><Text style={s.rmText}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </View>
  );

  const cover = (
    <View style={s.card}>
      <View style={s.chead}><Text style={s.cheadText}>Your coins on this cart</Text><Coins size={18} color={colors.textMuted} /></View>
      <SplitBar parts={[{ value: pc, color: colors.primary }, { value: rc, color: a.reward }, { value: left, color: a.cash }]} />
      <View style={s.srow}><Text style={s.srowL}>Pickup coins can cover</Text><Text style={s.srowR}>{rs(pc)}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Reward coins can cover</Text><Text style={s.srowR}>{rs(rc)}</Text></View>
      <View style={s.srow}><Text style={s.srowL}>Left to pay in cash</Text><Text style={s.srowR}>{rs(left)}</Text></View>
      <Text style={s.note}>You choose how many coins to use at checkout.</Text>
    </View>
  );

  const checkout = (
    <>
      <TouchableOpacity style={[s.go, soldLines.length > 0 && { opacity: 0.5 }]} disabled={soldLines.length > 0} onPress={() => { haatTrack.checkoutStarted(count, total); navigation.navigate('HaatCheckout'); }} activeOpacity={0.85} accessibilityState={{ disabled: soldLines.length > 0 }}>
        <Text style={s.goText}>Checkout · {rs(total)}</Text>
      </TouchableOpacity>
      <Text style={s.fnote}>{soldLines.length ? `Remove the sold out ${soldLines.length === 1 ? 'item' : 'items'} to check out` : 'Coins are taken when you place the order'}</Text>
    </>
  );

  const undoBar = undo ? (
    <View style={s.undo}>
      <Text style={s.undoText} numberOfLines={1}>Removed {productById(undo.line.id)?.name}</Text>
      <TouchableOpacity onPress={() => { haatCart.restore(undo); setUndo(null); }} style={s.undoBtn}><Text style={s.undoBtnText}>Undo</Text></TouchableOpacity>
    </View>
  ) : null;

  const empty = (
    <View style={s.empty}>
      <View style={[s.obox, s.oboxBig, { backgroundColor: tones('g').bg }]}><ShoppingCart size={46} color={tones('g').fg} /></View>
      <Text style={s.emptyTitle}>Your cart is empty</Text>
      <Text style={s.emptyText}>Add eco products and pay with your coins, cash or both.</Text>
      <TouchableOpacity style={[s.go, { flex: 0, paddingHorizontal: 28, marginTop: 6 }]} onPress={toStore}><Text style={s.goText}>Browse the store</Text></TouchableOpacity>
    </View>
  );

  const addMore = (
    <TouchableOpacity style={s.lnk} onPress={toStore}><Plus size={17} color={colors.primary} /><Text style={s.lnkText}>Add more items</Text></TouchableOpacity>
  );

  return (
    <View style={s.root}>
      <HaatHeader title={count ? `Cart · ${items(count)}` : 'Cart'} onBack={back} />
      <ScrollView contentContainerStyle={[s.body, wide && s.bodyWide]} showsVerticalScrollIndicator={false}>
        {undoBar}
        {!lines.length ? empty : wide ? (
          <View style={s.wtwo}>
            <View style={{ flex: 3, gap: 14 }}>{lineList}{addMore}</View>
            <View style={{ flex: 2, gap: 14 }}>{cover}{checkout}</View>
          </View>
        ) : (
          <>{lineList}{addMore}{cover}</>
        )}
        {web && <View style={{ marginTop: 24, marginHorizontal: -20 }}><WebFooter /></View>}
      </ScrollView>
      {!wide && lines.length > 0 && <View style={[s.foot, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>{checkout}</View>}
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
  line: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.border },
  obox: { width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  oboxBig: { width: 104, height: 104, borderRadius: 34 },
  nm: { fontSize: 14.5, fontWeight: '800', color: c.text, lineHeight: 19 },
  un: { fontSize: 12, fontWeight: '600', color: c.textMuted },
  lrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  lp: { fontSize: 16, fontWeight: '900', color: c.text },
  rm: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', minHeight: 32 },
  soldMsg: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 10, paddingVertical: 5, paddingHorizontal: 8 },
  soldMsgText: { fontSize: 12, fontWeight: '800' },
  rmText: { fontSize: 12.5, fontWeight: '700', color: c.textMuted },
  srow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  srowL: { fontSize: 13.5, fontWeight: '600', color: c.textMuted },
  srowR: { fontSize: 13.5, fontWeight: '800', color: c.text },
  note: { fontSize: 12.5, fontWeight: '700', color: c.textMuted, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, lineHeight: 18, overflow: 'hidden' },
  lnk: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  lnkText: { color: c.primary, fontWeight: '800', fontSize: 14 },
  undo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: c.text, borderRadius: 14, paddingLeft: 14, paddingRight: 6, minHeight: 48 },
  undoText: { color: c.bg, fontSize: 13, fontWeight: '700', flex: 1 },
  undoBtn: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  undoBtnText: { color: c.bg, fontWeight: '900', textDecorationLine: 'underline' },
  empty: { alignItems: 'center', gap: 10, paddingTop: 44, paddingHorizontal: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '900', color: c.text },
  emptyText: { fontSize: 14, fontWeight: '600', color: c.textMuted, textAlign: 'center' },
  foot: { backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12, paddingHorizontal: 20, gap: 6 },
  go: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 16, backgroundColor: '#16a34a', paddingHorizontal: 10 },
  goText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  fnote: { textAlign: 'center', fontSize: 12, fontWeight: '600', color: c.textMuted },
}));
