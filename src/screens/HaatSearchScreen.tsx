import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, Platform, StatusBar, Linking, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft, Search, X, Clock, TrendingUp, ArrowUpDown, Check, PackageCheck, Wallet, Mic, MicOff } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { StatusBarFiller } from '../components/shared/StatusBarFiller';
import { festiveHeaderColors, festiveEdge, festiveStatusColor } from '../theme/festival';
import {
  HaatProduct, POPULAR_SEARCHES, SORTS, SortKey, fitsBalance, haatService, isSoldOut, recentSearches, searchProducts, searchSuggestions,
} from '../services/haat';
import { haatCart, useHaatCart } from '../utils/haatCart';
import { haatTrack } from '../utils/haatTrack';
import { useVoiceSearch } from '../utils/voiceSearch';
import { BottomSheet, CartButton, ProductCard, ProductGridSkeleton, items, useHaatWallet } from '../components/haat/HaatUI';
import { linesCount } from '../services/haat';

type How = 'text' | 'voice' | 'recent' | 'popular' | 'suggestion';

export function HaatSearchScreen({ navigation, route }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const web = Platform.OS === 'web';
  const cart = useHaatCart();
  const { balances: b } = useHaatWallet();
  const [all, setAll] = useState<HaatProduct[] | null>(null);
  const [query, setQuery] = useState<string>(route?.params?.q || '');
  const [done, setDone] = useState<string | null>(route?.params?.q || null);
  const [recent, setRecent] = useState<string[]>([]);
  const [inStock, setInStock] = useState(false);
  const [fits, setFits] = useState(false);
  const [sort, setSort] = useState<SortKey>('relevance');
  const [sortOpen, setSortOpen] = useState(false);
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('App', { screen: 'Store' }));

  useEffect(() => { haatService.getProducts().then(setAll); recentSearches.list().then(setRecent); }, []);
  useFocusEffect(useCallback(() => { haatTrack.screen('search'); }, []));

  const pad = 20;
  const inner = Math.min(width, 1100) - pad * 2;
  const cols = inner >= 860 ? 4 : inner >= 560 ? 3 : 2;
  const gap = 12;
  const cardW = Math.floor((inner - gap * (cols - 1)) / cols);

  const products = all || [];
  const suggestions = useMemo(() => (query.trim() && !done ? searchSuggestions(products, query) : []), [products, query, done]);
  const found = useMemo(() => (done ? searchProducts(products, done) : []), [products, done]);
  const results = useMemo(() => {
    let list = found.filter((p) => (!inStock || !isSoldOut(p)) && (!fits || fitsBalance(p, b)));
    if (sort !== 'relevance') list = [...list].sort((x, y) => (sort === 'low' ? x.inr - y.inr : y.inr - x.inr));
    return list;
  }, [found, inStock, fits, sort, b]);
  const popularItems = products.filter((p) => !p.perk && !p.donate && !isSoldOut(p)).slice(0, cols);

  const submit = async (text: string, how: How) => {
    const t = text.trim();
    if (!t) return;
    setQuery(t);
    setDone(t);
    haatTrack.search(how, searchProducts(products, t).length);
    setRecent(await recentSearches.add(t));
  };
  const onType = (t: string) => { setQuery(t); if (done) setDone(null); };
  const voice = useVoiceSearch((text) => submit(text, 'voice'));
  const clearRecent = async () => { await recentSearches.clear(); setRecent([]); };
  const toggle = (k: 'stock' | 'fits') => {
    if (k === 'stock') { setInStock((v) => !v); haatTrack.filter('in_stock'); } else { setFits((v) => !v); haatTrack.filter('fits_balance'); }
  };

  const card = (p: HaatProduct) => (
    <ProductCard
      key={p.id} p={p} b={b} width={cardW}
      qty={cart.find((l) => l.id === p.id)?.qty || 0}
      onOpen={() => navigation.navigate('HaatProduct', { id: p.id })}
      onSet={(n) => { const was = haatCart.qty(p.id); haatCart.set(p.id, n); if (n > was) haatTrack.addToCart(p.id, n - was, 'card'); }}
    />
  );
  const chip = (label: string, onPress: () => void, Icon: any, key?: string) => (
    <TouchableOpacity key={key || label} style={s.chip} onPress={onPress} activeOpacity={0.85} accessibilityLabel={`Search ${label}`}>
      <Icon size={14} color={colors.textMuted} /><Text style={s.chipText}>{label}</Text>
    </TouchableOpacity>
  );
  const toggleChip = (on: boolean, label: string, Icon: any, onPress: () => void) => (
    <TouchableOpacity style={[s.tog, on && s.togOn]} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label}>
      {on ? <Check size={15} color={colors.onPrimary} /> : <Icon size={15} color={colors.text} />}
      <Text style={[s.togText, on && s.togTextOn]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="#052e16" />
      <StatusBarFiller color={festiveStatusColor('#052e16')} />
      <LinearGradient colors={festiveHeaderColors(['#052e16', '#166534', '#15803d'])} style={[s.head, festiveEdge()]}>
        <SafeAreaView edges={['top']}>
          <View style={s.headRow}>
            <TouchableOpacity style={s.back} onPress={back} accessibilityLabel="Back"><ChevronLeft size={22} color="#fff" /></TouchableOpacity>
            <View style={s.box}>
              <Search size={18} color={colors.textFaint} />
              <TextInput
                style={s.input}
                value={query}
                onChangeText={onType}
                onSubmitEditing={() => submit(query, 'text')}
                placeholder="Search bottles, bags, compost"
                placeholderTextColor={colors.textFaint}
                returnKeyType="search"
                autoFocus={!done}
                maxLength={60}
                accessibilityLabel="Search the store"
              />
              {!!query && <TouchableOpacity style={s.clear} onPress={() => onType('')} accessibilityLabel="Clear search"><X size={16} color={colors.textMuted} /></TouchableOpacity>}
              {voice.supported && <TouchableOpacity style={s.clear} onPress={voice.start} accessibilityLabel="Search by voice"><Mic size={18} color={colors.primary} /></TouchableOpacity>}
            </View>
            <CartButton small count={linesCount(cart)} onPress={() => navigation.navigate('HaatCart')} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={[s.body, { paddingHorizontal: pad }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!done && query.trim() ? (
          suggestions.length ? (
            <View style={s.card}>
              {suggestions.map((n) => (
                <TouchableOpacity key={n} style={s.sug} onPress={() => submit(n, 'suggestion')} accessibilityLabel={`Search ${n}`}>
                  <Search size={16} color={colors.textMuted} /><Text style={s.sugText} numberOfLines={1}>{n}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={s.sug} onPress={() => submit(query, 'text')} accessibilityLabel={`Search for ${query}`}>
                <ArrowUpDown size={16} color={colors.primary} style={{ transform: [{ rotate: '90deg' }] }} /><Text style={[s.sugText, { color: colors.primary }]} numberOfLines={1}>Search for "{query.trim()}"</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={[s.card, s.sug]} onPress={() => submit(query, 'text')}>
              <Search size={16} color={colors.primary} /><Text style={[s.sugText, { color: colors.primary }]} numberOfLines={1}>Search for "{query.trim()}"</Text>
            </TouchableOpacity>
          )
        ) : !done ? (
          <>
            {recent.length > 0 && (
              <>
                <View style={s.stitle}>
                  <Text style={s.stitleText}>Recent searches</Text>
                  <TouchableOpacity onPress={clearRecent} style={s.lnk} accessibilityLabel="Clear recent searches"><Text style={s.lnkText}>Clear</Text></TouchableOpacity>
                </View>
                <View style={s.chips}>{recent.map((r) => chip(r, () => submit(r, 'recent'), Clock, `r-${r}`))}</View>
              </>
            )}
            <View style={s.stitle}><Text style={s.stitleText}>Popular searches</Text></View>
            <View style={s.chips}>{POPULAR_SEARCHES.map((p) => chip(p, () => submit(p, 'popular'), TrendingUp, `p-${p}`))}</View>
            <Text style={s.note}>Recent searches are saved only on this device.</Text>
          </>
        ) : (
          <>
            <View style={s.stitle}>
              <Text style={s.stitleText} numberOfLines={1}>{results.length ? `${items(results.length)} for "${done}"` : `No products found for "${done}"`}</Text>
            </View>
            {found.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.togs} style={{ marginHorizontal: -pad, flexGrow: 0 }}>
                {toggleChip(inStock, 'In stock', PackageCheck, () => toggle('stock'))}
                {toggleChip(fits, 'Fits your balance', Wallet, () => toggle('fits'))}
                <TouchableOpacity style={s.tog} onPress={() => setSortOpen(true)} accessibilityLabel={`Sort, ${SORTS.find((x) => x.id === sort)?.label}`}>
                  <ArrowUpDown size={15} color={colors.text} /><Text style={s.togText}>{SORTS.find((x) => x.id === sort)?.label}</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
            {all === null ? (
              <ProductGridSkeleton count={cols * 2} cardW={cardW} gap={gap} />
            ) : results.length ? (
              <View style={[s.grid, { gap }]}>{results.map(card)}</View>
            ) : (
              <>
                <Text style={s.empty}>
                  {found.length ? 'Nothing matches these filters. Turn a filter off to see more.' : 'Try another word, or pick one of these.'}
                </Text>
                {!found.length && <View style={s.chips}>{POPULAR_SEARCHES.map((p) => chip(p, () => submit(p, 'popular'), TrendingUp, `n-${p}`))}</View>}
                {!found.length && popularItems.length > 0 && (
                  <>
                    <View style={s.stitle}><Text style={s.stitleText}>Popular items</Text></View>
                    <View style={[s.grid, { gap }]}>{popularItems.map(card)}</View>
                  </>
                )}
              </>
            )}
          </>
        )}
        {web && <View style={{ marginTop: 24, marginHorizontal: -pad }}><WebFooter /></View>}
      </ScrollView>

      <BottomSheet visible={voice.state !== 'idle'} title={voice.state === 'listening' ? 'Listening' : 'Search by voice'} onClose={voice.cancel}>
        <View style={s.voice} accessibilityLiveRegion="polite">
          <View style={[s.mic, voice.state === 'listening' && s.micOn, (voice.state === 'denied' || voice.state === 'error') && s.micOff]}>
            {voice.state === 'denied' ? <MicOff size={30} color={colors.danger} /> : <Mic size={30} color={voice.state === 'listening' ? '#fff' : colors.primary} />}
          </View>
          <Text style={s.voiceText}>
            {voice.state === 'listening'
              ? (voice.live || 'Say a product name, like "steel bottle"')
              : voice.state === 'not-understood'
              ? 'We did not catch that. Try again and speak a little closer.'
              : voice.state === 'denied'
              ? (web ? 'Microphone access is off. Allow the microphone for this site in your browser settings, then try again.' : 'Microphone access is off. Allow the microphone for KarmaVerse in Settings, then try again.')
              : 'Voice search is not working right now. Type your search instead.'}
          </Text>
          {voice.state === 'listening' ? (
            <TouchableOpacity style={s.voiceBtn} onPress={voice.stop} accessibilityLabel="Stop listening"><Text style={s.voiceBtnText}>Done</Text></TouchableOpacity>
          ) : voice.state === 'not-understood' || voice.state === 'error' ? (
            <TouchableOpacity style={s.voiceBtn} onPress={voice.start}><Text style={s.voiceBtnText}>Try again</Text></TouchableOpacity>
          ) : voice.state === 'denied' && !web ? (
            <TouchableOpacity style={s.voiceBtn} onPress={() => { voice.cancel(); Linking.openSettings().catch(() => {}); }}><Text style={s.voiceBtnText}>Open settings</Text></TouchableOpacity>
          ) : null}
        </View>
      </BottomSheet>

      <BottomSheet visible={sortOpen} title="Sort by" onClose={() => setSortOpen(false)}>
        {SORTS.map((o) => (
          <TouchableOpacity key={o.id} style={[s.opt, sort === o.id && s.optOn]} onPress={() => { setSort(o.id); setSortOpen(false); haatTrack.filter(`sort_${o.id}`); }} accessibilityState={{ selected: sort === o.id }}>
            <Text style={s.optText}>{o.label}</Text>
            {sort === o.id && <Check size={20} color={colors.primary} />}
          </TouchableOpacity>
        ))}
      </BottomSheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  voice: { alignItems: 'center', gap: 14, paddingVertical: 8 },
  mic: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft },
  micOn: { backgroundColor: '#16a34a' },
  micOff: { backgroundColor: c.dangerSoft },
  voiceText: { fontSize: 15, fontWeight: '700', color: c.text, textAlign: 'center', lineHeight: 22 },
  voiceBtn: { minHeight: 48, minWidth: 160, borderRadius: 14, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  voiceBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  root: { flex: 1, backgroundColor: c.bg },
  head: { paddingBottom: 16, paddingHorizontal: 16 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  box: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: 14, paddingHorizontal: 12, height: 46 },
  input: { flex: 1, height: 44, fontSize: 14.5, fontWeight: '600', color: c.text, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null) },
  clear: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  body: { paddingTop: 16, paddingBottom: 32, gap: 14, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 20, paddingVertical: 4, paddingHorizontal: 14 },
  sug: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  sugText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: c.text },
  stitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  stitleText: { flex: 1, fontSize: 17, fontWeight: '800', color: c.text },
  lnk: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 },
  lnkText: { color: c.primary, fontWeight: '800', fontSize: 13.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 100, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface },
  chipText: { fontSize: 13, fontWeight: '700', color: c.text },
  note: { fontSize: 12, fontWeight: '600', color: c.textMuted },
  togs: { gap: 8, paddingHorizontal: 20 },
  tog: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, paddingHorizontal: 14, borderRadius: 100, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface },
  togOn: { backgroundColor: c.primary, borderColor: c.primary },
  togText: { fontSize: 13, fontWeight: '800', color: c.text },
  togTextOn: { color: c.onPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  empty: { fontSize: 13.5, fontWeight: '600', color: c.textMuted },
  opt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  optOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  optText: { fontSize: 14.5, fontWeight: '800', color: c.text },
}));
