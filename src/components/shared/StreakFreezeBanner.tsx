import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Snowflake, Info, CalendarDays, Clock } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { KarmaCoin } from './KarmaCoin';
import { FrostPanel } from './FrostPanel';
import { streakService, StreakStatus } from '../../services/streak';
import { showAlert } from '../../utils/alert';
import { STREAK_FREEZE_COST } from '../../utils/streakTiers';
import { formatNumber } from '../../utils/numberFormat';

const showDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// Shown on Home and in the wallet, only on the day after a missed day, when the streak can
// still be frozen (KAR-1335). Pass rewardCoins as null while the balance isn't known: the
// backend then decides. With too few coins the button is paler; tapping it says how many
// more are needed.
export function StreakFreezeBanner({ streak, rewardCoins, onFrozen }: {
  streak: StreakStatus;
  rewardCoins: number | null;
  onFrozen: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const missedOn = streak.atRiskForDate;
  const streakDays = streak.currentStreak;
  const canAfford = rewardCoins === null || rewardCoins >= STREAK_FREEZE_COST;

  const onFreeze = async () => {
    if (busy) return;
    if (rewardCoins !== null && rewardCoins < STREAK_FREEZE_COST) {
      showAlert('Not enough reward coins', `A streak freeze costs ${formatNumber(STREAK_FREEZE_COST)} reward coins. You have ${formatNumber(rewardCoins)}, so you need ${formatNumber(STREAK_FREEZE_COST - rewardCoins)} more.`);
      return;
    }
    setBusy(true);
    try {
      await streakService.purchaseFreeze();
      showAlert('Streak saved!', 'Your reward streak is protected. Keep it going today with a quiz, a pickup or a referral.');
      await onFrozen();
    } catch (error: any) {
      showAlert('Could not freeze streak', error?.response?.data?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const { isDark } = useTheme();
  const wide = useWindowDimensions().width >= 700;
  const how = isDark
    ? { bg: '#04180a', line: '#4f7482', accent: '#a9d3e4', text: '#ffffff' }
    : { bg: '#ffffff', line: '#b4d5e3', accent: '#24698a', text: '#17333f' };

  return (
    <View>
      <FrostPanel style={[s.panel, !wide && { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={s.main}>
          <View style={s.icon}><Snowflake size={30} color="#2c7da0" strokeWidth={2.2} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>You missed {missedOn ? showDate(missedOn) : 'a day'}</Text>
            <Text style={s.text}>
              Freeze your streak today, before any other activity, or your {streakDays} {streakDays === 1 ? 'day' : 'days'} will be lost.
            </Text>
          </View>
        </View>
        <TouchableOpacity style={[s.btn, !canAfford && s.btnOff]} onPress={onFreeze} disabled={busy} activeOpacity={0.85} accessibilityRole="button">
          {busy ? <ActivityIndicator size="small" color="#ffffff" /> : (
            <>
              <Snowflake size={17} color={canAfford ? '#ffffff' : '#1f4657'} strokeWidth={2.6} />
              <Text style={[s.btnText, !canAfford && { color: '#1f4657' }]}>Freeze Streak</Text>
            </>
          )}
        </TouchableOpacity>
      </FrostPanel>

      <View style={[s.how, { backgroundColor: how.bg, borderColor: how.line }, !wide && { flexDirection: 'column', alignItems: 'flex-start', gap: 10 }]}>
        <View style={s.howItem}><Info size={18} color={how.accent} /><Text style={[s.howTitle, { color: how.accent }]}>How it Works:</Text></View>
        <View style={s.howItem}><CalendarDays size={18} color={how.accent} /><Text style={[s.howText, { color: how.text }]}>Covers 1 missed day</Text></View>
        <View style={s.howItem}><KarmaCoin size={18} /><Text style={[s.howText, { color: how.text }]}>Costs {formatNumber(STREAK_FREEZE_COST)} reward coins</Text></View>
        <View style={s.howItem}><Clock size={18} color={how.accent} /><Text style={[s.howText, { color: how.text }]}>Only the day after a miss</Text></View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // Dark slate text on ice: the panel is pale in both themes.
  panel: { flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 18, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 16 },
  main: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#f6fbfd', borderWidth: 1, borderColor: '#b4d5e3', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16.5, fontWeight: '900', color: '#17333f' },
  text: { fontSize: 13, fontWeight: '700', lineHeight: 18, marginTop: 2, color: '#2f4d5b' },
  btn: { minHeight: 46, borderRadius: 23, borderWidth: 1, borderColor: '#1c5a78', backgroundColor: '#24698a', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  btnOff: { backgroundColor: '#9cc4d6', borderColor: '#82b1c6' },
  btnText: { fontSize: 15, fontWeight: '900', color: '#ffffff' },
  how: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11, marginTop: 10 },
  howItem: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  howTitle: { fontSize: 13.5, fontWeight: '900' },
  howText: { flexShrink: 1, fontSize: 12.5, fontWeight: '600', lineHeight: 17 },
});
