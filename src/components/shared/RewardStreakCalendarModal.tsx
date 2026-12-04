import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Medal, ChevronLeft, ChevronRight, Truck, Trophy, Users } from 'lucide-react-native';
import { StatModal } from './StatModal';
import { useTheme, makeStyles } from '../../theme';
import { loadRewardStreakDays, RewardStreakDays } from '../../utils/rewardStreakDays';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const HITSLOP = { top: 8, bottom: 8, left: 8, right: 8 };

const ACTIVITY = {
  pickup: { Icon: Truck, color: '#f97316', label: 'Pickup' },
  quiz: { Icon: Trophy, color: '#9333ea', label: 'Daily quiz' },
  referral: { Icon: Users, color: '#2563eb', label: 'Referral' },
} as const;
const KINDS = ['pickup', 'quiz', 'referral'] as const;

function ymd(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Reward streak calendar: for each day, which of the three streak activities the
// user completed (pickup, daily quiz, referral). The streak count itself comes from
// the backend (GET /streak/status), the same number as the wallet badge.
export function RewardStreakCalendarModal({ visible, onClose, current, best }: {
  visible: boolean; onClose: () => void; current: number; best: number;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const today = new Date();
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [data, setData] = useState<RewardStreakDays | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const now = new Date();
    setView({ y: now.getFullYear(), m: now.getMonth() });
    let alive = true;
    setLoading(true);
    loadRewardStreakDays()
      .then((d) => { if (alive) setData(d); })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [visible]);

  const sets = {
    pickup: new Set(data?.pickup ?? []),
    quiz: new Set(data?.quiz ?? []),
    referral: new Set(data?.referral ?? []),
  };
  const todayStr = ymd(today.getFullYear(), today.getMonth(), today.getDate());
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const firstWeekday = new Date(view.y, view.m, 1).getDay();
  const isCurrentMonth = view.y === today.getFullYear() && view.m === today.getMonth();

  const goPrev = () => setView(v => (v.m === 0 ? { y: v.y - 1, m: 11 } : { y: v.y, m: v.m - 1 }));
  const goNext = () => { if (!isCurrentMonth) setView(v => (v.m === 11 ? { y: v.y + 1, m: 0 } : { y: v.y, m: v.m + 1 })); };

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const monthDays = cells.filter((d): d is number => !!d).map(d => ymd(view.y, view.m, d));
  const activeDays = monthDays.filter(ds => KINDS.some(k => sets[k].has(ds))).length;
  const countOf = (k: (typeof KINDS)[number]) => monthDays.filter(ds => sets[k].has(ds)).length;

  return (
    <StatModal visible={visible} onClose={onClose} title="Reward streak">
      <View style={s.summary}>
        <Medal size={26} color="#d97706" fill="#fde68a" strokeWidth={2.25} />
        <View style={{ flex: 1 }}>
          <Text style={s.summaryBig}>{current} {current === 1 ? 'day' : 'days'}</Text>
          <Text style={s.summarySub}>Current reward streak · best {best} {best === 1 ? 'day' : 'days'}</Text>
        </View>
      </View>
      <Text style={s.hint}>
        Complete a pickup, finish the daily quiz or get a referral credited on any day to keep your streak going. More than one on the same day counts as one day.
      </Text>

      <View style={s.navRow}>
        <TouchableOpacity onPress={goPrev} hitSlop={HITSLOP} accessibilityLabel="Previous month"><ChevronLeft size={20} color="#15803d" /></TouchableOpacity>
        <Text style={s.monthLabel}>{MONTHS[view.m]} {view.y}</Text>
        <TouchableOpacity onPress={goNext} disabled={isCurrentMonth} hitSlop={HITSLOP} accessibilityLabel="Next month">
          <ChevronRight size={20} color={isCurrentMonth ? colors.border : '#15803d'} />
        </TouchableOpacity>
      </View>

      <View style={s.weekRow}>
        {WEEKDAYS.map((w, i) => <Text key={i} style={s.weekDay}>{w}</Text>)}
      </View>

      <View style={s.grid}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={s.cell} />;
          const ds = ymd(view.y, view.m, d);
          const done = KINDS.filter(k => sets[k].has(ds));
          const label = done.length ? `${d}: ${done.map(k => ACTIVITY[k].label).join(', ')}` : `${d}: no activity`;
          return (
            <View key={i} style={s.cell} accessibilityLabel={label}>
              <View style={[s.dayInner, done.length > 0 && s.dayActive, ds === todayStr && s.todayRing]}>
                <Text style={done.length ? s.dateActive : s.datePlain}>{d}</Text>
                {done.length > 0 && (
                  <View style={s.iconRow}>
                    {done.map(k => { const { Icon, color } = ACTIVITY[k]; return <Icon key={k} size={9} color={color} strokeWidth={2.75} />; })}
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>

      {loading && !data && <ActivityIndicator style={{ marginTop: 8 }} color="#16a34a" />}

      <View style={s.legend}>
        {KINDS.map(k => {
          const { Icon, color, label } = ACTIVITY[k];
          return (
            <View key={k} style={s.legendItem}>
              <Icon size={14} color={color} strokeWidth={2.5} />
              <Text style={s.legendText}>{label} · {countOf(k)}</Text>
            </View>
          );
        })}
      </View>
      <Text style={s.footerText}>{activeDays} {activeDays === 1 ? 'streak day' : 'streak days'} in {MONTHS[view.m]}</Text>
    </StatModal>
  );
}

const useStyles = makeStyles((c) => ({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surfaceAlt, borderRadius: 14, padding: 12 },
  summaryBig: { fontSize: 20, fontWeight: '900', color: c.text },
  summarySub: { fontSize: 12, fontWeight: '600', color: c.textMuted, marginTop: 2 },
  hint: { fontSize: 12, fontWeight: '500', color: c.textMuted, lineHeight: 17, marginTop: 10, marginBottom: 12 },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  monthLabel: { fontSize: 15, fontWeight: '800', color: c.text },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekDay: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700', color: c.textFaint },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', height: 48, alignItems: 'center', justifyContent: 'center' },
  dayInner: { width: 40, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayActive: { backgroundColor: c.primarySoft },
  todayRing: { borderWidth: 2, borderColor: '#16a34a' },
  dateActive: { fontSize: 13, fontWeight: '900', color: c.text },
  datePlain: { fontSize: 13, fontWeight: '600', color: c.textFaint },
  iconRow: { flexDirection: 'row', gap: 2 },
  legend: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { fontSize: 12, fontWeight: '700', color: c.textMuted },
  footerText: { fontSize: 12, fontWeight: '700', color: c.textMuted, marginTop: 8, textAlign: 'center' },
}));
