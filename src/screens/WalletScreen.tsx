import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StatusBar, ActivityIndicator, Platform, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, makeStyles } from '../theme';
import { WebFooter } from '../components/shared/WebFooter';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowDownLeft, ArrowUpRight, Heart, History, Clock, Medal, Snowflake, Recycle, Gift, Award, X, ChevronRight, Info, Truck, Trophy, Users, Hourglass, RotateCcw, CalendarClock } from 'lucide-react-native';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { CoinShower } from '../components/shared/CoinShower';
import { isDiwaliSeason } from '../utils/festive';
import { DiwaliHeaderDecor, DiwaliCoinRangoli, DiwaliGoldBorder, DiwaliShimmerText, useDiwaliOncePerTab, DiwaliBackdrop } from '../components/festive/Diwali';
import { profileService } from '../services/profile';
import { streakService, StreakStatus } from '../services/streak';
import { showRedeemInfoNow, isRedeemLive } from '../utils/redeemInfo';
import { showAlert } from '../utils/alert';
import { PICKUP_RATE, STREAK_FREEZE_COST, STREAK_TIERS, tierByName, rupeesFor, formatRupees, LedgerType } from '../utils/streakTiers';
import { formatNumber } from '../utils/numberFormat';
import { RewardStreakCalendarModal } from '../components/shared/RewardStreakCalendarModal';
import { CoinBatchesModal } from '../components/shared/CoinBatchesModal';
import { walletService, WalletSummary, expiringWindow } from '../services/wallet';
import { formatExpiryDate, validTillLabel } from '../utils/expiryDate';
import { festiveHeaderColors, festiveEdge } from '../theme/festival';
import { FestiveHeaderDecor, FestiveTicker } from '../components/festive/Festival';

const showWithdrawInfo = () => showRedeemInfoNow();

// Per-source icon for the transaction list. Historical rows have no `source`.
const TX_LABEL: Record<string, string> = { EXPIRY: 'Coins expired', REVERSAL: 'Coins reversed' };
const coinWord = (n: number) => (n === 1 ? 'coin' : 'coins');

function txSourceIcon(source?: string, isCredit?: boolean) {
  switch (source) {
    case 'PICKUP': return <Recycle size={20} color="#16a34a" />;
    case 'QUIZ': return <Award size={20} color="#7c3aed" />;
    case 'REFERRAL': case 'WELCOME_BONUS': return <Gift size={20} color="#d97706" />;
    case 'STREAK_FREEZE': return <Snowflake size={20} color="#0ea5e9" />;
    case 'EXPIRY': return <Hourglass size={20} color="#94a3b8" />;
    case 'REVERSAL': return <RotateCcw size={20} color="#e11d48" />;
    case 'TRANSFER': return isCredit ? <ArrowDownLeft size={20} color="#16a34a" /> : <ArrowUpRight size={20} color="#d97706" />;
    default: return isCredit ? <ArrowDownLeft size={20} color="#16a34a" /> : <ArrowUpRight size={20} color="#e11d48" />;
  }
}

export function WalletScreen({ navigation, route }: any) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Bottom sheets stay below the status bar and clear the home indicator; their body scrolls.
  const sheetFit = { maxHeight: Platform.OS === 'web' ? height - 40 : height - insets.top - 24, paddingBottom: Platform.OS === 'web' ? 22 : insets.bottom + 16 };
  const diwali = isDiwaliSeason();
  // Diwali: gold coins shower down the first time the wallet opens in a tab.
  const diwaliShower = useDiwaliOncePerTab('kvDiwaliWalletShower') && diwali;
  const [showShower, setShowShower] = useState(diwaliShower);
  const { colors, isDark } = useTheme();
  const [pickupCoins, setPickupCoins] = useState(0);
  const [rewardCoins, setRewardCoins] = useState(0);
  // lifetime = totalCoinsEarned — never decreases on redeem
  const [lifetime, setLifetime] = useState(0);
  const [streak, setStreak] = useState<StreakStatus | null>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [freezing, setFreezing] = useState(false);
  const [ledgerPickerVisible, setLedgerPickerVisible] = useState(false);
  const [tierModalVisible, setTierModalVisible] = useState(false);
  const [rewardCalVisible, setRewardCalVisible] = useState(false);
  const [coinInfo, setCoinInfo] = useState<LedgerType | null>(null);
  // Coin expiry. null (or onCoinBatches false) = no expiry UI, today's wallet.
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [batchesVisible, setBatchesVisible] = useState(false);

  // The latest good summary survives a failed refetch, and only the newest
  // fetch may update the screen (focus and mount can overlap).
  const summaryRef = useRef<WalletSummary | null>(null);
  const fetchSeq = useRef(0);

  const fetchWalletData = async () => {
    const seq = ++fetchSeq.current;
    try {
      const [profileData, txData, streakData, walletData]: [any, any, StreakStatus | null, WalletSummary | null] = await Promise.all([
        profileService.getProfile().catch(() => ({})),
        profileService.getTransactionHistory().catch(() => []),
        streakService.getStatus().catch(() => null),
        walletService.getSummary().catch(() => summaryRef.current),
      ]);
      if (seq !== fetchSeq.current) return;
      summaryRef.current = walletData;
      const reward = profileData.rewardCoins ?? profileData.coins ?? profileData.balance ?? 0;
      // `available` leaves out coins past their date that the midnight job hasn't
      // removed yet, so it wins over the profile's numbers when the server has it.
      const pickup = walletData ? walletData.available.pickup : (profileData.pickupCoins ?? 0);
      const rewardNow = walletData ? walletData.available.reward : reward;
      setPickupCoins(pickup);
      setRewardCoins(rewardNow);
      setLifetime(walletData?.totalEarned ?? profileData.totalCoinsEarned ?? (profileData.pickupCoins ?? 0) + reward);
      setSummary(walletData);
      setStreak(streakData);
      setTransactions(Array.isArray(txData) ? txData : []);
    } catch (error) {
      console.error('Wallet fetch error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', fetchWalletData);
    fetchWalletData();
    return unsubscribe;
  }, [navigation]);

  // A coin notification opened the wallet while it was already showing.
  const openedAt = route?.params?.at;
  useEffect(() => {
    if (openedAt) fetchWalletData();
  }, [openedAt]);

  const expiry = summary?.onCoinBatches ? summary : null;
  const soon = expiry?.expiringSoon?.amount ? expiry.expiringSoon : null;
  const pending = summary?.pending ?? 0;

  // Tabs stay mounted, so the wallet kept its scroll position. Go back to the top
  // when the user switches to another tab, but not when a screen such as
  // Withdrawals is opened on top (coming back from it keeps the place).
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => navigation.addListener('blur', () => {
    const state = navigation.getState?.();
    if (state?.routes?.[state.index]?.name !== route?.name) scrollRef.current?.scrollTo({ y: 0, animated: false });
  }), [navigation, route?.name]);

  const rewardRate = streak?.rewardRate ?? 100;
  const tierMeta = tierByName(streak?.tier);

  const handleFreeze = async () => {
    if (freezing) return;
    if (rewardCoins < STREAK_FREEZE_COST) {
      showAlert('Not enough reward coins', `A streak freeze costs ${formatNumber(STREAK_FREEZE_COST)} reward coins. You have ${formatNumber(rewardCoins)}, so you need ${formatNumber(STREAK_FREEZE_COST - rewardCoins)} more.`);
      return;
    }
    setFreezing(true);
    try {
      await streakService.purchaseFreeze();
      showAlert('Streak saved!', 'Your reward streak is protected. Keep it going today with a quiz, a pickup or a referral.');
      await fetchWalletData();
    } catch (error: any) {
      const msg = error?.response?.data?.message;
      showAlert('Could not freeze streak', msg || 'Please try again.');
    } finally {
      setFreezing(false);
    }
  };

  const goRedeem = (ledger: LedgerType) => {
    setLedgerPickerVisible(false);
    navigation.navigate('Redeem', { ledger });
  };

  const onRedeemPress = () => {
    if (!isRedeemLive()) return showWithdrawInfo();
    setLedgerPickerVisible(true);
  };

  const formatTx = (tx: any) => {
    const isCredit = tx.type === 'CREDIT';
    const dateStr = tx.createdAt
      ? new Date(tx.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
    return {
      id: tx._id || tx.id,
      source: tx.source as string | undefined,
      type: (TX_LABEL[tx.source] || tx.description || (isCredit ? 'Credit' : 'Debit'))
        .replace(/\s*[-—]\s*(Easy|Medium|Hard)$/i, '')
        .replace(/\s*[-—]\s*\w+\s*\((easy|medium|hard)\)/i, '')
        .replace(/\s*\((easy|medium|hard)\)/i, '')
        .trim(),
      amount: tx.amount || 0,
      isCredit,
      date: dateStr,
      validTill: isCredit ? validTillLabel(tx.expiryDate) : '',
    };
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar barStyle="light-content" />
      {showShower && (
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, pointerEvents: 'none' }}>
          <CoinShower onDone={() => setShowShower(false)} />
        </View>
      )}
      {diwali && <DiwaliBackdrop dark={isDark} />}
      <ScrollView ref={scrollRef} style={[styles.container, diwali && { backgroundColor: 'transparent' }]} contentContainerStyle={{ paddingBottom: Platform.OS === 'web' ? 0 : 100 }} showsVerticalScrollIndicator={false}>

        {/* Header — same as home screen: paddingTop 60, same gradient, same radius */}
        <LinearGradient colors={festiveHeaderColors(['#052e16', '#166534', '#15803d'])} style={[styles.header, diwali && { overflow: 'hidden' }, festiveEdge()]}>

          <FestiveHeaderDecor />
          {diwali && <DiwaliHeaderDecor wide={width >= 768} />}
          <View style={styles.titleRow}>
            <Text style={styles.headerTitle}>My wallet</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity style={styles.streakBadge} onPress={() => setRewardCalVisible(true)} activeOpacity={0.8} accessibilityLabel={`Reward streak: ${streak?.currentStreak ?? 0} days. Open the reward streak calendar`}>
                <Medal size={16} color="#fbbf24" strokeWidth={2.5} />
                <Text style={styles.streakBadgeText}>{streak?.currentStreak ?? 0}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.historyBtn} onPress={() => navigation.navigate('RedeemHistory')}>
                <History size={18} color="white" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Balance card */}
          <View style={styles.balanceCard}>
            {diwali && <DiwaliGoldBorder />}
            <View style={styles.cardTopRow}>
              <Text style={styles.cardLabel}>Available balance</Text>
              <TouchableOpacity style={styles.tierPill} onPress={() => setTierModalVisible(true)} activeOpacity={0.8} accessibilityLabel={`${tierMeta.name} tier, ${rewardRate} coins = ₹1. Show tier details`}>
                <View style={[styles.activeDot, { backgroundColor: tierMeta.color }]} />
                <Text style={styles.activeText}>{tierMeta.name} · {rewardRate}:1</Text>
                <Info size={13} color="rgba(255,255,255,0.85)" />
              </TouchableOpacity>
            </View>
            <View style={[styles.balanceRow, diwali && { gap: 24 }]}>
              <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                {diwali && <DiwaliCoinRangoli size={80} opacity={0.65} />}
                <KarmaCoin size={44} glow animated />
              </View>
              <View>
                <Text style={styles.balanceText}>{formatNumber(pickupCoins + rewardCoins)}</Text>
                <Text style={styles.unitTag} numberOfLines={1}>KarmaCoins XP</Text>
                <Text style={styles.lifetimeText} numberOfLines={1}>Total earned {formatNumber(lifetime)}</Text>
              </View>
            </View>
            {diwali && (
              <Text style={styles.diwaliWish}><DiwaliShimmerText text="Shubh Deepavali! May your KarmaCoins XP keep growing." /></Text>
            )}

            <View style={styles.cardDivider} />

            {/* Two wallets */}
            <View style={styles.walletsRow}>
              <View style={styles.walletCol}>
                <View style={styles.walletLabelRow}>
                  <Recycle size={13} color="#86efac" />
                  <Text style={styles.walletLabel}>Pickup coins</Text>
                  <TouchableOpacity onPress={() => setCoinInfo('pickup')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="About pickup coins">
                    <Info size={13} color="rgba(255,255,255,0.7)" />
                  </TouchableOpacity>
                </View>
                <View style={styles.walletValueRow}>
                  <KarmaCoin size={16} />
                  <Text style={styles.walletValue}>{formatNumber(pickupCoins)}</Text>
                </View>
                <Text style={styles.walletSub}>Always {PICKUP_RATE}:1 · {formatRupees(rupeesFor(pickupCoins, PICKUP_RATE))}</Text>
              </View>
              <View style={styles.walletDivider} />
              <View style={styles.walletCol}>
                <View style={styles.walletLabelRow}>
                  <Gift size={13} color="#fcd34d" />
                  <Text style={styles.walletLabel}>Reward coins</Text>
                  <TouchableOpacity onPress={() => setCoinInfo('reward')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="About reward coins">
                    <Info size={13} color="rgba(255,255,255,0.7)" />
                  </TouchableOpacity>
                </View>
                <View style={styles.walletValueRow}>
                  <KarmaCoin size={16} />
                  <Text style={styles.walletValue}>{formatNumber(rewardCoins)}</Text>
                </View>
                <Text style={styles.walletSub}>{tierMeta.name} {rewardRate}:1 · {formatRupees(rupeesFor(rewardCoins, rewardRate))}</Text>
              </View>
            </View>
            {pending > 0 && (
              <View style={styles.pendingRow}>
                <Clock size={13} color="#fcd34d" />
                <Text style={styles.pendingText}>{formatNumber(pending)} {coinWord(pending)} pending · not usable yet</Text>
              </View>
            )}
          </View>
          <FestiveTicker />
        </LinearGradient>

        {/* At-risk / freeze banner — only when a missed day is freeze-eligible */}
        {streak?.freezeAvailable && (
          <View style={styles.atRiskBanner}>
            <Snowflake size={20} color="#0ea5e9" />
            <View style={{ flex: 1 }}>
              <Text style={styles.atRiskTitle}>Your streak is at risk!</Text>
              <Text style={styles.atRiskText}>
                {streak.atRiskForDate ? `You missed ${new Date(`${streak.atRiskForDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. ` : ''}
                Freeze it today for {formatNumber(STREAK_FREEZE_COST)} reward coins or it resets to Bronze.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.freezeBtn, (freezing || rewardCoins < STREAK_FREEZE_COST) && styles.freezeBtnDisabled]}
              onPress={handleFreeze}
              disabled={freezing}
              activeOpacity={0.85}
            >
              {freezing ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.freezeBtnText}>Freeze</Text>}
            </TouchableOpacity>
          </View>
        )}

        {/* Coin expiry: a banner when coins expire soon, else a quiet next-expiry line */}
        {soon ? (
          <View style={styles.expiryBanner}>
            <View style={styles.expiryHead}>
              <Hourglass size={20} color="#d97706" />
              <View style={{ flex: 1 }}>
                <Text style={styles.expiryTitle}>
                  {formatNumber(soon.amount)} {coinWord(soon.amount)} expire in the next {expiringWindow(expiry)} days
                </Text>
                <Text style={styles.expiryText}>
                  {[
                    soon.pickup ? `${formatNumber(soon.pickup)} pickup` : '',
                    soon.reward ? `${formatNumber(soon.reward)} reward` : '',
                    expiry?.nextExpiry?.date ? `first on ${formatExpiryDate(expiry.nextExpiry.date)}` : '',
                  ].filter(Boolean).join(' · ')}. Use them before they expire.
                </Text>
              </View>
            </View>
            <View style={styles.expiryActions}>
              <TouchableOpacity style={styles.expiryBtn} onPress={onRedeemPress} activeOpacity={0.85}>
                <Text style={styles.expiryBtnText}>Redeem</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.expiryBtn} onPress={() => navigation.navigate('Transfer')} activeOpacity={0.85}>
                <Text style={styles.expiryBtnText}>Send coins</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.expiryLink} onPress={() => setBatchesVisible(true)} activeOpacity={0.7}>
                <Text style={styles.expiryLinkText}>See details</Text>
                <ChevronRight size={14} color="#b45309" />
              </TouchableOpacity>
            </View>
          </View>
        ) : expiry?.nextExpiry?.date ? (
          <TouchableOpacity style={styles.nextExpiryRow} onPress={() => setBatchesVisible(true)} activeOpacity={0.8} accessibilityLabel="Show coin expiry details">
            <CalendarClock size={16} color={colors.textMuted} />
            <Text style={styles.nextExpiryText}>
              Next expiry: {formatNumber(expiry.nextExpiry.amount)} {coinWord(expiry.nextExpiry.amount)} on {formatExpiryDate(expiry.nextExpiry.date)}
            </Text>
            <ChevronRight size={16} color={colors.textFaint} />
          </TouchableOpacity>
        ) : null}

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.actionBtn, styles.actionBtnGreen]} onPress={onRedeemPress} activeOpacity={0.8}>
            <ArrowDownLeft size={18} color="#16a34a" />
            <Text style={[styles.actionLabel, { color: '#16a34a' }]}>Redeem</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnAmber]}
            onPress={() => navigation.navigate('Transfer')}
            activeOpacity={0.8}
          >
            <ArrowUpRight size={18} color="#d97706" />
            <Text style={[styles.actionLabel, { color: '#d97706' }]}>Transfer</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnRed]}
            onPress={() => navigation.navigate('Donation')}
            activeOpacity={0.8}
          >
            <Heart size={18} color="#e11d48" />
            <Text style={[styles.actionLabel, { color: '#e11d48' }]}>Donate</Text>
          </TouchableOpacity>
        </View>

        {/* Transaction History */}
        <View style={styles.historySection}>
          <Text style={styles.sectionTitle}>Recent transactions</Text>

          {isLoading ? (
            <View style={{ alignItems: 'center', paddingVertical: 40 }}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={{ color: colors.textMuted, marginTop: 12 }}>Loading transactions...</Text>
            </View>
          ) : transactions.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 40 }}>
              <History size={48} color={colors.textFaint} />
              <Text style={{ color: colors.textFaint, marginTop: 12, fontWeight: '600' }}>No transactions yet.</Text>
              <Text style={{ color: colors.textFaint, fontSize: 12, marginTop: 4 }}>Complete a pickup to earn KarmaCoins XP!</Text>
            </View>
          ) : (
            <View style={styles.txList}>
              {transactions.map(formatTx).map((tx) => (
                <View key={tx.id} style={styles.txCard}>
                  <View style={[styles.txIconBg, { backgroundColor: tx.isCredit ? colors.primarySoft : colors.dangerSoft }]}>
                    {txSourceIcon(tx.source, tx.isCredit)}
                  </View>
                  <View style={styles.txContent}>
                    <Text style={styles.txType}>{tx.type}</Text>
                    <View style={styles.txTimeRow}>
                      <Clock size={12} color={colors.textFaint} />
                      <Text style={styles.txDate}>{tx.date}</Text>
                    </View>
                    {!!tx.validTill && <Text style={styles.txValidTill}>{tx.validTill}</Text>}
                  </View>
                  <View style={styles.txAmountContainer}>
                    <Text style={[styles.txAmount, { color: tx.isCredit ? colors.primary : colors.danger }]}>
                      {tx.isCredit ? '+' : '-'}{formatNumber(tx.amount, 2)}
                    </Text>
                    <KarmaCoin size={14} />
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        {Platform.OS === 'web' && <WebFooter />}
      </ScrollView>

      {/* Ledger picker — which wallet to redeem from */}
      <Modal visible={ledgerPickerVisible} transparent animationType="fade" onRequestClose={() => setLedgerPickerVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setLedgerPickerVisible(false)} accessibilityLabel="Close" />
          <View style={[styles.sheet, sheetFit]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Which coins to redeem?</Text>

            <TouchableOpacity style={styles.ledgerOption} onPress={() => goRedeem('pickup')} activeOpacity={0.85} disabled={pickupCoins < 10}>
              <View style={[styles.ledgerIcon, { backgroundColor: colors.primarySoft }]}><Recycle size={22} color={colors.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ledgerName}>Pickup coins</Text>
                <Text style={styles.ledgerMeta}>{formatNumber(pickupCoins)} · fixed {PICKUP_RATE}:1 · {formatRupees(rupeesFor(pickupCoins, PICKUP_RATE))}</Text>
              </View>
              <ChevronRight size={20} color={colors.textFaint} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.ledgerOption} onPress={() => goRedeem('reward')} activeOpacity={0.85} disabled={rewardCoins < 10}>
              <View style={[styles.ledgerIcon, { backgroundColor: colors.surfaceAlt }]}><Gift size={22} color="#d97706" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ledgerName}>Reward coins</Text>
                <Text style={styles.ledgerMeta}>{formatNumber(rewardCoins)} · {tierMeta.name} {rewardRate}:1 · {formatRupees(rupeesFor(rewardCoins, rewardRate))}</Text>
              </View>
              <ChevronRight size={20} color={colors.textFaint} />
            </TouchableOpacity>

            <Text style={styles.sheetHint}>Pickup coins always redeem at the best rate. Reward coins improve as your streak grows.</Text>
          </View>
        </View>
      </Modal>

      {/* Pickup vs reward coins explainer (the "i" next to each wallet) */}
      <Modal visible={!!coinInfo} transparent animationType="fade" onRequestClose={() => setCoinInfo(null)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCoinInfo(null)} accessibilityLabel="Close" />
          <View style={[styles.sheet, sheetFit]}>
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>Your two kinds of coins</Text>
              <TouchableOpacity onPress={() => setCoinInfo(null)}><X size={22} color={colors.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent}>
              {(['pickup', 'reward'] as LedgerType[]).map((l) => {
                const isPickup = l === 'pickup';
                const focused = coinInfo === l;
                return (
                  <View key={l} style={[styles.coinInfoCard, focused && styles.coinInfoCardActive]}>
                    <View style={styles.coinInfoHead}>
                      {isPickup ? <Recycle size={16} color="#16a34a" /> : <Gift size={16} color="#d97706" />}
                      <Text style={styles.coinInfoTitle}>{isPickup ? 'Pickup coins' : 'Reward coins'}</Text>
                    </View>
                    {isPickup ? (
                      <>
                        <Text style={styles.coinInfoLine}>• What: coins for the items you hand over in a pickup.</Text>
                        <Text style={styles.coinInfoLine}>• How to earn: schedule a pickup. Coins are credited once the agent verifies your items.</Text>
                        <Text style={styles.coinInfoLine}>• Value: always {PICKUP_RATE} coins = ₹1, whatever your streak.</Text>
                        <Text style={styles.coinInfoLine}>• Transfers: they move 1:1 to another KarmaVerse user.</Text>
                      </>
                    ) : (
                      <>
                        <Text style={styles.coinInfoLine}>• What: bonus coins for being active, not for items.</Text>
                        <Text style={styles.coinInfoLine}>• How to earn: the daily eco-quiz, referring friends, and other bonuses.</Text>
                        <Text style={styles.coinInfoLine}>• Value: depends on your streak tier, from {STREAK_TIERS[0].rate} coins = ₹1 ({STREAK_TIERS[0].name}) up to {STREAK_TIERS[STREAK_TIERS.length - 1].rate} coins = ₹1 ({STREAK_TIERS[STREAK_TIERS.length - 1].name}). You're on {tierMeta.name}: {rewardRate} coins = ₹1.</Text>
                        <Text style={styles.coinInfoLine}>• Keep your reward streak going: complete a quiz, a pickup or a referral every day. A missed day can be frozen for {formatNumber(STREAK_FREEZE_COST)} reward coins.</Text>
                        <Text style={styles.coinInfoLine}>• Transfers: they convert by ₹ value, at each person's own tier rate.</Text>
                      </>
                    )}
                  </View>
                );
              })}
              <Text style={styles.sheetHint}>
                Both kinds of coins can be redeemed from Wallet → Redeem. The amount, any minimum and limits are shown before you confirm.
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Tier ladder explainer */}
      <Modal visible={tierModalVisible} transparent animationType="fade" onRequestClose={() => setTierModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setTierModalVisible(false)} accessibilityLabel="Close" />
          <View style={[styles.sheet, sheetFit]}>
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>Reward streak & tiers</Text>
              <TouchableOpacity onPress={() => setTierModalVisible(false)}><X size={22} color={colors.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent}>
            <Text style={styles.tierSection}>What is a reward streak?</Text>
            <Text style={styles.sheetHint}>
              A daily streak that goes up each day you complete at least one qualifying activity. The longer it runs, the better the rate for your
              <Text style={{ fontWeight: '800' }}> reward coins</Text>. Pickup coins are always {PICKUP_RATE}:1.
            </Text>
            <Text style={styles.tierSection}>How to keep it going</Text>
            <Text style={styles.sheetHint}>Do at least one of these every day:</Text>
            {[
              { Icon: Truck, color: '#f97316', text: 'Complete a scheduled pickup.' },
              { Icon: Trophy, color: '#9333ea', text: 'Finish the daily eco-quiz.' },
              { Icon: Users, color: '#2563eb', text: 'Refer a friend who signs up and verifies their account.' },
            ].map(({ Icon, color, text }) => (
              <View key={text} style={styles.tierBullet}>
                <Icon size={15} color={color} strokeWidth={2.5} />
                <Text style={styles.tierBulletText}>{text}</Text>
              </View>
            ))}
            <Text style={styles.tierNote}>More than one activity on the same day counts as one streak day.</Text>
            <Text style={styles.tierSection}>Reward tiers and conversion</Text>
            <View style={styles.tierHeadRow}>
              <Text style={[styles.tierHead, { width: 78 }]}>Tier</Text>
              <Text style={[styles.tierHead, { flex: 1 }]}>Streak days</Text>
              <Text style={styles.tierHead}>Coins = ₹1</Text>
            </View>
            <View>
              {STREAK_TIERS.map((t) => {
                const active = t.name === tierMeta.name;
                return (
                  <View key={t.name} style={[styles.tierRow, active && { backgroundColor: t.bg, borderColor: t.color }]}>
                    <View style={[styles.tierDot, { backgroundColor: t.color }]} />
                    <Text style={[styles.tierName, active && { color: t.color }]}>{t.name}</Text>
                    <Text style={styles.tierDays}>{t.days}</Text>
                    <Text style={[styles.tierRate, active && { color: t.color }]}>{t.rate}:1</Text>
                  </View>
                );
              })}
            </View>
            {streak && (
              <Text style={styles.tierFooter}>
                Reward streak: {streak.currentStreak} {streak.currentStreak === 1 ? 'day' : 'days'} · best {streak.longestStreak} days.
              </Text>
            )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <CoinBatchesModal visible={batchesVisible} onClose={() => setBatchesVisible(false)} />

      <RewardStreakCalendarModal
        visible={rewardCalVisible}
        onClose={() => setRewardCalVisible(false)}
        current={streak?.currentStreak ?? 0}
        best={streak?.longestStreak ?? 0}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },

  header: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 24,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, maxWidth: 800, width: '100%', alignSelf: 'center' },
  headerTitle: { fontSize: 26, fontWeight: '900', color: 'white' },
  historyBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  streakBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5, height: 40, paddingHorizontal: 14, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  streakBadgeText: { color: 'white', fontWeight: '900', fontSize: 15 },

  balanceCard: {
    borderRadius: 24, padding: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
    maxWidth: 800, width: '100%', alignSelf: 'center',
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cardLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '700', letterSpacing: 0.3 },
  unitTag: { color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: '600', letterSpacing: 0.3, marginTop: -2, flexShrink: 0 },
  lifetimeText: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700', marginTop: 4 },
  tierPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, gap: 6 },
  activeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#86efac' },
  activeText: { color: 'white', fontSize: 11, fontWeight: '800' },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  diwaliWish: { fontSize: 13.5, fontWeight: '800', marginTop: 12 },
  balanceText: { fontSize: 44, fontWeight: '900', color: 'white', letterSpacing: -1 },
  cardDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 16 },

  walletsRow: { flexDirection: 'row', alignItems: 'stretch' },
  walletCol: { flex: 1 },
  walletDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginHorizontal: 14 },
  walletLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  walletLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' },
  walletValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  walletValue: { color: 'white', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  walletSub: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '600', marginTop: 4 },

  atRiskBanner: {
    marginTop: 16, marginHorizontal: 16, padding: 14, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#f0f9ff', borderWidth: 1, borderColor: '#bae6fd',
    maxWidth: 800, width: '100%', alignSelf: 'center',
  },
  atRiskTitle: { color: '#0369a1', fontSize: 13, fontWeight: '900', marginBottom: 2 },
  atRiskText: { color: '#0c4a6e', fontSize: 12, fontWeight: '600', lineHeight: 17 },
  freezeBtn: { backgroundColor: '#0ea5e9', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 100, minWidth: 76, alignItems: 'center' },
  freezeBtnDisabled: { backgroundColor: '#94a3b8' },
  freezeBtnText: { color: 'white', fontWeight: '800', fontSize: 13 },

  pendingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, alignSelf: 'flex-start', backgroundColor: 'rgba(252,211,77,0.14)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 100 },
  pendingText: { color: '#fde68a', fontSize: 12, fontWeight: '700' },

  expiryBanner: {
    marginTop: 16, marginHorizontal: 16, padding: 14, borderRadius: 16,
    backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fcd34d',
    maxWidth: 800, width: '100%', alignSelf: 'center',
  },
  expiryHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  expiryTitle: { color: '#92400e', fontSize: 13.5, fontWeight: '900', marginBottom: 2 },
  expiryText: { color: '#78350f', fontSize: 12, fontWeight: '600', lineHeight: 17 },
  expiryActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, marginLeft: 32, flexWrap: 'wrap' },
  expiryBtn: { backgroundColor: '#d97706', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 100 },
  expiryBtnText: { color: 'white', fontWeight: '800', fontSize: 12.5 },
  expiryLink: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 6, paddingVertical: 8 },
  expiryLinkText: { color: '#b45309', fontWeight: '800', fontSize: 12.5 },
  nextExpiryRow: {
    marginTop: 16, marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    maxWidth: 800, width: '100%', alignSelf: 'center',
  },
  nextExpiryText: { flex: 1, color: c.textMuted, fontSize: 13, fontWeight: '700' },

  actionRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 10, marginTop: 20, maxWidth: 800, width: '100%', alignSelf: 'center' },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 100, borderWidth: 1.5, backgroundColor: c.surface },
  actionBtnGreen: { borderColor: '#86efac' },
  actionBtnAmber: { borderColor: '#fcd34d' },
  actionBtnRed: { borderColor: '#fda4af' },
  actionLabel: { fontWeight: '800', fontSize: 13 },

  historySection: { paddingHorizontal: 16, marginTop: 28, marginBottom: 32, maxWidth: 800, width: '100%', alignSelf: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: c.text, marginBottom: 16 },

  txList: { gap: 10 },
  txCard: { flexDirection: 'row', alignItems: 'center', padding: 14, backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, elevation: 2, shadowColor: c.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8 },
  txIconBg: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  txContent: { flex: 1, marginLeft: 12 },
  txType: { fontSize: 14, fontWeight: '800', color: c.text, marginBottom: 3 },
  txTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  txDate: { fontSize: 11, color: c.textMuted, fontWeight: '500' },
  txValidTill: { fontSize: 11, color: '#b45309', fontWeight: '700', marginTop: 3 },
  txAmountContainer: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  txAmount: { fontSize: 15, fontWeight: '900' },

  // Modals (ledger picker + tier ladder)
  // Web: centered dialog. Mobile: bottom sheet.
  modalOverlay: { flex: 1, backgroundColor: c.overlay, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', padding: Platform.OS === 'web' ? 20 : 0 },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderBottomLeftRadius: Platform.OS === 'web' ? 24 : 0,
    borderBottomRightRadius: Platform.OS === 'web' ? 24 : 0,
    padding: 22, paddingBottom: Platform.OS === 'web' ? 22 : 34,
    maxWidth: 560, width: '100%', alignSelf: 'center',
  },
  sheetHandle: { width: 44, height: 5, borderRadius: 3, backgroundColor: c.border, alignSelf: 'center', marginBottom: 16 },
  sheetTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '900', color: c.text, marginBottom: 4 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetScrollContent: { paddingBottom: 4 },
  sheetHint: { fontSize: 12.5, color: c.textMuted, fontWeight: '600', lineHeight: 18, marginTop: 6 },
  coinInfoCard: { borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14, marginTop: 12 },
  coinInfoCardActive: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  coinInfoHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  coinInfoTitle: { fontSize: 15, fontWeight: '800', color: c.text },
  coinInfoLine: { fontSize: 13, color: c.textMuted, fontWeight: '500', lineHeight: 19, marginTop: 3 },

  ledgerOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt, marginTop: 12 },
  ledgerIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  ledgerName: { fontSize: 15, fontWeight: '800', color: c.text, marginBottom: 2 },
  ledgerMeta: { fontSize: 12, color: c.textMuted, fontWeight: '600' },

  tierRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: 'transparent', gap: 10 },
  tierDot: { width: 9, height: 9, borderRadius: 5 },
  tierName: { fontSize: 14, fontWeight: '800', color: c.text, width: 78 },
  tierDays: { fontSize: 12, color: c.textFaint, fontWeight: '600', flex: 1 },
  tierRate: { fontSize: 14, fontWeight: '900', color: c.text },
  tierFooter: { fontSize: 12.5, color: c.primary, fontWeight: '700', marginTop: 14, textAlign: 'center' },
  tierSection: { fontSize: 13.5, fontWeight: '800', color: c.text, marginTop: 16 },
  tierBullet: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  tierBulletText: { flex: 1, fontSize: 12.5, color: c.textMuted, fontWeight: '600', lineHeight: 17 },
  tierNote: { fontSize: 12, color: c.textMuted, fontWeight: '700', marginTop: 10, backgroundColor: c.surfaceAlt, borderRadius: 10, padding: 10 },
  tierHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, marginTop: 10, marginBottom: 4 },
  tierHead: { fontSize: 11, fontWeight: '800', color: c.textFaint, textTransform: 'uppercase', letterSpacing: 0.4 },
}));
