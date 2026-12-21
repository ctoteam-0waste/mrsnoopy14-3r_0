import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StatusBar, ScrollView, TextInput, Platform, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Search, X, PackageCheck, LayoutGrid, Leaf, Sprout, Recycle, Heart, Zap, ShoppingCart, ChevronRight } from 'lucide-react-native';
import { WebFooter } from '../components/shared/WebFooter';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { makeStyles, useTheme } from '../theme';
import { trackEvent } from '../utils/analytics';
import { festiveHeaderColors, festiveEdge } from '../theme/festival';
import { FestiveHeaderDecor, FestiveTicker } from '../components/festive/Festival';
import { CATEGORIES, HaatProduct, haatService, linesCount, linesTotal, coinCover } from '../services/haat';
import { haatCart, useHaatCart } from '../utils/haatCart';
import { CartButton, InfoNote, ProductCard, ProductIcon, WalletCard, fmt, items, rs, useAccent, useHaatWallet, useTones } from '../components/haat/HaatUI';
import { PICKUP_RATE } from '../utils/streakTiers';

const CAT_ICONS: Record<string, any> = { all: LayoutGrid, eco: Leaf, compost: Sprout, upcycled: Recycle, donate: Heart, perks: Zap };

export function StoreScreen({ navigation }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const tones = useTones();
  const a = useAccent();
  const { width } = useWindowDimensions();
  const web = Platform.OS === 'web';
  const { balances: b } = useHaatWallet();
  const cart = useHaatCart();
  const [products, setProducts] = useState<HaatProduct[]>([]);
  const [cat, setCat] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => { haatService.getProducts().then(setProducts); }, []);
  // Tab screens stay mounted, so count each time the tab is focused rather than on mount.
  useFocusEffect(useCallback(() => { trackEvent('reward_view', { reward_context: 'store' }); }, []));

  const pad = 20;
  const inner = Math.min(width, 1100) - pad * 2;
  const cols = inner >= 860 ? 4 : inner >= 560 ? 3 : 2;
  const gap = 12;
  const cardW = Math.floor((inner - gap * (cols - 1)) / cols);

  const shop = products.filter((p) => !p.perk && !p.donate);
  const q = query.trim().toLowerCase();
  const results = q ? products.filter((p) => `${p.name} ${p.eco} ${p.desc}`.toLowerCase().includes(q)) : [];
  const list = cat === 'all' ? (web ? products.filter((p) => !p.perk) : shop.filter((p) => p.cat === 'eco')) : products.filter((p) => p.cat === cat);
  const canBuyNow = shop.filter((p) => p.inr * PICKUP_RATE <= b.pickup);
  const tree = products.find((p) => p.donate);
  const freeze = products.find((p) => p.perk);
  const total = linesTotal(cart);
  const count = linesCount(cart);
  const cover = useMemo(() => coinCover(total, b), [total, b]);

  const open = (p: HaatProduct) => navigation.navigate('HaatProduct', { id: p.id });
  const card = (p: HaatProduct, w?: number) => (
    <ProductCard key={p.id} p={p} b={b} width={w ?? cardW} qty={cart.find((l) => l.id === p.id)?.qty || 0} onOpen={() => open(p)} onSet={(n) => haatCart.set(p.id, n)} />
  );
  const section = (title: string, sub?: string) => (
    <View style={s.stitle}><Text style={s.stitleText}>{title}</Text>{!!sub && <Text style={s.stitleSub}>{sub}</Text>}</View>
  );
  const row = (p: HaatProduct, sub: string, SubIcon: any, coins: number, reward?: boolean) => {
    const t = tones(p.tone);
    return (
      <TouchableOpacity style={s.tx} onPress={() => open(p)} activeOpacity={0.85} accessibilityLabel={p.name}>
        <View style={[s.tico, { backgroundColor: t.bg }]}><ProductIcon icon={p.icon} size={20} color={t.fg} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.txTitle}>{p.name}</Text>
          <View style={s.txSubRow}><SubIcon size={11} color={colors.textMuted} /><Text style={s.txSub}>{sub}</Text></View>
        </View>
        <View style={s.cv}><KarmaCoin size={16} /><Text style={[s.cvText, reward && { color: a.reward }]}>{fmt(coins)}</Text></View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView style={s.root} contentContainerStyle={{ flexGrow: 1, paddingBottom: count && !web ? 84 : 0 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={festiveHeaderColors(['#052e16', '#166534', '#15803d'])} style={[s.header, festiveEdge()]}>
          <FestiveHeaderDecor />
          <View style={s.headerIn}>
            <View style={s.hrow}>
              <View style={{ flex: 1 }}>
                <Text style={s.eyebrow}>SPEND YOUR REWARDS</Text>
                <Text style={s.title}>Karma Haat</Text>
              </View>
              <View style={s.hbtns}>
                <TouchableOpacity style={s.iconBtn} onPress={() => navigation.navigate('HaatOrders')} accessibilityLabel="My store orders">
                  <PackageCheck size={24} color="#fff" />
                </TouchableOpacity>
                <CartButton count={count} onPress={() => navigation.navigate('HaatCart')} />
              </View>
            </View>
            <WalletCard b={b} />
          </View>
          <FestiveTicker />
        </LinearGradient>

        <View style={[s.body, { paddingHorizontal: pad }]}>
          <View style={s.search}>
            <Search size={18} color={colors.textFaint} />
            <TextInput
              style={s.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search bottles, bags, compost"
              placeholderTextColor={colors.textFaint}
              returnKeyType="search"
              maxLength={60}
              accessibilityLabel="Search the store"
            />
            {!!query && <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search" style={s.clear}><X size={16} color={colors.textMuted} /></TouchableOpacity>}
          </View>

          {q ? (
            <>
              {section(results.length ? 'Results' : 'No products found', results.length ? items(results.length) : undefined)}
              {results.length ? <View style={[s.grid, { gap }]}>{results.map((p) => card(p))}</View> : <Text style={s.empty}>Try another word, like bottle, bag or compost.</Text>}
            </>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={s.chipsWrap}>
                {CATEGORIES.map((c) => {
                  const I = CAT_ICONS[c.id];
                  const on = cat === c.id;
                  return (
                    <TouchableOpacity key={c.id} style={[s.chip, on && s.chipOn]} onPress={() => setCat(c.id)} accessibilityState={{ selected: on }}>
                      <I size={15} color={on ? colors.onPrimary : colors.text} />
                      <Text style={[s.chipText, on && s.chipTextOn]}>{c.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {cat === 'all' && <InfoNote title="Short on coins? Pay the rest in cash" text="Coins count against your whole cart. Pay what’s left by UPI or card." />}

              {cat === 'all' && !web && canBuyNow.length > 0 && (
                <>
                  {section('You can buy now', 'with pickup coins')}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap, paddingHorizontal: pad, paddingBottom: 4 }} style={{ marginHorizontal: -pad }}>
                    {canBuyNow.map((p) => card(p, 156))}
                  </ScrollView>
                </>
              )}

              {section(cat === 'all' ? (web ? 'All products' : 'Eco essentials') : CATEGORIES.find((c) => c.id === cat)?.label || '', items(list.length))}
              <View style={[s.grid, { gap }]}>{list.map((p) => card(p))}</View>

              {cat === 'all' && tree && (<>{section('Donate your coins')}{row(tree, tree.eco, Heart, tree.inr * PICKUP_RATE)}</>)}
              {cat === 'all' && freeze && (<>{section('App perks')}{row(freeze, 'Save your streak for one missed day', Zap, freeze.reward || 0, true)}</>)}
            </>
          )}
        </View>
        {web && <WebFooter />}
      </ScrollView>

      {count > 0 && (
        <TouchableOpacity style={[s.cbar, web && s.cbarWeb]} onPress={() => navigation.navigate('HaatCart')} activeOpacity={0.9} accessibilityLabel={`View cart, ${items(count)}, ${rs(total)}`}>
          <ShoppingCart size={22} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={s.cbarTitle}>{items(count)} · {rs(total)}</Text>
            <Text style={s.cbarSub}>{cover.pc + cover.rc ? `Coins cover ${rs(cover.pc + cover.rc)}` : 'Pay by UPI or card'}</Text>
          </View>
          <View style={s.cbarView}><Text style={s.cbarViewText}>View cart</Text><ChevronRight size={16} color="#fff" /></View>
        </TouchableOpacity>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  header: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 24, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  headerIn: { maxWidth: 1060, width: '100%', alignSelf: 'center' },
  hrow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 18 },
  eyebrow: { color: '#86efac', fontSize: 12, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  title: { color: '#fff', fontSize: 28, fontWeight: '900', letterSpacing: 0.5 },
  hbtns: { flexDirection: 'row', gap: 10 },
  iconBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },

  body: { paddingTop: 18, paddingBottom: 28, gap: 14, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 16, paddingHorizontal: 14, height: 48 },
  searchInput: { flex: 1, height: 46, fontSize: 14.5, fontWeight: '600', color: c.text, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null) },
  clear: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  chipsWrap: { marginHorizontal: -20, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 20 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, borderRadius: 100, paddingHorizontal: 16, minHeight: 42 },
  chipOn: { backgroundColor: c.primary, borderColor: c.primary },
  chipText: { fontSize: 13, fontWeight: '800', color: c.text },
  chipTextOn: { color: c.onPrimary },
  stitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 },
  stitleText: { fontSize: 18, fontWeight: '800', color: c.text },
  stitleSub: { fontSize: 13, fontWeight: '600', color: c.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  empty: { fontSize: 13.5, color: c.textMuted, fontWeight: '600' },

  tx: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 16 },
  tico: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontSize: 14.5, fontWeight: '800', color: c.text },
  txSubRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  txSub: { fontSize: 12, fontWeight: '600', color: c.textMuted },
  cv: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cvText: { fontSize: 15, fontWeight: '900', color: c.primary },

  cbar: { position: 'absolute', left: 12, right: 12, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, minHeight: 56, borderRadius: 18, backgroundColor: '#15803d', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.28, shadowRadius: 24, elevation: 8 },
  cbarWeb: { left: undefined, right: 24, bottom: 24, width: 360 },
  cbarTitle: { color: '#fff', fontSize: 14.5, fontWeight: '900' },
  cbarSub: { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '600' },
  cbarView: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10 },
  cbarViewText: { color: '#fff', fontSize: 13, fontWeight: '800' },
}));
