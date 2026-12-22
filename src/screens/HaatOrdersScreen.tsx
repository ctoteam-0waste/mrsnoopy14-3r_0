import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Check, ChevronRight, Clock, CircleCheck, Truck, ArrowLeft, MapPin, Receipt } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { HaatOrder, OrderStatus, haatOrders, linesCount, orderTrail, paidLine, productById, shipsSomething } from '../services/haat';
import { DamageNote, HaatHeader, ProductIcon, StatusTrail, fmt, items, rs, useTones } from '../components/haat/HaatUI';

const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function useStatusLook() {
  const { isDark, colors } = useTheme();
  return (st: OrderStatus) => {
    if (st === 'Shipped') return { bg: isDark ? '#3a3010' : '#fef9c3', fg: isDark ? '#fde68a' : '#a16207', Icon: Truck };
    if (st === 'Scheduled' || st === 'Packed' || st === 'Planting') return { bg: isDark ? '#0c2a3a' : '#e0f2fe', fg: isDark ? '#7dd3fc' : '#0369a1', Icon: Clock };
    return { bg: colors.primarySoft, fg: colors.primary, Icon: CircleCheck };
  };
}

function StatusBadge({ status }: { status: OrderStatus }) {
  const s = useStyles();
  const look = useStatusLook()(status);
  return (
    <View style={[s.badge, { backgroundColor: look.bg }]}>
      <look.Icon size={13} color={look.fg} /><Text style={[s.badgeText, { color: look.fg }]}>{status}</Text>
    </View>
  );
}

export function HaatOrdersScreen({ navigation, route }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const tones = useTones();
  const web = Platform.OS === 'web';
  const [orders, setOrders] = useState<HaatOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const placedId: string | undefined = route?.params?.placed;
  const placed = placedId ? orders.find((o) => o.id === placedId) : undefined;
  const toStore = () => navigation.navigate('App', { screen: 'Store' });
  const back = () => (navigation.canGoBack() ? navigation.goBack() : toStore());

  useFocusEffect(useCallback(() => { haatOrders.list().then((l) => { setOrders(l); setLoaded(true); }); }, []));

  return (
    <View style={s.root}>
      <HaatHeader title={placed ? 'Order placed' : 'My store orders'} onBack={placed ? toStore : back} />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {placed && (
          <View style={s.okCard}>
            <View style={s.tick}><Check size={36} color="#052e16" /></View>
            <Text style={s.okTitle}>Order placed</Text>
            <Text style={s.okSub}>{placed.name}{'\n'}Paid with {paidLine(placed, fmt) || 'coins'}</Text>
            <View style={s.facts}>
              <View style={{ flex: 1 }}><Text style={s.factL}>{placed.arriving ? 'Arriving' : 'Update'}</Text><Text style={s.factV}>{placed.arriving || (placed.status === 'Active' ? 'Active now' : 'Photo from the NGO')}</Text></View>
              <View style={{ flex: 1 }}><Text style={s.factL}>Order</Text><Text style={s.factV}>#{placed.id}</Text></View>
            </View>
          </View>
        )}
        {placed && shipsSomething(placed.lines) && <DamageNote orderId={placed.id} />}

        <View style={s.stitle}><Text style={s.stitleText}>{placed ? 'My store orders' : 'All orders'}</Text><Text style={s.stitleSub}>{orders.length} {orders.length === 1 ? 'order' : 'orders'}</Text></View>

        {loaded && !orders.length && (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>No store orders yet</Text>
            <Text style={s.emptyText}>Things you buy in Karma Haat show up here.</Text>
            <TouchableOpacity style={s.go} onPress={toStore}><Text style={s.goText}>Browse the store</Text></TouchableOpacity>
          </View>
        )}

        {orders.map((o) => {
          const first = productById(o.lines[0]?.id);
          const t = tones(first?.tone || 'g');
          const coins = o.pickupCoins + o.rewardCoins;
          return (
            <TouchableOpacity key={o.id} style={s.card} onPress={() => navigation.navigate('HaatOrder', { id: o.id })} activeOpacity={0.85} accessibilityLabel={`Order ${o.id}, ${o.status}`}>
              <View style={s.chead}><Text style={s.cid}>#{o.id}</Text><StatusBadge status={o.status} /></View>
              <View style={s.obody}>
                <View style={[s.obox, { backgroundColor: t.bg }]}>{first && <ProductIcon icon={first.icon} size={24} color={t.fg} />}</View>
                <View style={{ flex: 1 }}><Text style={s.oname}>{o.name}</Text><Text style={s.osub}>{dateOf(o.createdAt)} · {paidLine(o, fmt)}</Text></View>
              </View>
              <View style={s.cfoot}>
                <Text style={s.cfootL}>{coins ? 'Coins used' : 'Paid'}</Text>
                <View style={s.cfootR}>
                  {coins ? <><KarmaCoin size={18} /><Text style={s.cfootV}>{fmt(coins)}</Text></> : <Text style={s.cfootV}>{rs(o.cash)}</Text>}
                  <ChevronRight size={18} color={colors.textMuted} />
                </View>
              </View>
            </TouchableOpacity>
          );
        })}

        {placed && (
          <TouchableOpacity style={s.lnk} onPress={toStore}><ArrowLeft size={17} color={colors.primary} /><Text style={s.lnkText}>Back to store</Text></TouchableOpacity>
        )}
        {web && <View style={{ marginTop: 24, marginHorizontal: -20 }}><WebFooter /></View>}
      </ScrollView>
    </View>
  );
}

export function HaatOrderScreen({ navigation, route }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const tones = useTones();
  const web = Platform.OS === 'web';
  const [order, setOrder] = useState<HaatOrder | null | undefined>(undefined);
  const id: string = route?.params?.id;
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HaatOrders'));

  useFocusEffect(useCallback(() => { haatOrders.get(id).then(setOrder); }, [id]));

  return (
    <View style={s.root}>
      <HaatHeader title={order ? `Order #${order.id}` : 'Order'} onBack={back} />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {order === null && <Text style={s.emptyText}>This order could not be found on this device.</Text>}
        {order && (
          <>
            <View style={s.card}>
              <View style={s.chead}><Text style={s.cheadText}>Status</Text><StatusBadge status={order.status} /></View>
              <Text style={s.osub}>Placed on {dateOf(order.createdAt)}</Text>
              {!!order.arriving && <Text style={s.oname}>Arriving {order.arriving}</Text>}
              {!!order.address && (
                <View style={s.addr}><MapPin size={16} color={colors.textMuted} /><Text style={[s.osub, { flex: 1 }]}>{order.address}</Text></View>
              )}
              <StatusTrail steps={orderTrail(order)} />
            </View>

            <View style={s.card}>
              <View style={s.chead}><Text style={s.cheadText}>{items(linesCount(order.lines))}</Text></View>
              {order.lines.map((l) => {
                const x = productById(l.id);
                if (!x) return null;
                const t = tones(x.tone);
                return (
                  <View key={l.id} style={s.mini}>
                    <View style={[s.miniBox, { backgroundColor: t.bg }]}><ProductIcon icon={x.icon} size={20} color={t.fg} /></View>
                    <View style={{ flex: 1 }}><Text style={s.miniName}>{x.name}</Text><Text style={s.osub}>Qty {l.qty}</Text></View>
                    <Text style={s.miniPrice}>{rs(x.inr * l.qty)}</Text>
                  </View>
                );
              })}
            </View>

            <View style={s.card}>
              <View style={s.chead}><Text style={s.cheadText}>Payment</Text><Receipt size={18} color={colors.textMuted} /></View>
              {!!order.pickupCoins && <View style={s.srow}><Text style={s.srowL}>Pickup coins</Text><Text style={s.srowR}>{fmt(order.pickupCoins)}</Text></View>}
              {!!order.rewardCoins && <View style={s.srow}><Text style={s.srowL}>Reward coins</Text><Text style={s.srowR}>{fmt(order.rewardCoins)}</Text></View>}
              {!!order.cash && <View style={s.srow}><Text style={s.srowL}>Cash · {order.cashMethod === 'card' ? 'Card' : 'UPI'}</Text><Text style={s.srowR}>{rs(order.cash)}</Text></View>}
            </View>

            {shipsSomething(order.lines) && <DamageNote orderId={order.id} />}
          </>
        )}
        {web && <View style={{ marginTop: 24, marginHorizontal: -20 }}><WebFooter /></View>}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  body: { padding: 20, gap: 14, paddingBottom: 32, maxWidth: 760, width: '100%', alignSelf: 'center' },
  okCard: { alignItems: 'center', gap: 8, backgroundColor: '#15803d', borderRadius: 24, padding: 20 },
  tick: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#86efac', alignItems: 'center', justifyContent: 'center' },
  okTitle: { fontSize: 26, fontWeight: '900', color: '#fff' },
  okSub: { fontSize: 14, fontWeight: '600', color: 'rgba(255,255,255,0.85)', textAlign: 'center', lineHeight: 21 },
  facts: { flexDirection: 'row', gap: 14, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, marginTop: 6 },
  factL: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '700' },
  factV: { color: '#fff', fontSize: 14, fontWeight: '900', marginTop: 2 },
  stitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 },
  stitleText: { fontSize: 18, fontWeight: '800', color: c.text },
  stitleSub: { fontSize: 13, fontWeight: '600', color: c.textMuted },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 24, padding: 18, gap: 12 },
  chead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 12 },
  cheadText: { fontSize: 15, fontWeight: '800', color: c.text },
  cid: { fontSize: 14, fontWeight: '900', color: c.text },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 100 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  obody: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  obox: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  oname: { fontSize: 14.5, fontWeight: '800', color: c.text },
  osub: { fontSize: 12.5, fontWeight: '600', color: c.textMuted, marginTop: 2, lineHeight: 18 },
  cfoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.surfaceAlt, padding: 14, borderRadius: 16 },
  cfootL: { fontSize: 13.5, fontWeight: '700', color: c.textMuted },
  cfootR: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cfootV: { fontSize: 15, fontWeight: '900', color: c.text },
  addr: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  miniBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  miniName: { fontSize: 13.5, fontWeight: '700', color: c.text },
  miniPrice: { fontSize: 13.5, fontWeight: '800', color: c.text },
  srow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  srowL: { fontSize: 13.5, fontWeight: '600', color: c.textMuted },
  srowR: { fontSize: 13.5, fontWeight: '800', color: c.text },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '900', color: c.text },
  emptyText: { fontSize: 13.5, fontWeight: '600', color: c.textMuted, textAlign: 'center' },
  go: { alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 16, backgroundColor: '#16a34a', paddingHorizontal: 24, marginTop: 6 },
  goText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  lnk: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  lnkText: { color: c.primary, fontWeight: '800', fontSize: 14 },
}));
