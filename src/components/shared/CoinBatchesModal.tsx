import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Modal, Pressable, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Recycle, Gift, Award, Users, Coins, RotateCcw, Wrench } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { KarmaCoin } from './KarmaCoin';
import { walletService, CoinBatch, Ledger } from '../../services/wallet';
import { formatExpiryDate, validTillLabel } from '../../utils/expiryDate';
import { formatNumber } from '../../utils/numberFormat';

const SOURCE: Record<string, { label: string; Icon: any; color: string }> = {
  PICKUP: { label: 'Pickup reward', Icon: Recycle, color: '#16a34a' },
  QUIZ: { label: 'Daily quiz', Icon: Award, color: '#7c3aed' },
  REFERRAL: { label: 'Referral', Icon: Users, color: '#2563eb' },
  WELCOME_BONUS: { label: 'Welcome bonus', Icon: Gift, color: '#d97706' },
  OPENING_BALANCE: { label: 'Earlier balance', Icon: Coins, color: '#0f766e' },
  REFUND: { label: 'Returned withdrawal', Icon: RotateCcw, color: '#0ea5e9' },
  ADJUSTMENT: { label: 'Support correction', Icon: Wrench, color: '#64748b' },
};

const FILTERS: { key: Ledger | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pickup', label: 'Pickup' },
  { key: 'reward', label: 'Reward' },
];

const PAGE = 20;

function expiryLine(b: CoinBatch): { text: string; tone: 'muted' | 'warn' | 'off' } {
  if (b.status === 'EXHAUSTED') return { text: 'All used', tone: 'off' };
  if (b.status === 'REVERSED') return { text: 'Reversed by support', tone: 'off' };
  if (b.status === 'FORFEITED') return { text: 'Forfeited', tone: 'off' };
  if (b.status === 'EXPIRED') return { text: b.expiryDate ? `Expired on ${formatExpiryDate(b.expiryDate)}` : 'Expired', tone: 'off' };
  if (b.neverExpires || !b.expiryDate) return { text: 'Never expires', tone: 'muted' };
  const label = validTillLabel(b.expiryDate);
  return { text: label, tone: label === 'Expires today' ? 'warn' : 'muted' };
}

// Each batch of coins with its expiry date, earliest first (GET /wallet/batches).
export function CoinBatchesModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Ledger | 'all'>('all');
  const [items, setItems] = useState<CoinBatch[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = async (nextPage: number, ledger: Ledger | 'all', append: boolean) => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await walletService.getBatches({ page: nextPage, limit: PAGE, ...(ledger === 'all' ? {} : { ledger }) });
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      setTotal(res.total);
      setPage(nextPage);
    } catch {
      setFailed(true);
      if (!append) setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) load(1, filter, false);
  }, [visible, filter]);

  const fit = { maxHeight: Platform.OS === 'web' ? height - 40 : height - insets.top - 24, paddingBottom: Platform.OS === 'web' ? 22 : insets.bottom + 16 };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, fit]}>
          <View style={s.titleRow}>
            <Text style={s.title}>Coin expiry details</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><X size={22} color={colors.textMuted} /></TouchableOpacity>
          </View>
          <Text style={s.hint}>Coins can be used until the end of their date (India time). Spending always uses the coins that expire first.</Text>

          <View style={s.filters}>
            {FILTERS.map((f) => (
              <TouchableOpacity key={f.key} style={[s.chip, filter === f.key && s.chipActive]} onPress={() => setFilter(f.key)} activeOpacity={0.8}>
                <Text style={[s.chipText, filter === f.key && s.chipTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={{ paddingBottom: 4 }}>
            {loading && items.length === 0 ? (
              <ActivityIndicator style={{ marginVertical: 32 }} color={colors.primary} />
            ) : failed && items.length === 0 ? (
              <Text style={s.empty}>Could not load your coins. Please check your connection and try again.</Text>
            ) : items.length === 0 ? (
              <Text style={s.empty}>No coins here yet.</Text>
            ) : (
              items.map((b) => {
                const meta = SOURCE[b.source] || { label: 'Coins', Icon: Coins, color: '#64748b' };
                const line = expiryLine(b);
                const used = b.remaining < b.credited;
                return (
                  <View key={b.id} style={[s.row, line.tone === 'off' && { opacity: 0.6 }]}>
                    <View style={[s.icon, { backgroundColor: `${meta.color}1a` }]}>
                      <meta.Icon size={18} color={meta.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowTitle} numberOfLines={1}>{meta.label}</Text>
                      <Text style={s.rowSub} numberOfLines={1}>{b.ledger === 'pickup' ? 'Pickup coins' : 'Reward coins'}</Text>
                      <Text style={[s.rowExpiry, line.tone === 'warn' && { color: '#d97706' }]}>{line.text}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <View style={s.amountRow}>
                        <Text style={s.amount}>{formatNumber(b.remaining)}</Text>
                        <KarmaCoin size={14} />
                      </View>
                      {used && <Text style={s.rowSub}>of {formatNumber(b.credited)}</Text>}
                    </View>
                  </View>
                );
              })
            )}
            {items.length > 0 && items.length < total && (
              <TouchableOpacity style={s.more} onPress={() => load(page + 1, filter, true)} disabled={loading} activeOpacity={0.8}>
                {loading ? <ActivityIndicator color={colors.primary} size="small" /> : <Text style={s.moreText}>Show more</Text>}
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', padding: Platform.OS === 'web' ? 20 : 0 },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderBottomLeftRadius: Platform.OS === 'web' ? 24 : 0,
    borderBottomRightRadius: Platform.OS === 'web' ? 24 : 0,
    padding: 22, maxWidth: 560, width: '100%', alignSelf: 'center',
  },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '900', color: c.text },
  hint: { fontSize: 12.5, color: c.textMuted, fontWeight: '600', lineHeight: 18, marginTop: 6 },
  filters: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 6 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 100, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt },
  chipActive: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  chipText: { fontSize: 12.5, fontWeight: '700', color: c.textMuted },
  chipTextActive: { color: c.primary },
  scroll: { flexGrow: 0, flexShrink: 1 },
  empty: { fontSize: 13, color: c.textMuted, fontWeight: '600', textAlign: 'center', marginVertical: 28, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border },
  icon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontWeight: '800', color: c.text },
  rowSub: { fontSize: 11.5, color: c.textFaint, fontWeight: '600', marginTop: 1 },
  rowExpiry: { fontSize: 12, color: c.textMuted, fontWeight: '700', marginTop: 3 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  amount: { fontSize: 15, fontWeight: '900', color: c.text },
  more: { alignSelf: 'center', marginTop: 12, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 100, borderWidth: 1, borderColor: c.border, minWidth: 110, alignItems: 'center' },
  moreText: { fontSize: 13, fontWeight: '800', color: c.primary },
}));
