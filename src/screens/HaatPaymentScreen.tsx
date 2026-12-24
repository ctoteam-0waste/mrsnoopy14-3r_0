import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Platform } from 'react-native';
import { CircleX, Clock, CreditCard, ShieldCheck } from 'lucide-react-native';
import { makeStyles, useTheme } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { HAAT_API_READY, OrderDraft, haatOrders, haatPayment, linesCount, linesTotal } from '../services/haat';
import { haatCart } from '../utils/haatCart';
import { haatTrack } from '../utils/haatTrack';
import { showAlert } from '../utils/alert';
import { HaatHeader, fmt, rs } from '../components/haat/HaatUI';

type Phase = 'ready' | 'paying' | 'pending' | 'failed';
type Outcome = 'success' | 'fail' | 'pending';

// Saves the order and opens the order placed view. Used after a payment succeeds, and for coins-only orders.
export async function completeOrder(draft: OrderDraft, fromCart: boolean, navigation: any) {
  const order = await haatOrders.place(draft);
  const method = draft.cash ? (draft.pickupCoins || draft.rewardCoins ? 'coins_and_' + draft.cashMethod : draft.cashMethod || 'upi') : 'coins';
  haatTrack.orderPlaced(linesCount(draft.lines), linesTotal(draft.lines), method);
  if (fromCart) haatCart.clear();
  haatPayment.clear();
  navigation.reset({ index: 1, routes: [{ name: 'App', params: { screen: 'Store' } }, { name: 'HaatOrders', params: { placed: order.id } }] });
}

export function HaatPayScreen({ navigation }: any) {
  const s = useStyles();
  const { colors } = useTheme();
  const web = Platform.OS === 'web';
  const pending = haatPayment.current();
  const [phase, setPhase] = useState<Phase>('ready');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const toCheckout = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HaatCart'));

  if (!pending) {
    return (
      <View style={s.root}>
        <HaatHeader title="Payment" onBack={() => navigation.navigate('HaatCart')} />
        <View style={s.center}>
          <Text style={s.title}>This payment is no longer open</Text>
          <Text style={s.sub}>Nothing was charged. Go back to your cart to place the order again.</Text>
          <TouchableOpacity style={s.go} onPress={() => navigation.navigate('HaatCart')}><Text style={s.goText}>Back to cart</Text></TouchableOpacity>
        </View>
      </View>
    );
  }

  const { draft, fromCart } = pending;
  const how = draft.cashMethod === 'card' ? 'card' : 'UPI';
  const coins = draft.pickupCoins + draft.rewardCoins;

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await completeOrder(draft, fromCart, navigation);
    } catch {
      busy.current = false;
      setPhase('failed');
      showAlert('Could not place the order', 'Your payment went through, but the order was not saved. Please contact support with your payment details.');
    }
  };

  // Until Razorpay is connected (KAR-1246), the shopper picks what the sample payment does.
  const pay = (outcome: Outcome) => {
    setPhase('paying');
    timer.current = setTimeout(() => {
      if (outcome === 'success') finish();
      else setPhase(outcome === 'fail' ? 'failed' : 'pending');
    }, 1200);
  };

  const summary = (
    <View style={s.card}>
      <View style={s.srow}><Text style={s.srowL}>To pay by {how}</Text><Text style={s.big}>{rs(draft.cash)}</Text></View>
      {coins > 0 && <Text style={s.sub}>Plus {fmt(coins)} coins, taken from your wallet only when the payment succeeds.</Text>}
    </View>
  );

  return (
    <View style={s.root}>
      <HaatHeader title="Payment" onBack={phase === 'paying' ? () => {} : toCheckout} />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {phase === 'ready' && (
          <>
            {summary}
            <View style={s.card}>
              <View style={s.row}><ShieldCheck size={20} color={colors.primary} /><Text style={[s.sub, { flex: 1 }]}>Payments are handled by Razorpay. We never see your card or UPI PIN.</Text></View>
              {HAAT_API_READY ? (
                <TouchableOpacity style={s.go} onPress={() => pay('success')} activeOpacity={0.85}>
                  <CreditCard size={18} color="#fff" /><Text style={s.goText}>Pay {rs(draft.cash)}</Text>
                </TouchableOpacity>
              ) : (
                <>
                  <Text style={s.label}>Sample payment (Razorpay is not connected yet)</Text>
                  <TouchableOpacity style={s.go} onPress={() => pay('success')} activeOpacity={0.85}><Text style={s.goText}>Pay {rs(draft.cash)}: payment succeeds</Text></TouchableOpacity>
                  <TouchableOpacity style={[s.go, s.goAlt]} onPress={() => pay('fail')} activeOpacity={0.85}><Text style={[s.goText, { color: colors.text }]}>Payment fails</Text></TouchableOpacity>
                  <TouchableOpacity style={[s.go, s.goAlt]} onPress={() => pay('pending')} activeOpacity={0.85}><Text style={[s.goText, { color: colors.text }]}>Payment stays pending</Text></TouchableOpacity>
                </>
              )}
            </View>
          </>
        )}

        {phase === 'paying' && (
          <View style={s.center} accessibilityLiveRegion="polite">
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={s.title}>Confirming your payment</Text>
            <Text style={s.sub}>Please do not close the app or go back.</Text>
          </View>
        )}

        {phase === 'pending' && (
          <View style={s.card} accessibilityLiveRegion="polite">
            <View style={[s.icon, { backgroundColor: colors.surfaceAlt }]}><Clock size={30} color={colors.textMuted} /></View>
            <Text style={s.title}>Payment pending</Text>
            <Text style={s.sub}>We are waiting for your bank to confirm the payment of {rs(draft.cash)}. This can take a few minutes.</Text>
            <Text style={s.sub}>If the money left your account, your order is placed as soon as the bank confirms. If it does not confirm, the money goes back to you. We will send you a message either way.</Text>
            <TouchableOpacity style={s.go} onPress={() => pay('success')} activeOpacity={0.85}><Text style={s.goText}>Check again</Text></TouchableOpacity>
            <TouchableOpacity style={[s.go, s.goAlt]} onPress={() => navigation.navigate('App', { screen: 'Store' })} activeOpacity={0.85}><Text style={[s.goText, { color: colors.text }]}>Back to the store</Text></TouchableOpacity>
          </View>
        )}

        {phase === 'failed' && (
          <View style={s.card} accessibilityLiveRegion="polite">
            <View style={[s.icon, { backgroundColor: colors.dangerSoft }]}><CircleX size={30} color={colors.danger} /></View>
            <Text style={s.title}>Payment failed</Text>
            <Text style={s.sub}>No order was placed and no money was taken.{coins > 0 ? ' Your coins are still in your wallet.' : ''}</Text>
            <TouchableOpacity style={s.go} onPress={() => setPhase('ready')} activeOpacity={0.85}><Text style={s.goText}>Try again</Text></TouchableOpacity>
            <TouchableOpacity style={[s.go, s.goAlt]} onPress={toCheckout} activeOpacity={0.85}><Text style={[s.goText, { color: colors.text }]}>Change how you pay</Text></TouchableOpacity>
          </View>
        )}

        {web && <View style={{ marginTop: 24, marginHorizontal: -20 }}><WebFooter /></View>}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  body: { padding: 20, gap: 14, paddingBottom: 32, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 24, padding: 18, gap: 12 },
  center: { alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 20 },
  icon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '900', color: c.text },
  sub: { fontSize: 13.5, fontWeight: '600', color: c.textMuted, lineHeight: 20 },
  label: { fontSize: 12.5, fontWeight: '800', color: c.textMuted, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  srow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  srowL: { fontSize: 14, fontWeight: '700', color: c.text },
  big: { fontSize: 22, fontWeight: '900', color: c.text },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 16, backgroundColor: '#16a34a', paddingHorizontal: 16, alignSelf: 'stretch' },
  goAlt: { backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.border },
  goText: { color: '#fff', fontSize: 15, fontWeight: '900' },
}));
