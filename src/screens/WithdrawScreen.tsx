import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, StatusBar, ActivityIndicator, KeyboardAvoidingView, Platform, Modal } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft, ShieldCheck, Landmark, AtSign, Plus, Trash2, Clock, CircleAlert, CircleX, CircleCheck, Loader, X } from 'lucide-react-native';
import { StatusBarFiller } from '../components/shared/StatusBarFiller';
import { festiveHeaderColors, festiveEdge, festiveStatusColor } from '../theme/festival';
import { FestiveHeaderDecor } from '../components/festive/Festival';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { OtpInput } from '../components/shared/OtpInput';
import { AmountSlider } from '../components/shared/AmountSlider';
import { WithdrawalProgress, useLiveWithdrawal, isRefunded } from '../components/shared/WithdrawalProgress';
import { WebFooter } from '../components/shared/WebFooter';
import { profileService } from '../services/profile';
import { streakService } from '../services/streak';
import {
  payoutService, PayoutMethod, WithdrawQuote, MAX_PAYOUT_METHODS, OTP_PURPOSE_WITHDRAW, UPI_PAYOUTS, usableTypes,
  canAddBank, methodLabel, withdrawalAccountLabel, withdrawalMoney, isUsable, formatDateTime, formatInr, payoutErrorMessage, otpWaitSeconds, newIdempotencyKey,
} from '../services/payout';
import { LedgerType, PICKUP_RATE, STREAK_TIERS } from '../utils/streakTiers';
import { showAlert } from '../utils/alert';
import { formatNumber } from '../utils/numberFormat';
import { trackEvent } from '../utils/analytics';
import { useTheme, makeStyles } from '../theme';

const QUOTE_DEBOUNCE_MS = 400;
const METHOD_POLL_MS = 4000;
const RESEND_AFTER_S = 60;
// Reward coins: quick amounts in rupees, on the buttons and the slider. Pickup coins are typed.
const REWARD_AMOUNTS = [500, 1000, 1500, 2000];
// Coin value used to ask for the limits before an amount is chosen.
const PROBE_RUPEES: Record<LedgerType, number> = { pickup: 100, reward: REWARD_AMOUNTS[0] };
// Reasons to stop that don't depend on the amount, so they show straight away.
const UPFRONT_BLOCKS = ['WITHDRAWALS_PAUSED', 'WITHDRAWAL_IN_PROGRESS', 'DAILY_LIMIT', 'MONTHLY_LIMIT'];

type Limits = { min: number; max: number };
const limitsOf = (q: WithdrawQuote): Limits => ({
  min: Number(q.minRupees) || 0,
  max: Math.min(...[q.maxRupees, q.remainingTodayRupees, q.remainingThisMonthRupees].map((v) => (v == null ? Infinity : Number(v)))),
});

function PrimaryButton({ label, onPress, disabled, loading }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const styles = useStyles();
  return (
    <TouchableOpacity
      style={[styles.primaryBtn, (disabled || loading) && styles.btnDisabled]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
    >
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>{label}</Text>}
    </TouchableOpacity>
  );
}

export function WithdrawScreen({ navigation, route, initialMethods }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [ledger, setLedger] = useState<LedgerType>(route?.params?.ledger === 'reward' ? 'reward' : 'pickup');
  const [balances, setBalances] = useState<Record<LedgerType, number | null>>({ pickup: null, reward: null });
  // Coins per ₹1. The quote has the last word; until then the reward rate is the streak tier's.
  const [rates, setRates] = useState<Record<LedgerType, number | null>>({ pickup: PICKUP_RATE, reward: null });
  const [limits, setLimits] = useState<Record<LedgerType, Limits | null>>({ pickup: null, reward: null });
  const [upfront, setUpfront] = useState<Record<LedgerType, WithdrawQuote['blockedReason']>>({ pickup: null, reward: null });
  const [tier, setTier] = useState<string>('');
  const [phone, setPhone] = useState('');

  const [methods, setMethods] = useState<PayoutMethod[]>(initialMethods || []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  // Whole rupees. Each coin type keeps its own amount, so switching tabs doesn't wipe it.
  const [amounts, setAmounts] = useState<Record<LedgerType, string>>({ pickup: '', reward: '' });
  const [quote, setQuote] = useState<WithdrawQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteNonce, setQuoteNonce] = useState(0);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [sheetError, setSheetError] = useState('');
  const idemKey = useRef('');
  // A request that got no clear answer: confirming the same withdrawal again reuses its key.
  const unsure = useRef<{ sig: string; key: string } | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const otpToken = useRef('');

  const [withdrawal, setWithdrawal, statusSlow] = useLiveWithdrawal(null);

  const isPickup = ledger === 'pickup';
  const amountInput = amounts[ledger];
  const setAmount = (v: string) => setAmounts((prev) => ({ ...prev, [ledger]: v }));
  const rupees = parseInt(amountInput, 10) || 0;
  const rate = rates[ledger];
  const balance = balances[ledger];
  const balanceRupees = balance != null && rate ? Math.floor(balance / rate) : null;
  const limit = limits[ledger];
  // The API takes coins; the user thinks in rupees.
  const coins = rate ? rupees * rate : 0;

  useEffect(() => {
    trackEvent('reward_view', { reward_context: 'withdraw', ledger });
  }, []);

  const loadBalances = useCallback(() => profileService.getProfile()
    .then((p: any) => {
      setBalances({ pickup: p.pickupCoins ?? 0, reward: p.rewardCoins ?? p.coins ?? 0 });
      if (p.phone) setPhone(String(p.phone));
    })
    .catch(() => {}), []);

  useEffect(() => {
    loadBalances();
    streakService.getStatus()
      .catch(() => null)
      .then((s) => {
        if (s) setTier(s.tier);
        setRates((r) => ({ ...r, reward: r.reward ?? s?.rewardRate ?? STREAK_TIERS[0].rate }));
      });
  }, []);

  const loadMethods = useCallback(async () => {
    try {
      const list = await payoutService.listMethods();
      if (list) setMethods(usableTypes(list));
    } catch {}
  }, []);

  // Coming back from Add account or the history brings in new accounts and limits.
  useFocusEffect(useCallback(() => { loadMethods(); setQuoteNonce((n) => n + 1); }, [loadMethods]));

  const validating = methods.some((m) => m.status === 'VALIDATING');
  useEffect(() => {
    if (!validating) return;
    const t = setInterval(loadMethods, METHOD_POLL_MS);
    return () => clearInterval(t);
  }, [validating, loadMethods]);

  // Re-check the 24-hour wait without a reload.
  const waiting = methods.some((m) => m.status === 'VERIFIED' && !isUsable(m, now));
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [waiting]);

  useEffect(() => {
    const current = methods.find((m) => m._id === selectedId);
    if (current && isUsable(current, now)) return;
    const usable = methods.filter((m) => isUsable(m, now));
    setSelectedId((usable.find((m) => m.isDefault) ?? usable[0])?._id ?? null);
  }, [methods, now]);

  const overBalance = balance != null && coins > balance;
  const selectedForQuote = methods.find((m) => m._id === selectedId && isUsable(m, now))?._id ?? null;

  // The quote is only a preview; the server checks everything again on submit. With the
  // chosen account it also has the fee and the amount received. With no amount yet, a
  // quote for a small one brings the rate and the limits.
  const quoteSeq = useRef(0);
  const askCoins = !rate ? 0 : rupees > 0 ? (overBalance ? 0 : coins) : PROBE_RUPEES[ledger] * rate;
  useEffect(() => {
    const seq = ++quoteSeq.current;
    const isProbe = rupees <= 0;
    setQuoteError('');
    if (isProbe || askCoins <= 0) { setQuote(null); setQuoting(false); }
    if (askCoins <= 0) return;
    if (!isProbe) setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const q = await payoutService.getQuote(ledger, askCoins, selectedForQuote);
        if (seq !== quoteSeq.current) return;
        if (Number(q.rate) > 0) setRates((r) => ({ ...r, [ledger]: Number(q.rate) }));
        if (typeof q.balance === 'number') setBalances((b) => ({ ...b, [ledger]: q.balance }));
        if (q.tier) setTier(q.tier);
        setLimits((l) => ({ ...l, [ledger]: limitsOf(q) }));
        const block = q.blockedReason;
        setUpfront((u) => ({ ...u, [ledger]: block && UPFRONT_BLOCKS.includes(block.code) && (isProbe || /^WITHDRAWAL/.test(block.code)) ? block : null }));
        if (!isProbe) setQuote({ ...q, coins: askCoins, ledger, payoutMethodId: q.payoutMethodId ?? selectedForQuote });
      } catch (e) {
        if (seq !== quoteSeq.current || isProbe) return;
        setQuote(null);
        setQuoteError(payoutErrorMessage(e, 'Could not work out the amount. Please try again.'));
      } finally {
        if (seq === quoteSeq.current) setQuoting(false);
      }
    }, isProbe ? 0 : QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [askCoins, ledger, rupees > 0, quoteNonce, selectedForQuote]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // The server puts the coins back before it reports FAILED or REVERSED, so say so once
  // and read the new balance.
  const refundedId = useRef('');
  useEffect(() => {
    if (!withdrawal || !isRefunded(withdrawal.status) || refundedId.current === withdrawal._id) return;
    refundedId.current = withdrawal._id;
    loadBalances();
    showAlert(
      withdrawal.status === 'REVERSED' ? 'The bank sent the money back' : 'Payment failed',
      `Your ${formatNumber(withdrawal.coinsRedeemed)} coins are back in your wallet. You can try again.`,
    );
  }, [withdrawal?.status]);

  const freshQuote = quote && quote.coins === coins && quote.ledger === ledger && (quote.payoutMethodId ?? null) === selectedForQuote ? quote : null;
  const selected = methods.find((m) => m._id === selectedId) || null;
  // The server decides: canWithdraw and blockedReason cover the minimum and
  // maximum, daily and monthly limits, a withdrawal in progress, a paused service
  // and an account still in its 24-hour wait.
  const blocked = freshQuote && !freshQuote.canWithdraw ? freshQuote.blockedReason : null;
  const canWithdraw = !!freshQuote && !quoting && !overBalance && freshQuote.canWithdraw && freshQuote.youReceive != null && !!selected && freshQuote.amountInRupees === rupees && isUsable(selected, now);

  const switchLedger = (l: LedgerType) => {
    if (l === ledger) return;
    setLedger(l);
    setQuote(null);
  };

  const amountDisabled = (value: number) =>
    (balanceRupees != null && value > balanceRupees) || (!!limit && (value < limit.min || value > limit.max)) || !!upfront[ledger];

  const sendWithdrawOtp = async () => {
    if (!phone) { setOtpError('Please add a phone number to your profile first.'); return; }
    setOtpSending(true);
    try {
      await payoutService.sendOtp(phone, OTP_PURPOSE_WITHDRAW);
      setResendIn(RESEND_AFTER_S);
    } catch (e) {
      const wait = otpWaitSeconds(e);
      if (wait) setResendIn(wait);
      else setOtpError(payoutErrorMessage(e, 'Could not send the code. Please try again.'));
    } finally {
      setOtpSending(false);
    }
  };

  const withdrawalSig = () => `${ledger}:${coins}:${selectedId}`;

  const openConfirm = () => {
    if (!canWithdraw) return;
    idemKey.current = unsure.current?.sig === withdrawalSig() ? unsure.current.key : newIdempotencyKey();
    otpToken.current = '';
    setOtp('');
    setOtpError('');
    setSheetError('');
    setConfirmOpen(true);
    if (freshQuote?.otpRequired) sendWithdrawOtp();
  };

  const closeConfirm = () => {
    if (submitting) return;
    setConfirmOpen(false);
  };

  const submit = async () => {
    if (!freshQuote || !selected || submitting) return;
    setSubmitting(true);
    setSheetError('');
    try {
      if (freshQuote.otpRequired && !otpToken.current) {
        try {
          otpToken.current = await payoutService.verifyOtp(phone, otp, OTP_PURPOSE_WITHDRAW);
        } catch (e) {
          setOtpError(payoutErrorMessage(e, 'That code is not right. Please try again.'));
          return;
        }
      }
      const w = await payoutService.withdraw(
        { ledger, coinsToRedeem: coins, payoutMethodId: selected._id, ...(otpToken.current ? { otpToken: otpToken.current } : {}) },
        idemKey.current,
      );
      trackEvent('reward_redeemed', {
        redemption_type: selected.type === 'upi' ? 'upi' : 'bank_transfer',
        ledger,
        coins_redeemed: coins,
        value: freshQuote.youReceive,
        currency: 'INR',
      });
      unsure.current = null;
      setBalances((b) => ({ ...b, [ledger]: Math.max(0, (b[ledger] ?? 0) - coins) }));
      setAmount('');
      loadBalances();
      setConfirmOpen(false);
      setWithdrawal(w);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch (e: any) {
      const status = e?.response?.status;
      // No answer, or a server error: the request may or may not have landed. Keep the
      // sheet and the same key, so trying again can't create a second withdrawal.
      if (!status || (status >= 500 && status !== 503)) {
        unsure.current = { sig: withdrawalSig(), key: idemKey.current };
        setSheetError(status
          ? "We couldn't confirm this withdrawal. Tap Withdraw again. You won't be charged twice."
          : "Please check your internet connection and tap Withdraw again. You won't be charged twice.");
        return;
      }
      const msg = String(e.response.data?.message || '');
      // The same request is still being processed on the server: retry with the same key.
      if (status === 409 && /being processed/i.test(msg)) { setSheetError('Another withdrawal is being processed. Please wait a moment and tap Withdraw again.'); return; }
      // The key was used for a different withdrawal: the next confirm needs a new one.
      if (status === 422) idemKey.current = newIdempotencyKey();
      unsure.current = null;
      setConfirmOpen(false);
      showAlert('Withdrawal not started', `${payoutErrorMessage(e)} No coins were taken.`);
      loadBalances();
      loadMethods();
      setQuoteNonce((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const removeMethod = (m: PayoutMethod) => {
    showAlert('Remove account?', `${methodLabel(m)} will be removed. You can add it again later.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await payoutService.removeMethod(m._id);
            setMethods((list) => list.filter((x) => x._id !== m._id));
          } catch (e) {
            showAlert('Could not remove account', payoutErrorMessage(e));
          }
        },
      },
    ]);
  };

  const makeDefault = async (m: PayoutMethod) => {
    const before = methods;
    setMethods((list) => list.map((x) => ({ ...x, isDefault: x._id === m._id })));
    if (isUsable(m, now)) setSelectedId(m._id);
    try {
      await payoutService.setDefaultMethod(m._id);
    } catch (e) {
      setMethods(before);
      showAlert('Could not set the default account', payoutErrorMessage(e));
    }
  };

  const goBack = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('App'));

  const methodStatus = (m: PayoutMethod) => {
    switch (m.status) {
      case 'VALIDATING':
        return { icon: <Loader size={14} color={colors.textMuted} />, text: 'Verifying...', color: colors.textMuted };
      case 'NAME_MISMATCH':
        return { icon: <CircleAlert size={14} color={colors.warning} />, text: `Under review${m.failureReason ? `. ${m.failureReason}` : ''}`, color: colors.warning };
      case 'FAILED':
        return { icon: <CircleX size={14} color={colors.danger} />, text: `Couldn't verify${m.failureReason ? `. ${m.failureReason}` : '. Remove it and add again.'}`, color: colors.danger };
      case 'REJECTED':
        return { icon: <CircleX size={14} color={colors.danger} />, text: `Not approved${m.failureReason ? `. ${m.failureReason}` : '. Remove it and add another account.'}`, color: colors.danger };
      default:
        return isUsable(m, now)
          ? { icon: <CircleCheck size={14} color={colors.primary} />, text: 'Verified', color: colors.primary }
          : { icon: <Clock size={14} color={colors.textMuted} />, text: `Ready on ${formatDateTime(m.usableFrom)}`, color: colors.textMuted };
    }
  };

  const coinName = isPickup ? 'pickup' : 'reward';
  const rangeText = !limit ? '' : Number.isFinite(limit.max) && limit.max >= limit.min ? `${formatInr(limit.min)} to ${formatInr(limit.max)}` : `Minimum ${formatInr(limit.min)}`;

  const amountHelper = (): { text: string; error?: boolean; link?: boolean } | null => {
    const stop = upfront[ledger];
    if (stop) return { text: stop.message, error: true, link: stop.code === 'WITHDRAWAL_IN_PROGRESS' };
    if (rupees <= 0) {
      if (limit && rate && balanceRupees != null && balanceRupees < limit.min) {
        return { text: `You need ${formatNumber(limit.min * rate)} ${coinName} coins to withdraw ${formatInr(limit.min)}. You have ${formatNumber(balance)}.` };
      }
      return rangeText ? { text: rangeText } : null;
    }
    if (overBalance) return { text: `You have ${formatNumber(balance)} ${coinName} coins, worth ${formatInr(balanceRupees ?? 0)}.`, error: true };
    if (quoteError) return { text: quoteError, error: true };
    if (blocked) return { text: blocked.message, error: true };
    return { text: `Uses ${formatNumber(coins)} ${coinName} coins` };
  };

  const renderSuccess = () => {
    const w = withdrawal!;
    const money = withdrawalMoney(w);
    const amount = formatInr(w.status === 'PAID' ? money.received ?? money.amount : money.amount);
    const label = withdrawalAccountLabel(w, methods) || 'your account';
    const refunded = isRefunded(w.status);
    return (
      <View style={styles.body}>
        <View style={styles.center}>
          <View style={[styles.resultIcon, { backgroundColor: refunded ? colors.dangerSoft : colors.primarySoft }]}>
            {refunded ? <CircleX size={34} color={colors.danger} />
              : w.status === 'PAID' ? <CircleCheck size={34} color={colors.primary} />
              : <ActivityIndicator size="large" color={colors.primary} />}
          </View>
          <Text style={styles.resultTitle}>
            {w.status === 'REVERSED' ? 'The bank sent the money back' : refunded ? 'Payment failed' : w.status === 'PAID' ? `${amount} sent` : w.status === 'PROCESSING' ? `${amount} is being processed` : `Withdrawal of ${amount} started`}
          </Text>
          <Text style={styles.resultText}>
            {refunded
              ? `Your ${formatNumber(w.coinsRedeemed)} coins are back in your wallet.`
              : w.status === 'PAID'
                ? `The money has reached ${label}.`
                : statusSlow
                  ? `This is taking longer than usual. We'll notify you when it reaches ${label}.`
                  : w.status === 'PROCESSING'
                    ? `Your bank is processing it. The money will reach ${label} in a few minutes.`
                    : `We're sending it to ${label}. This usually takes a few minutes.`}
          </Text>
        </View>

        {!refunded && <WithdrawalProgress withdrawal={w} />}

        <View style={styles.actions}>
          {refunded
            ? <PrimaryButton label="Try again" onPress={() => { setWithdrawal(null); setQuoteNonce((n) => n + 1); }} />
            : <PrimaryButton label="View details" onPress={() => navigation.navigate('Withdrawal', { id: w._id })} />}
          <TouchableOpacity style={styles.secondaryBtn} onPress={goBack} activeOpacity={0.8}>
            <Text style={styles.secondaryBtnText}>Back to wallet</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const helper = amountHelper();

  const renderForm = () => (
    <View style={styles.body}>
      <View style={styles.segment}>
        {(['pickup', 'reward'] as LedgerType[]).map((l) => (
          <TouchableOpacity
            key={l}
            style={[styles.segmentItem, ledger === l && styles.segmentItemActive]}
            onPress={() => switchLedger(l)}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected: ledger === l }}
          >
            <Text style={[styles.segmentText, ledger === l && styles.segmentTextActive]}>{l === 'pickup' ? 'Pickup coins' : 'Reward coins'}</Text>
            <Text style={styles.segmentSub}>{balances[l] == null ? '...' : formatNumber(balances[l])}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Amount to withdraw</Text>
      {!isPickup && (
        <>
          <View style={styles.chips}>
            {REWARD_AMOUNTS.map((value) => {
              const off = amountDisabled(value);
              const on = rupees === value;
              return (
                <TouchableOpacity
                  key={value}
                  style={[styles.chip, on && styles.chipActive, off && styles.chipOff]}
                  onPress={() => setAmount(on ? '' : String(value))}
                  disabled={off}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: off }}
                >
                  <Text style={[styles.chipText, on && styles.chipTextActive]}>{formatInr(value)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <AmountSlider options={REWARD_AMOUNTS} value={rupees} isDisabled={amountDisabled} onChange={(v) => setAmount(String(v))} />
        </>
      )}
      <View style={[styles.amountWrap, helper?.error && { borderColor: colors.danger }]}>
        <Text style={styles.rupeeSign}>₹</Text>
        <TextInput
          style={styles.amountInput}
          value={amountInput}
          onChangeText={(t) => setAmount(t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7))}
          keyboardType="number-pad"
          placeholder={isPickup ? 'Enter amount' : 'Or enter another amount'}
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Amount to withdraw in rupees"
        />
      </View>
      {helper && <Text style={[styles.helper, helper.error && styles.helperError]}>{helper.text}</Text>}
      {helper?.link && (
        <TouchableOpacity onPress={() => navigation.navigate('RedeemHistory')} style={{ paddingVertical: 8, marginLeft: 4, alignSelf: 'flex-start' }}>
          <Text style={styles.link}>See your withdrawals</Text>
        </TouchableOpacity>
      )}

      {rupees > 0 && !overBalance && !quoteError && !upfront[ledger] && (!blocked || blocked.code === 'ACCOUNT_NOT_READY') && (
        <View style={[styles.card, { marginTop: 18 }]}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Rate</Text>
            <Text style={styles.rowValue}>{rate} coins = ₹1</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Amount</Text>
            <Text style={styles.rowValue}>{freshQuote ? formatInr(freshQuote.amountInRupees) : '...'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Fee</Text>
            <Text style={styles.rowValue}>{!freshQuote ? '...' : freshQuote.fee == null ? 'Choose an account' : freshQuote.fee ? formatInr(freshQuote.fee) : 'Free'}</Text>
          </View>
          <View style={[styles.row, styles.rowTotal]}>
            <Text style={styles.totalLabel}>You receive</Text>
            {!freshQuote ? <ActivityIndicator size="small" color={colors.primary} />
              : <Text style={styles.totalValue}>{freshQuote.youReceive != null ? formatInr(freshQuote.youReceive) : '—'}</Text>}
          </View>
        </View>
      )}

      <Text style={[styles.label, { marginTop: 26 }]}>Send to</Text>
      {methods.map((m) => {
        const st = methodStatus(m);
        const usable = isUsable(m, now);
        const isSelected = m._id === selectedId;
        return (
          <TouchableOpacity
            key={m._id}
            style={[styles.methodCard, isSelected && styles.methodCardActive]}
            onPress={() => usable && setSelectedId(m._id)}
            activeOpacity={usable ? 0.85 : 1}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled: !usable }}
          >
            <View style={[styles.radio, isSelected && { borderColor: colors.primary }, !usable && { opacity: 0.4 }]}>
              {isSelected && <View style={styles.radioDot} />}
            </View>
            <View style={styles.methodIcon}>
              {m.type === 'upi' ? <AtSign size={18} color={colors.primary} /> : <Landmark size={18} color={colors.primary} />}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.methodTitleRow}>
                <Text style={styles.methodTitle} numberOfLines={2}>{methodLabel(m)}</Text>
                {m.isDefault && <View style={styles.defaultTag}><Text style={styles.defaultTagText}>Default</Text></View>}
              </View>
              <View style={styles.methodStatusRow}>
                {st.icon}
                <Text style={[styles.methodStatus, { color: st.color }]}>{st.text}</Text>
              </View>
              {m.isDefault === false && m.status === 'VERIFIED' && (
                <TouchableOpacity onPress={() => makeDefault(m)} style={styles.defaultBtn} accessibilityLabel={`Set ${methodLabel(m)} as default`}>
                  <Text style={styles.defaultBtnText}>Set as default</Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity onPress={() => removeMethod(m)} style={styles.removeBtn} accessibilityLabel={`Remove ${methodLabel(m)}`}>
              <Trash2 size={17} color={colors.textFaint} />
            </TouchableOpacity>
          </TouchableOpacity>
        );
      })}
      {methods.length < MAX_PAYOUT_METHODS ? (
        <TouchableOpacity style={styles.addBtn} onPress={() => navigation.navigate('AddPayoutMethod')} activeOpacity={0.85}>
          <Plus size={18} color={colors.primary} />
          <Text style={styles.addBtnText}>{!canAddBank(methods) ? 'Add a UPI ID' : methods.length ? 'Add another account' : UPI_PAYOUTS ? 'Add bank account or UPI ID' : 'Add bank account'}</Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.note}>You can save up to {MAX_PAYOUT_METHODS} {UPI_PAYOUTS ? 'accounts' : 'bank accounts'}. Remove one to add another.</Text>
      )}

      <View style={styles.actions}>
        <PrimaryButton
          label={freshQuote && canWithdraw ? `Withdraw ${formatInr(freshQuote.amountInRupees)}` : 'Withdraw'}
          onPress={openConfirm}
          disabled={!canWithdraw}
        />
      </View>
      <Text style={styles.note}>
        Coins leave your wallet when you confirm. If the payment fails, they are credited back to your wallet.
      </Text>
    </View>
  );

  const renderConfirm = () => {
    if (!freshQuote || !selected) return null;
    const needsOtp = freshQuote.otpRequired;
    return (
      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={closeConfirm} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Confirm withdrawal</Text>
              <TouchableOpacity onPress={closeConfirm} accessibilityLabel="Close" style={styles.closeBtn}>
                <X size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={styles.sheetLead}>
              Withdraw {formatInr(freshQuote.amountInRupees)} using {formatNumber(coins)} {coinName} coins.
              {freshQuote.fee ? ` Fee ${formatInr(freshQuote.fee)}.` : ''} You receive{' '}
              <Text style={styles.bold}>{formatInr(freshQuote.youReceive ?? 0)}</Text> in <Text style={styles.bold}>{methodLabel(selected)}</Text>.
            </Text>

            <View style={styles.safeNote}>
              <ShieldCheck size={18} color={colors.primary} />
              <Text style={styles.safeNoteText}>If the payment fails, your coins will be credited back to your wallet.</Text>
            </View>

            {needsOtp && (
              <View style={{ marginTop: 6 }}>
                <Text style={styles.muted}>Enter the code sent to ******{phone.slice(-4)}.</Text>
                <OtpInput value={otp} onChange={(v) => { setOtp(v); if (otpError) setOtpError(''); }} disabled={submitting} />
                {!!otpError && <Text style={styles.fieldError}>{otpError}</Text>}
                <TouchableOpacity onPress={sendWithdrawOtp} disabled={resendIn > 0 || otpSending} style={styles.resendBtn}>
                  <Text style={[styles.link, (resendIn > 0 || otpSending) && { color: colors.textFaint }]}>
                    {otpSending ? 'Sending...' : resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {!!sheetError && <Text style={styles.fieldError}>{sheetError}</Text>}

            <View style={styles.actions}>
              <PrimaryButton
                label={`Withdraw ${formatInr(freshQuote.amountInRupees)}`}
                onPress={submit}
                disabled={needsOtp && !otpToken.current && otp.length !== 6}
                loading={submitting}
              />
              <TouchableOpacity style={styles.secondaryBtn} onPress={closeConfirm} disabled={submitting} activeOpacity={0.8}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <StatusBar barStyle="light-content" backgroundColor="#064e3b" />
      <StatusBarFiller color={festiveStatusColor('#064e3b')} />
      <LinearGradient colors={festiveHeaderColors(['#064e3b', '#15803d'])} style={[styles.header, festiveEdge()]}>
        <FestiveHeaderDecor />
        <SafeAreaView edges={['top']}>
          <View style={styles.headerRow}>
            <TouchableOpacity style={styles.backBtn} onPress={goBack} accessibilityLabel="Back">
              <ChevronLeft size={22} color="white" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Withdraw coins</Text>
            <View style={styles.headerSpacer} />
          </View>
          {!withdrawal && (
            <>
              <View style={styles.balancePill}>
                <KarmaCoin size={22} />
                <Text style={styles.balanceText}>{balance == null ? '...' : `${formatNumber(balance)} coins`}{balanceRupees != null ? ` · ${formatInr(balanceRupees)}` : ''}</Text>
              </View>
              <Text style={styles.rateNote}>
                {!rate ? ' ' : isPickup ? `Fixed rate · ${rate} coins = ₹1` : `${tier ? tier + ' tier · ' : ''}${rate} coins = ₹1`}
              </Text>
            </>
          )}
        </SafeAreaView>
      </LinearGradient>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={[styles.scroll, Platform.OS !== 'web' && { paddingBottom: 40 + insets.bottom }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {withdrawal ? renderSuccess() : renderForm()}
        {Platform.OS === 'web' && <View style={{ marginTop: 40 }}><WebFooter /></View>}
      </ScrollView>

      {renderConfirm()}
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  header: { paddingBottom: 20 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10, maxWidth: 800, width: '100%', alignSelf: 'center' },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: '900', color: 'white', textAlign: 'center' },
  headerSpacer: { width: 40, height: 40 },
  balancePill: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 100, paddingHorizontal: 16, paddingVertical: 8, marginTop: 16 },
  balanceText: { color: 'white', fontWeight: '800', fontSize: 13 },
  rateNote: { color: 'rgba(255,255,255,0.8)', fontWeight: '700', fontSize: 12, textAlign: 'center', marginTop: 8 },

  scroll: { flexGrow: 1, paddingBottom: Platform.OS === 'web' ? 0 : 40 },
  body: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 22 },
  center: { alignItems: 'center', paddingTop: 8 },

  segment: { flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: 14, padding: 4, marginBottom: 22 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 11 },
  segmentItemActive: { backgroundColor: c.surface, shadowColor: c.shadow, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 4, elevation: 2 },
  segmentText: { fontSize: 14, fontWeight: '700', color: c.textMuted },
  segmentTextActive: { color: c.primary },
  segmentSub: { fontSize: 12, fontWeight: '600', color: c.textFaint, marginTop: 2 },

  label: { fontSize: 13, fontWeight: '700', color: c.textMuted, marginBottom: 8, marginLeft: 4 },
  amountWrap: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 58, backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 16, paddingHorizontal: 16 },
  amountInput: { flex: 1, height: '100%', fontSize: 20, fontWeight: '800', color: c.text },
  rupeeSign: { fontSize: 20, fontWeight: '800', color: c.textMuted },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 100, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface },
  chipActive: { borderColor: c.primary, backgroundColor: c.primarySoft },
  chipOff: { opacity: 0.4 },
  chipText: { fontSize: 13.5, fontWeight: '700', color: c.textMuted },
  chipTextActive: { color: c.primary },
  helper: { fontSize: 13, color: c.textMuted, fontWeight: '600', marginTop: 8, marginLeft: 4 },
  helperError: { color: c.danger },

  card: { backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, paddingHorizontal: 16, paddingVertical: 6, marginTop: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9 },
  rowLabel: { fontSize: 14, color: c.textMuted, fontWeight: '600' },
  rowValue: { fontSize: 14, color: c.text, fontWeight: '700' },
  rowTotal: { borderTopWidth: 1, borderTopColor: c.border, marginTop: 2, paddingTop: 12, paddingBottom: 10 },
  totalLabel: { fontSize: 15, color: c.text, fontWeight: '800' },
  totalValue: { fontSize: 20, color: c.primary, fontWeight: '900' },

  methodCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 16, borderWidth: 1.5, borderColor: c.border, paddingVertical: 12, paddingLeft: 14, paddingRight: 6, marginBottom: 10 },
  methodCardActive: { borderColor: c.primary },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: c.primary },
  methodIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  methodTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  methodTitle: { flexShrink: 1, fontSize: 15, fontWeight: '800', color: c.text },
  defaultTag: { backgroundColor: c.primarySoft, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  defaultTagText: { fontSize: 11, fontWeight: '800', color: c.primary },
  defaultBtn: { alignSelf: 'flex-start', paddingTop: 8, paddingBottom: 4 },
  defaultBtnText: { fontSize: 13, fontWeight: '800', color: c.primary },
  safeNote: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.primarySoft, borderRadius: 12, padding: 12, marginTop: 14 },
  safeNoteText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: c.text, lineHeight: 19 },
  methodStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  methodStatus: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  removeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.primary, backgroundColor: c.primarySoft },
  addBtnText: { color: c.primary, fontSize: 15, fontWeight: '800' },

  note: { fontSize: 12.5, color: c.textFaint, marginTop: 12, lineHeight: 18, textAlign: 'center' },
  actions: { marginTop: 24, gap: 10 },
  primaryBtn: { height: 52, borderRadius: 14, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  btnDisabled: { opacity: 0.5 },
  primaryBtnText: { color: 'white', fontSize: 15.5, fontWeight: '800' },
  secondaryBtn: { height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { color: c.textMuted, fontSize: 15, fontWeight: '700' },

  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', alignItems: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 460, backgroundColor: c.surface, borderRadius: 22, padding: 22 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sheetTitle: { fontSize: 19, fontWeight: '900', color: c.text },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  sheetLead: { fontSize: 15, color: c.textMuted, lineHeight: 22 },
  bold: { fontWeight: '800', color: c.text },
  muted: { fontSize: 14, color: c.textMuted, lineHeight: 20 },
  fieldError: { color: c.danger, fontSize: 13, fontWeight: '600', marginTop: 6 },
  resendBtn: { alignSelf: 'flex-start', paddingVertical: 8 },
  link: { color: c.primary, fontSize: 14, fontWeight: '700' },

  resultIcon: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  resultTitle: { fontSize: 21, fontWeight: '900', color: c.text, textAlign: 'center', marginBottom: 10 },
  resultText: { fontSize: 15, color: c.textMuted, textAlign: 'center', lineHeight: 22 },
}));
