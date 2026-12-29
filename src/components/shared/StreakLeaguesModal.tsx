import React from 'react';
import { Modal, View, Text, ScrollView, TouchableOpacity, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Truck, Leaf, Users, Check, Lock, Flame, Info, Crown, Medal } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { LeagueBadge } from './LeagueBadge';
import { StreakStatus } from '../../services/streak';
import { STREAK_TIERS, STREAK_CHALLENGE_DAYS, PICKUP_RATE, tierByName } from '../../utils/streakTiers';

const web = Platform.OS === 'web';
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

// The ticket's design is dark green; light mode keeps the same layout on light greens.
const DARK = {
  sheet: '#07130b', text: '#ffffff', muted: '#c3d3c7', line: '#2f7a3a', soft: '#1d3a24', panel: '#04180a',
  done: '#07351a', doneText: '#c9f7a4', now: '#3d5a34', nowLine: '#c3f77a', locked: '#101a13', lockedLine: '#3b4a3f',
  track: '#263829', fill: '#30d033', best: '#6abf5e', yellow: '#fde047',
};
const LIGHT: typeof DARK = {
  sheet: '#ffffff', text: '#0f2416', muted: '#4b6152', line: '#86c993', soft: '#d5e8d9', panel: '#f4fbf5',
  done: '#e6f7e9', doneText: '#14532d', now: '#eefbd9', nowLine: '#65a30d', locked: '#f3f5f4', lockedLine: '#d3dad5',
  track: '#d9e5dc', fill: '#22b02a', best: '#15803d', yellow: '#a16207',
};

// Rate pill colours per league: [background, text] in dark mode, then in light mode.
const PILL: Record<string, [string, string, string, string]> = {
  'Eco Starter': ['#5c4708', '#ffe08a', '#fdf0c4', '#7a5600'],
  'Eco Rider': ['#3a4a40', '#e2ebe5', '#e4eae6', '#3c4b42'],
  'Eco Warrior': ['#6b4600', '#ffc21a', '#ffe9b8', '#8a5200'],
  'Eco Crusader': ['#0b4a68', '#5fd0ff', '#d3effc', '#075985'],
  'Eco Champion': ['#4c1471', '#ffffff', '#ead9fb', '#5b21b6'],
  'Eco Guardian': ['#54221c', '#ff8f85', '#fde0dd', '#a32018'],
};

// Reward Streak & Leagues (KAR-1335): where the user is in the 365-day challenge and
// the six leagues. Everything about the user comes from GET /streak/status.
export function StreakLeaguesModal({ visible, onClose, streak }: {
  visible: boolean;
  onClose: () => void;
  streak: StreakStatus | null;
}) {
  const { isDark } = useTheme();
  const c = isDark ? DARK : LIGHT;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 700;

  const current = streak?.currentStreak ?? 0;
  const best = streak?.longestStreak ?? 0;
  const league = tierByName(streak?.tier);
  const rate = streak?.rewardRate ?? league.rate;
  const next = STREAK_TIERS[STREAK_TIERS.indexOf(league) + 1];
  const total = streak?.challengeDays ?? STREAK_CHALLENGE_DAYS;
  const remaining = Math.max(0, total - current);

  const pill = (name: string) => {
    const p = PILL[name];
    return isDark ? { bg: p[0], fg: p[1] } : { bg: p[2], fg: p[3] };
  };
  const divider = <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: c.line, opacity: 0.7 }} />;

  const yourLeague = (
    <View style={[s.cell, wide && { flex: 1.35 }]}>
      <LeagueBadge name={league.name} size={wide ? 80 : 72} />
      <View style={{ flexShrink: 1 }}>
        <Text style={[s.cellLabel, { color: c.muted }]}>Your League</Text>
        <Text style={[s.cellStrong, { color: c.text }]}>{league.name}</Text>
        <View style={[s.ratePill, { backgroundColor: pill(league.name).bg }]}>
          <Text style={[s.ratePillText, { color: pill(league.name).fg }]}>{rate} KarmaCoins = ₹1</Text>
        </View>
      </View>
    </View>
  );
  const streakCell = (
    <View style={s.cell}>
      <Flame size={wide ? 38 : 26} color="#f9541c" fill="#ffb13d" strokeWidth={2.2} />
      <View style={{ flexShrink: 1 }}>
        <Text style={[s.cellStrong, { color: c.text }, !wide && { fontSize: 14 }]}>{current} / {total} days</Text>
        <Text style={[s.cellLabel, { color: c.muted }]}>Current Streak</Text>
      </View>
    </View>
  );
  const nextCell = (
    <View style={s.cell}>
      {next ? (
        <>
          {next.name === 'Eco Guardian' ? <Crown size={wide ? 38 : 28} color="#e0a800" fill="#ffc21a" strokeWidth={2} /> : <LeagueBadge name={next.name} size={wide ? 46 : 38} />}
          <View style={{ flexShrink: 1 }}>
            <Text style={[s.cellLabel, { color: c.muted }]}>Next League</Text>
            <Text style={[s.cellStrong, { color: c.text }]}>{next.name}</Text>
            <Text style={[s.cellLabel, { color: c.text }]}>in <Text style={{ color: c.yellow, fontWeight: '900' }}>{days(next.minDay - current)}</Text></Text>
          </View>
        </>
      ) : (
        <>
          <Crown size={32} color="#e0a800" fill="#ffc21a" strokeWidth={2} />
          <Text style={[s.cellStrong, { color: c.text, flexShrink: 1 }]}>You're in the top league</Text>
        </>
      )}
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { backgroundColor: c.sheet, borderColor: c.soft, maxHeight: web ? height - 28 : height - insets.top - 24 }]}>
          <View style={s.titleRow}>
            <Medal size={wide ? 30 : 26} color="#ea4a1f" fill="#ffc21a" strokeWidth={2.2} />
            <Text role="heading" aria-level={2} style={[s.title, { color: c.text }, !wide && { fontSize: 19 }]}>Reward Streak & Leagues</Text>
            <TouchableOpacity onPress={onClose} style={s.closeBtn} accessibilityRole="button" accessibilityLabel="Close">
              <X size={22} color={c.text} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
            <View style={[s.topRow, !wide && { flexDirection: 'column', alignItems: 'stretch', gap: 10 }]}>
              <View style={s.activities}>
                <View style={s.activity}><Truck size={21} color="#f08a24" strokeWidth={2.2} /><Text style={[s.activityText, { color: c.text }]}>Pickup</Text></View>
                <View style={s.activity}><Leaf size={20} color="#2f9e3a" fill="#5fce58" strokeWidth={2} /><Text style={[s.activityText, { color: c.text }]}>Quiz</Text></View>
                <View style={s.activity}><Users size={21} color="#2a9df0" strokeWidth={2.2} /><Text style={[s.activityText, { color: c.text }]}>Refer</Text></View>
              </View>
              {wide && <View style={{ width: 1, height: 28, backgroundColor: c.line, opacity: 0.7 }} />}
              <View style={[s.infoRow, wide && { width: 270 }]}>
                <View style={{ flexShrink: 0 }}><Info size={18} color={c.text} /></View>
                <Text style={[s.infoText, { color: c.text }]}>Do any one of these every day to keep your streak and earn better rewards.</Text>
              </View>
            </View>

            {/* Where the user is now */}
            <View style={[s.box, { borderColor: c.line, backgroundColor: c.panel }]}>
              {wide ? (
                <View style={s.cells}>{yourLeague}{divider}{streakCell}{divider}{nextCell}</View>
              ) : (
                <>
                  {yourLeague}
                  <View style={{ height: 1, backgroundColor: c.line, opacity: 0.5, marginVertical: 12 }} />
                  <View style={s.cells}>{streakCell}{divider}{nextCell}</View>
                </>
              )}
              <View style={[s.track, { backgroundColor: c.track }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: Math.min(current, total) }}>
                <View style={[s.fill, { backgroundColor: c.fill, width: `${Math.min(1, current / total) * 100}%` }]} />
              </View>
              <View style={s.trackLabels}>
                <Text style={[s.trackText, { color: c.text }]}>Day 1</Text>
                <Text style={[s.trackText, { color: c.text }]}>{remaining > 0 ? `${days(remaining)} remaining` : 'Challenge complete'}</Text>
                <Text style={[s.trackText, { color: c.text }]}>Day {total}</Text>
              </View>
            </View>

            {/* All six leagues */}
            <View style={s.sectionRow}>
              <View style={[s.rule, { backgroundColor: c.line }]} />
              <View style={{ transform: [{ scaleX: -1 }] }}><Leaf size={17} color="#2f9e3a" fill="#5fce58" /></View>
              <Text style={[s.section, { color: c.text }]}>Your League Journey</Text>
              <Leaf size={17} color="#2f9e3a" fill="#5fce58" />
              <View style={[s.rule, { backgroundColor: c.line }]} />
            </View>
            <View style={s.grid}>
              {STREAK_TIERS.map((t) => {
                const state = t === league ? 'current' : current >= t.minDay ? 'done' : 'locked';
                const look = state === 'current'
                  ? { backgroundColor: c.now, borderColor: c.nowLine, borderWidth: 2, boxShadow: `0px 0px 14px ${c.nowLine}88` }
                  : state === 'done' ? { backgroundColor: c.done, borderColor: c.line } : { backgroundColor: c.locked, borderColor: c.lockedLine };
                const [eco, ...rest] = t.name.split(' ');
                return (
                  <View
                    key={t.name}
                    style={[s.card, { width: wide ? '15.6%' : '31.6%' }, look]}
                    accessible
                    accessibilityLabel={`${t.name}, day ${t.minDay} to ${t.maxDay}, ${t.rate} coins = ₹1, ${state === 'done' ? 'completed' : state === 'current' ? 'current league' : 'locked'}`}
                  >
                    {state === 'done' && <View style={[s.corner, { backgroundColor: '#9ae85c' }]}><Check size={12} color="#0a1f0e" strokeWidth={3.5} /></View>}
                    {state === 'locked' && <View style={[s.corner, { backgroundColor: c.lockedLine }]}><Lock size={10} color={c.text} strokeWidth={2.75} /></View>}
                    <LeagueBadge name={t.name} size={62} />
                    <Text style={[s.cardName, { color: state === 'done' ? c.doneText : c.text }]}>{eco}{'\n'}{rest.join(' ')}</Text>
                    <Text style={[s.cardDays, { color: c.text }]}>Day {t.minDay} – {t.maxDay}</Text>
                    <View style={[s.cardPill, { backgroundColor: pill(t.name).bg }]}><Text style={[s.cardPillText, { color: pill(t.name).fg }]}>{t.rate} : 1</Text></View>
                  </View>
                );
              })}
            </View>
            <View style={s.noteRow}>
              <View style={{ flexShrink: 0, marginTop: 1 }}><Info size={16} color={c.muted} /></View>
              <Text style={[s.note, { color: c.muted }]}>
                The longer your streak runs, the better the rate for your reward coins. 100 : 1 means 100 reward coins = ₹1. Pickup coins are always {PICKUP_RATE} : 1. Several activities on one day count as one.
              </Text>
            </View>
          </ScrollView>

          <Text style={[s.footer, { color: c.best, borderTopColor: c.soft, paddingBottom: web ? 14 : insets.bottom + 12 }]}>
            Streak: {days(current)}  •  Best: {days(best)}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  // Web: centered dialog. Phones: bottom sheet.
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: web ? 'center' : 'flex-end', alignItems: 'center', padding: web ? 12 : 0 },
  sheet: { width: '100%', maxWidth: 740, borderWidth: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: web ? 24 : 0, borderBottomRightRadius: web ? 24 : 0, overflow: 'hidden' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8 },
  title: { flex: 1, fontSize: 21, fontWeight: '900' },
  closeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 16, paddingBottom: 14 },

  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginBottom: 12 },
  activities: { flexDirection: 'row', gap: 20 },
  activity: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  activityText: { fontSize: 14.5, fontWeight: '800' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  infoText: { flex: 1, fontSize: 12.5, fontWeight: '600', lineHeight: 17 },

  box: { borderWidth: 1, borderRadius: 18, padding: 14 },
  cells: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cell: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  cellLabel: { fontSize: 13, fontWeight: '600', lineHeight: 19 },
  cellStrong: { fontSize: 15, fontWeight: '900', lineHeight: 21 },
  ratePill: { alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, marginTop: 3 },
  ratePillText: { fontSize: 12, fontWeight: '800' },
  track: { height: 16, borderRadius: 8, overflow: 'hidden', marginTop: 14 },
  fill: { height: 16, borderRadius: 8 },
  trackLabels: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  trackText: { fontSize: 13, fontWeight: '700' },

  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18, marginBottom: 12 },
  rule: { flex: 1, height: 1, opacity: 0.8 },
  section: { fontSize: 17, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  card: { alignItems: 'center', borderWidth: 1, borderRadius: 15, paddingTop: 12, paddingBottom: 11, paddingHorizontal: 3 },
  corner: { position: 'absolute', zIndex: 2, top: 5, right: 5, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cardName: { fontSize: 14, fontWeight: '900', lineHeight: 18, textAlign: 'center', marginTop: 5 },
  cardDays: { fontSize: 11.5, fontWeight: '600', marginTop: 5 },
  cardPill: { borderRadius: 20, minWidth: 68, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, marginTop: 7 },
  cardPillText: { fontSize: 13, fontWeight: '900' },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 12, paddingHorizontal: 4 },
  note: { flex: 1, fontSize: 12, fontWeight: '600', lineHeight: 18 },

  footer: { fontSize: 14, fontWeight: '900', textAlign: 'center', paddingTop: 12, borderTopWidth: 1 },
});
