import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Check, ChevronRight, Clock, CircleCheck, Truck, ArrowLeft, MapPin, Receipt, CircleX, LifeBuoy, RotateCcw, Store, ShieldCheck } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { HaatOrder, OrderStatus, canCancel, haatOrders, linesCount, orderTrail, paidLine, productById, shipsSomething } from '../services/haat';
import { haatCart } from '../utils/haatCart';
import { haatTrack, messageSource } from '../utils/haatTrack';
import { showAlert } from '../utils/alert';
import { BottomSheet, DamageNote, HaatHeader, HelpSheet, ProductIcon, Skeleton, StatusTrail, fmt, items, rs, useTones } from '../components/haat/HaatUI';

const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// Puts the order's items back in the cart (app perks are bought on their own, so they are left out).
function buyAgain(o: HaatOrder, navigation: any) {
  const lines = o.lines.filter((l) => { const p = productById(l.id); return !!p && !p.perk; });
  if (!lines.length) { showAlert('Nothing to add', 'The items in this order are no longer in the store.'); return; }
  lines.forEach((l) => haatCart.set(l.id, haatCart.qty(l.id) + l.qty));
  haatTrack.buyAgain(lines.reduce((n, l) => n + l.qty, 0));
  navigation.navigate('HaatCart');
}

function useStatusLook() {
  const { isDark, colors } = useTheme();
  return (st: OrderStatus) => {
    if (st === 'Cancelled') return { bg: colors.dangerSoft, fg: colors.danger, Icon: CircleX };
    if (st === 'Shipped') return { bg: isDark ? '#3a3010' : '#fef9c3', fg: isDark ? '#fde68a' : '#a16207', Icon: Truck };
    if (st === 'Awaiting approval') return { bg: isDark ? '#3a3010' : '#fef9c3', fg: isDark ? '#fde68a' : '#a16207', Icon: ShieldCheck };
    if (st === 'Ready to collect') return { bg: isDark ? '#3a3010' : '#fef9c3', fg: isDark ? '#fde68a' : '#a16207', Icon: Store };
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

  useFocusEffect(useCallback(() => { haatTrack.screen('orders'); haatOrders.list().then((l) => { setOrders(l); setLoaded(true); }); }, []));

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
              <View style={{ flex: 1 }}>
                <Text style={s.factL}>{placed.fulfil === 'collect' ? 'Collect from' : placed.arriving ? 'Arriving' : 'Update'}</Text>
                <Text style={s.factV}>{placed.fulfil === 'collect' ? 'Our office' : placed.arriving || (placed.status === 'Active' ? 'Active now' : 'Photo from the NGO')}</Text>
              </View>
              <View style={{ flex: 1 }}><Text style={s.factL}>Order</Text><Text style={s.factV}>#{placed.id}</Text></View>
            </View>
          </View>
        )}
        {placed?.status === 'Awaiting approval' && (
          <View style={s.card}>
            <View style={s.addr}><ShieldCheck size={18} color={colors.textMuted} /><Text style={[s.cheadText, { flex: 1 }]}>Waiting for approval</Text></View>
            <Text style={s.osub}>Our team checks every order for this item before packing it. We will message you once it is approved. If it is not approved, our team will contact you.</Text>
          </View>
        )}
        {placed?.fulfil === 'collect' && (
          <View style={s.card}>
            <View style={s.addr}><Store size={18} color={colors.textMuted} /><Text style={[s.cheadText, { flex: 1 }]}>Collecting your order</Text></View>
            <Text style={s.osub}>We will message you when it is ready, with the office address and opening hours. Show your order ID #{placed.id} when you collect it.</Text>
          </View>
        )}
        {placed && shipsSomething(placed.lines) && <DamageNote orderId={placed.id} />}

        <View style={s.stitle}><Text style={s.stitleText}>{placed ? 'My store orders' : 'All orders'}</Text><Text style={s.stitleSub}>{orders.length} {orders.length === 1 ? 'order' : 'orders'}</Text></View>

        {!loaded && [0, 1].map((i) => (
          <View key={i} style={[s.card, { gap: 12 }]} accessibilityLabel="Loading orders" accessible>
            <Skeleton height={16} width="40%" />
            <View style={{ flexDirection: 'row', gap: 12 }}><Skeleton height={48} width={48} radius={14} /><View style={{ flex: 1, gap: 8 }}><Skeleton height={14} width="80%" /><Skeleton height={12} width="60%" /></View></View>
            <Skeleton height={44} radius={16} />
          </View>
        ))}

        {loaded && !orders.length && (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>No orders yet</Text>
            <Text style={s.emptyText}>Things you buy in Karma Haat show up here.</Text>
            <TouchableOpacity style={s.go} onPress={toStore}><Text style={s.goText}>Browse the store</Text></TouchableOpacity>
          </View>
        )}

        {orders.map((o) => {
          const first = productById(o.lines[0]?.id);
          const t = tones(first?.tone || 'g');
          const coins = o.pickupCoins + o.rewardCoins;
          const again = o.lines.some((l) => !productById(l.id)?.perk);
          return (
            <View key={o.id} style={s.card}>
            <TouchableOpacity style={{ gap: 12 }} onPress={() => navigation.navigate('HaatOrder', { id: o.id })} activeOpacity={0.85} accessibilityLabel={`Order ${o.id}, ${o.status}`}>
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
            {again && (
              <TouchableOpacity style={s.again} onPress={() => buyAgain(o, navigation)} activeOpacity={0.85} accessibilityLabel={`Buy again, order ${o.id}`}>
                <RotateCcw size={16} color={colors.primary} /><Text style={s.againText}>Buy again</Text>
              </TouchableOpacity>
            )}
            </View>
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
  const [helpOpen, setHelpOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const id: string = route?.params?.id;
  const cancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const o = await haatOrders.cancel(id);
      setOrder(o);
      setCancelOpen(false);
    } catch {
      showAlert('Could not cancel the order', 'Please try again.');
    } finally {
      setCancelling(false);
    }
  };
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HaatOrders'));

  useFocusEffect(useCallback(() => { haatTrack.screen('order'); haatOrders.get(id).then(setOrder); }, [id]));
  const src = messageSource(route?.params?.src);
  useEffect(() => { if (src) haatTrack.messageOpened(src, 'order'); }, [src]);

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
              {order.status === 'Cancelled' && (
                <View style={[s.cancelled, { backgroundColor: colors.dangerSoft }]}>
                  <CircleX size={18} color={colors.danger} />
                  <Text style={[s.cancelledText, { color: colors.danger }]}>You cancelled this order. It will not be shipped.</Text>
                </View>
              )}
              {!!order.arriving && <Text style={s.oname}>Arriving {order.arriving}</Text>}
              {!!order.address && (
                <View style={s.addr}><MapPin size={16} color={colors.textMuted} /><Text style={[s.osub, { flex: 1 }]}>{order.address}</Text></View>
              )}
              {order.fulfil === 'collect' && order.status !== 'Cancelled' && (
                <View style={s.addr}><Store size={16} color={colors.textMuted} /><Text style={[s.osub, { flex: 1 }]}>Collect from our office. We will message you the address and hours when it is ready.</Text></View>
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
              {!!order.deliveryCharge && <Text style={s.osub}>Includes home delivery of {rs(order.deliveryCharge)}</Text>}
            </View>

            <View style={s.actions}>
              <TouchableOpacity style={[s.act, s.actHelp]} onPress={() => setHelpOpen(true)} activeOpacity={0.85} accessibilityLabel="Need help with this order">
                <LifeBuoy size={18} color={colors.primary} /><Text style={[s.actText, { color: colors.primary }]}>Need help</Text>
              </TouchableOpacity>
              {canCancel(order) && (
                <TouchableOpacity style={[s.act, { borderColor: colors.danger }]} onPress={() => setCancelOpen(true)} activeOpacity={0.85} accessibilityLabel="Cancel order">
                  <CircleX size={18} color={colors.danger} /><Text style={[s.actText, { color: colors.danger }]}>Cancel order</Text>
                </TouchableOpacity>
              )}
            </View>
            {canCancel(order) && <Text style={s.hint}>You can cancel until the order is packed.</Text>}

            {shipsSomething(order.lines) && order.status !== 'Cancelled' && <DamageNote orderId={order.id} />}

            <HelpSheet visible={helpOpen} orderId={order.id} onClose={() => setHelpOpen(false)} />
            <BottomSheet visible={cancelOpen} title="Cancel this order?" onClose={() => setCancelOpen(false)}>
              <Text style={s.osub}>{order.name}. The order will not be packed or shipped. You cannot undo this.</Text>
              <TouchableOpacity style={[s.sheetBtn, { backgroundColor: colors.danger }, cancelling && { opacity: 0.6 }]} onPress={cancel} disabled={cancelling} activeOpacity={0.85}>
                <Text style={s.sheetBtnText}>{cancelling ? 'Cancelling' : 'Cancel order'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.sheetBtn, s.sheetBtnAlt]} onPress={() => setCancelOpen(false)} activeOpacity={0.85}>
                <Text style={[s.sheetBtnText, { color: colors.text }]}>Keep order</Text>
              </TouchableOpacity>
            </BottomSheet>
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
  again: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 100, borderWidth: 1.5, borderColor: '#16a34a' },
  againText: { color: c.primary, fontWeight: '800', fontSize: 14 },
  cancelled: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  cancelledText: { flex: 1, fontSize: 13, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10 },
  act: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 16, borderWidth: 1.5, backgroundColor: c.surface },
  actHelp: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  actText: { fontSize: 14.5, fontWeight: '900' },
  hint: { fontSize: 12, fontWeight: '600', color: c.textMuted, textAlign: 'center', marginTop: -6 },
  sheetBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 16 },
  sheetBtnAlt: { borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface },
  sheetBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  lnk: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  lnkText: { color: c.primary, fontWeight: '800', fontSize: 14 },
}));
