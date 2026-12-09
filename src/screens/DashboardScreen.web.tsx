import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Modal, Animated, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Truck, Gamepad2, Coins, ChevronRight, Package, Users, Gift, BookOpen, Star, Flame, ArrowRight, Zap, Sparkles, Trophy, Calendar, X, CheckCircle2, BadgeCheck, ShieldCheck, Leaf, Snowflake } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken } from '../utils/tokenStore';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { WebFooter } from '../components/shared/WebFooter';
import { LaunchDayPopup } from '../components/shared/LaunchDayPopup';
import { StreakModal } from '../components/shared/StreakModal';
import { QuizCalendarModal } from '../components/shared/QuizCalendarModal';
import { profileService } from '../services/profile';
import { bookingService } from '../services/booking';
import { streakService, StreakStatus } from '../services/streak';
import { loadPickupStreak } from '../utils/pickupStreak';
import { bookingStatusLabel } from '../utils/bookingStatus';
import { useUserSocket } from '../context/UserSocketContext';
import { getLocalDateStr } from '../utils/quizDate';
import { showRedeemInfoOnce, useRedeemNotice } from '../utils/redeemInfo';
import { CarbonImpactCard } from '../components/carbon/CarbonImpactCard';
import { CARBON_API_READY } from '../services/carbon';
import { getStableUserSuffix } from '../utils/userId';
import { loadQuizDays, QuizDays } from '../utils/quizHistory';
import { isLaunchDay } from '../utils/launchDay';
import { isDiwaliSeason, isChildrensDay } from '../utils/festive';
import {
  KidsBunting, KidsConfetti, KidsPaperPlanes, BalloonPopGame, RecycleBuddies, KidsShimmerText, KidsRainbowBorder,
  KidsBackdrop, KidsToyCard, KidsGreetingModal, KidsHeroSun,
} from '../components/festive/ChildrensDay';
import {
  DiwaliLights, DiwaliShimmerText, DiwaliCleanupCard, DiwaliKandils, DiwaliEmbers, DiwaliDiyas, DiwaliCoinRangoli,
  DiwaliGoldBorder, DiwaliBurst, useDiwaliCountUp, DiwaliDiyaTracker, DiwaliGreetingModal, DiwaliBackdrop,
} from '../components/festive/Diwali';
import { EARLY_BIRD_COINS } from '../utils/earlyBird';
import { useTheme, makeStyles } from '../theme';
import { bookingCoins, formatBookingCoins } from '../utils/bookingCoins';
import { festiveEdge, festiveHeaderColors } from '../theme/festival';
import { FestiveBackdrop, FestiveCardCap, FestiveHeaderDecor, FestiveHomeBanner, FestiveScreenEffect, FestiveHeaderFigures, FestiveTicker, FestiveWinterScene } from '../components/festive/Festival';

import { formatNumber } from '../utils/numberFormat';
const MAX = 1200;

const FEATURE_DETAILS = [
  {
    id: 'refer', title: 'Refer & earn', emoji: '👥', icon: Gift,
    desc: 'Share your referral code with friends. When they sign up with it and verify their phone number, you both get 1,000 bonus KarmaCoins XP!',
    steps: ['Share your unique code', 'Friend signs up with your code', 'Both earn bonus coins', 'No limit on referrals'],
    benefit: 'Bonus coins for every friend',
    gradient: ['#881337', '#e11d48'] as [string, string],
    accent: '#fb7185',
    ctaLabel: 'Invite friends', navTarget: 'Referral',
  },
  {
    id: 'carbon', title: 'Carbon footprint', emoji: '🌱', icon: Leaf, route: 'CarbonFootprint',
    desc: 'Answer a few quick questions to see your carbon footprint, where it comes from, and simple ways to cut it.',
    steps: ['Tap your answers', 'See your footprint', 'Get tips to cut it', 'Track it month by month'],
    benefit: 'Know and cut your CO₂',
    gradient: ['#365314', '#4d7c0f'] as [string, string],
    accent: '#bef264',
  },
  {
    id: 'knowledge', title: 'Knowledge hub', emoji: '📚', icon: BookOpen,
    desc: 'Learn about sustainable living with curated articles, tips, and guides on the circular economy and greener everyday choices.',
    steps: ['Browse eco articles', 'Learn sustainability tips', 'Share with friends', 'Make better choices'],
    benefit: 'Become an eco expert',
    gradient: ['#164e63', '#0891b2'] as [string, string],
    accent: '#22d3ee',
  },
  {
    id: 'pickup', title: 'Schedule a pickup', emoji: '🚛', icon: Truck,
    desc: 'Give your old items a second life — book a sustainable pickup in 3 taps and earn KarmaCoins for going green.',
    steps: ['Pick the items to hand over', 'Choose date & time slot', 'Agent comes to your door', 'Earn KarmaCoins XP instantly'],
    benefit: 'Earn coins on every pickup',
    gradient: ['#052e16', '#15803d'] as [string, string],
    accent: '#4ade80',
    ctaLabel: 'Schedule now', navTarget: 'SchedulePickup',
  },
  {
    id: 'quiz', title: 'Daily eco-quiz', emoji: '🧠', icon: Gamepad2, route: 'Quiz',
    desc: 'Test your green IQ with a fresh AI-generated quiz every day and earn KarmaCoins XP for every correct answer.',
    steps: ['Play a new quiz daily', 'Answer eco questions', 'Earn coins per answer', 'Build your streak'],
    benefit: 'Learn and earn daily',
    gradient: ['#4c1d95', '#7c3aed'] as [string, string],
    accent: '#c084fc',
  },
  {
    id: 'instant', title: 'Instant credit', emoji: '⚡', icon: Zap,
    desc: 'No waiting — KarmaCoins XP are credited to your wallet immediately after the agent verifies and collects your materials.',
    steps: ['Agent weighs items at door', 'Verification done on spot', 'Coins added instantly', 'Check wallet in real-time'],
    benefit: 'Zero wait for rewards',
    gradient: ['#312e81', '#4f46e5'] as [string, string],
    accent: '#818cf8',
    ctaLabel: 'View my wallet', navTarget: 'Wallet',
  },
];

const STATUS_CLR: any = {
  Completed: { bg: '#dcfce7', text: '#16a34a' },
  'In progress': { bg: '#fef9c3', text: '#ca8a04' },
  Scheduled: { bg: '#dbeafe', text: '#2563eb' },
  Cancelled: { bg: '#fee2e2', text: '#dc2626' },
};

// Time-aware greeting based on the user's device clock.
const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 5) return 'Still awake, night owl? 🦉';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

// Pulsing "Live" chip on the quiz card while today's quiz is still to be played (KAR-750).
function QuizLiveChip() {
  const z = useStyles();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 0, duration: 800, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={z.liveChip} accessibilityLabel="Today's quiz is live">
      <Animated.View style={[z.liveDot, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }] }]} />
      <Text style={z.liveChipText}>🔥 Live</Text>
    </View>
  );
}

export function DashboardScreen({ navigation, route }: any) {
  const z = useStyles();
  const { colors, isDark, festival } = useTheme();
  const redeemNote = useRedeemNotice();
  const { width } = useWindowDimensions();
  // 900 (not 768) so iPad portrait (~810px) uses the clean stacked layout —
  // the desktop row squeezes the redeem banner into a tall unreadable sliver.
  const isMobile = width < 900;
  const diwali = isDiwaliSeason();
  const kids = isChildrensDay();
  const festive = diwali || kids || !!festival?.backdrop;
  const isTablet = width >= 768 && width < 1024;
  const pad = isMobile ? 16 : 32;

  const [userName, setUserName] = useState('');
  const [balance, setBalance] = useState(0);
  const [streak, setStreak] = useState(0);
  const [pickupToday, setPickupToday] = useState(false);
  const refreshRef = useRef<() => void>(() => {});
  const { latestUpdate } = useUserSocket();
  // A booking event over the socket (agent assigned, picked up…) updates the recent orders.
  useEffect(() => { if (latestUpdate) refreshRef.current(); }, [latestUpdate]);
  const [rewardStreak, setRewardStreak] = useState<StreakStatus | null>(null);
  const [quizUnfinished, setQuizUnfinished] = useState<string[]>([]);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizPlayedToday, setQuizPlayedToday] = useState<boolean | null>(null);
  const [showStreak, setShowStreak] = useState(false);
  const [showQuizCal, setShowQuizCal] = useState(false);
  const [totalPickups, setTotalPickups] = useState(0);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [selectedFeature, setSelectedFeature] = useState<typeof FEATURE_DETAILS[0] | null>(null);
  const [showLaunchPopup, setShowLaunchPopup] = useState(false);
  const [showWelcomeBonusBanner, setShowWelcomeBonusBanner] = useState(false);
  // Diwali: days with a quiz or a pickup light the Deepotsav diyas.
  const [quizDays, setQuizDays] = useState<string[]>([]);
  const [pickupDays, setPickupDays] = useState<string[]>([]);
  const [userSuffix, setUserSuffix] = useState('');
  const [showDiwaliGreeting, setShowDiwaliGreeting] = useState(false);
  const [showKidsGreeting, setShowKidsGreeting] = useState(false);
  const [shownBalance, balanceBurst] = useDiwaliCountUp(balance, diwali);

  // New signup arriving straight from the Welcome Celebration scratch card —
  // show the "coins added" banner once, then clear the param so it doesn't
  // reappear on the next tab focus.
  useEffect(() => {
    if (route?.params?.justClaimedWelcomeBonus) {
      setShowWelcomeBonusBanner(true);
      navigation.setParams({ justClaimedWelcomeBonus: undefined });
    }
  }, [route?.params?.justClaimedWelcomeBonus]);

  useEffect(() => {
    const load = async () => {
      const [prof, orders] = await Promise.all([
        profileService.getProfile().catch(() => ({})),
        bookingService.getMyBookings().catch(() => []),
      ]);
        // A signed-in user without a verified phone (social sign-in) must verify it
        // first; this also catches the app being reopened on the OTP page.
        if (prof?.isPhoneVerified === false) {
          (navigation.getParent() ?? navigation).reset({ index: 0, routes: [{ name: 'Login', params: { verifyPhone: true } }] });
          return;
        }
      if (prof.name) { const first = prof.name.trim().split(/\s+/)[0]; setUserName(first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()); }
      setBalance(prof.karmaCoins || prof.coins || 0);
      loadPickupStreak().then(({ streak: s, activeToday }) => {
        setStreak(s);
        setPickupToday(activeToday);
      }).catch(() => {});
      if (Array.isArray(orders)) {
        setPickupDays(orders.filter((o: any) => o.status !== 'CANCELLED' && o.createdAt).map((o: any) => getLocalDateStr(new Date(o.createdAt))));
        setTotalPickups(orders.filter((o: any) => o.status === 'COMPLETED').length);
        setRecentOrders(orders.slice(0, 6).map((o: any) => {
          const st = bookingStatusLabel(o.status, o);
          const cat = o.categories?.[0]?.subCategory || o.categories?.[0]?.category || 'Mixed items';
          const date = new Date(o.pickupDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
          return { id: `#${(o._id || o.id || '').substring(0, 8).toUpperCase()}`, type: cat, date, status: st, credits: bookingCoins(o), raw: o };
        }));
      }
    };
    const loadQuiz = async () => {
      const token = await getToken();
      const sfx = getStableUserSuffix(token);
      setUserSuffix(sfx);
      const showQuiz = ({ days, unfinished, streak, playedToday }: QuizDays) => { setQuizDays(days); setQuizUnfinished(unfinished); setQuizStreak(streak); setQuizPlayedToday(playedToday); };
      showQuiz(await loadQuizDays(sfx, false));
      loadQuizDays(sfx).then(showQuiz).catch(() => {});

      // Reward streak: sets the tier and rate; Home only uses it for the freeze prompt.
      setRewardStreak(await streakService.getStatus().catch(() => null));
    };
    const refresh = () => { load(); loadQuiz(); };
    refreshRef.current = refresh;
    const unsub = navigation.addListener('focus', refresh);
    refresh();

    // Streaks change when the tab comes back into view and at midnight IST.
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    let midnight: ReturnType<typeof setTimeout>;
    const scheduleMidnight = () => {
      const ist = Date.now() + 5.5 * 3600e3;
      const msToMidnight = 86400e3 - (ist % 86400e3) + 2000;
      midnight = setTimeout(() => { refresh(); scheduleMidnight(); }, msToMidnight);
    };
    scheduleMidnight();

    (async () => {
      // Home redirects a user without a verified phone to the OTP page; don't start
      // its pop-ups (redeem info, tour, greetings) over that page.
      if ((await profileService.getProfile().catch(() => null))?.isPhoneVerified === false) return;
      const token = await getToken();
      const sfx = getStableUserSuffix(token);
      // A first-ever visit already gets the redeem info popup; the Diwali greeting
      // waits for the next visit rather than stacking on top of it.
      const returning = !!(await AsyncStorage.getItem(`firstHomeRedeemInfo_${sfx}`));
      // Children's Day: everyone gets the certificate greeting once; a first visit
      // gets it right after the redeem info popup is closed, not on top of it.
      const kidsGreeting = isChildrensDay() && !(await AsyncStorage.getItem(`kidsDayGreeting2026_${sfx}`));
      if (kidsGreeting) await AsyncStorage.setItem(`kidsDayGreeting2026_${sfx}`, '1');
      const redeemShown = await showRedeemInfoOnce(
        `firstHomeRedeemInfo_${sfx}`,
        kidsGreeting ? () => setTimeout(() => setShowKidsGreeting(true), 400) : undefined,
      );
      if (kidsGreeting && !redeemShown) setTimeout(() => setShowKidsGreeting(true), 1400);
      if (isDiwaliSeason() && returning && !(await AsyncStorage.getItem(`diwaliGreeting2026_${sfx}`))) {
        await AsyncStorage.setItem(`diwaliGreeting2026_${sfx}`, '1');
        setTimeout(() => setShowDiwaliGreeting(true), 1200);
      }

      if (isLaunchDay()) {
        const suffix = getStableUserSuffix(token);
        const todayStr = getLocalDateStr();
        const key = `launchDayConfettiSeen_${suffix}`;
        const lastSeen = await AsyncStorage.getItem(key);
        if (lastSeen !== todayStr) {
          setShowLaunchPopup(true);
          await AsyncStorage.setItem(key, todayStr);
        }
      }
    })();

    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(midnight);
    };
  }, [navigation]);

  const nav = (screen: string, p?: any) => navigation.navigate(screen, p);

  return (
    <View style={[{ flex: 1 }, festive && { backgroundColor: colors.bg }]}>
    {diwali && <DiwaliBackdrop dark={isDark} />}
    {kids && <KidsBackdrop dark={isDark} />}
    {!diwali && !kids && <FestiveBackdrop />}
    <ScrollView style={[z.root, festive && { backgroundColor: 'transparent' }]} showsVerticalScrollIndicator={false}>

      {/* ════════ HERO ════════ */}
      <LinearGradient colors={festiveHeaderColors(['#052e16', '#064e3b', '#0f766e'])} style={[z.hero, festiveEdge(), diwali && { paddingTop: 44, paddingBottom: 76 }, kids && { paddingTop: 44, paddingBottom: isMobile ? 150 : 130 }]}>
        <FestiveHeaderDecor flyby />
        {!isMobile && <FestiveHeaderFigures size={56} mound style={{ position: 'absolute', right: Math.max(0, (width - MAX) / 2) + pad + 16, bottom: 54 }} />}
        <View style={z.heroDecor1} />
        <View style={z.heroDecor2} />
        {/* Below 768 there's no top navbar to hang the lights from (see AppTopBar). */}
        {diwali && width < 768 && <DiwaliLights />}
        {diwali && (width < 768 || width >= 1360) && <DiwaliKandils wide={width >= 1360} variant="dashboard" />}
        {diwali && <DiwaliEmbers count={isMobile ? 6 : 12} />}
        {diwali && <DiwaliDiyas count={isMobile ? 5 : 9} />}
        {kids && width < 768 && <KidsBunting />}
        {kids && <KidsConfetti count={isMobile ? 10 : 18} fall={700} />}
        {kids && <KidsPaperPlanes count={isMobile ? 2 : 5} width={width} />}
        {kids && <BalloonPopGame reward={{ label: 'Get your certificate', onPress: () => setShowKidsGreeting(true) }} count={isMobile ? 4 : 6} height={isMobile ? 900 : 620} />}
        {kids && <KidsHeroSun width={width} />}
        {kids && <RecycleBuddies compact={isMobile} />}
        <View style={[z.container, { paddingHorizontal: pad }]}>

          {/* Hero content */}
          <View style={[z.heroGrid, isMobile && { flexDirection: 'column', gap: 20, alignItems: 'stretch' }]}>
            {/* Left: Greeting + Balance */}
            <View style={z.heroLeft}>
              <Text style={z.heroGreet}>{diwali ? <DiwaliShimmerText text="Happy Diwali" /> : kids ? <KidsShimmerText text="Happy Children's Day" /> : getGreeting()},</Text>
              <Text style={[z.heroName, isMobile && { fontSize: 20 }]}>{userName ? `${userName} 👋` : '...'}</Text>
              <View style={[z.heroBalance, diwali && { gap: 28 }]}>
                <View style={z.heroCoinGlow}>
                  {diwali && <DiwaliCoinRangoli size={isMobile ? 84 : 100} />}
                  <KarmaCoin size={isMobile ? 52 : 64} glow animated />
                </View>
                <View>
                  <Text style={[z.heroBalNum, isMobile && { fontSize: 32 }]}>{formatNumber(shownBalance)}</Text>
                  {balanceBurst && <DiwaliBurst />}
                  <Text style={z.heroBalLabel}>KarmaCoins XP</Text>
                </View>
              </View>
              {redeemNote.show ? (
                <View style={[z.redeemBanner, { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, isMobile ? { maxWidth: '100%' } : { maxWidth: 420 }]}>
                  {isMobile && <FestiveHeaderFigures size={46} mound style={{ position: 'absolute', right: 12, bottom: '100%', marginBottom: -5 }} />}
                  <KarmaCoin size={18} />
                  <Text style={[z.redeemBannerText, { flex: 1 }]}>{redeemNote.banner}</Text>
                </View>
              ) : isMobile && (
                <View>
                  <FestiveHeaderFigures size={46} mound style={{ position: 'absolute', right: 12, bottom: 0 }} />
                </View>
              )}
            </View>

            {/* Stats grid */}
            {isMobile ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                {[
                  { icon: Coins, color: '#4ade80', val: formatNumber(balance), label: 'Total Karma Coins', onPress: () => navigation.navigate('Wallet') },
                  { icon: Flame, color: '#fb923c', val: `${streak}`, label: 'Pickup streak', onPress: () => setShowStreak(true) },
                  { icon: Trophy, color: '#c084fc', val: `${quizStreak}`, label: 'Eco Quiz Streak', onPress: () => setShowQuizCal(true) },
                  { icon: Package, color: '#22d3ee', val: `${totalPickups}`, label: 'Sustainability Actions', onPress: () => navigation.navigate('Orders', { tab: 'History', at: Date.now() }) },
                ].map((st: { icon: any; color: string; val: string; label: string; onPress?: () => void }, i) => (
                  <TouchableOpacity key={i} disabled={!st.onPress} onPress={st.onPress} activeOpacity={0.8} accessibilityRole={st.onPress ? 'button' : undefined} style={{ width: Math.floor((width - 2 * pad - 8) / 2), backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
                    {diwali && <DiwaliGoldBorder delay={i * 1} />}
                    {kids && <KidsRainbowBorder delay={i * 1} />}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: st.color + '20', alignItems: 'center', justifyContent: 'center' }}>
                        <st.icon size={14} color={st.color} />
                      </View>
                      <Text style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', fontWeight: '600' }}>{st.label}</Text>
                    </View>
                    <Text style={{ fontSize: 20, fontWeight: '900', color: st.color }}>{st.val}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View style={z.heroRight}>
                {[
                  { icon: Coins, color: '#4ade80', val: formatNumber(balance), label: 'Total Karma Coins', onPress: () => navigation.navigate('Wallet') },
                  { icon: Flame, color: '#fb923c', val: `${streak}`, label: 'Pickup streak', onPress: () => setShowStreak(true) },
                  { icon: Trophy, color: '#c084fc', val: `${quizStreak}`, label: 'Eco Quiz Streak', onPress: () => setShowQuizCal(true) },
                  { icon: Package, color: '#22d3ee', val: `${totalPickups}`, label: 'Sustainability Actions', onPress: () => navigation.navigate('Orders', { tab: 'History', at: Date.now() }) },
                ].map((st: { icon: any; color: string; val: string; label: string; onPress?: () => void }, i) => (
                  <TouchableOpacity key={i} style={z.statCard} disabled={!st.onPress} onPress={st.onPress} activeOpacity={0.8} accessibilityRole={st.onPress ? 'button' : undefined}>
                    {diwali && <DiwaliGoldBorder delay={i * 1} />}
                    {kids && <KidsRainbowBorder delay={i * 1} />}
                    <View style={z.statTop}>
                      <View style={[z.statIconBg, { backgroundColor: st.color + '20' }]}>
                        <st.icon size={18} color={st.color} />
                      </View>
                      <Text style={z.statLabel}>{st.label}</Text>
                    </View>
                    <Text style={[z.statVal, { color: st.color }]}>{st.val}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>
        {!!festival?.ticker.length && <View style={[z.container, { paddingHorizontal: pad }]}><FestiveTicker /></View>}
      </LinearGradient>

      {festival?.banner && (
        <View style={[z.container, { paddingHorizontal: pad, marginTop: 24 }]}>
          <FestiveHomeBanner wide={!isMobile} onNavigate={(target) => navigation.navigate(target)} />
        </View>
      )}

      {/* A missed day can be frozen only today; doing a quiz, pickup or referral first restarts the streak. */}
      {rewardStreak?.freezeAvailable && (
        <View style={[z.container, { marginTop: 20, paddingHorizontal: pad }]}>
          <TouchableOpacity activeOpacity={0.9} onPress={() => nav('Wallet')} style={z.freezeBanner} accessibilityRole="button">
            <Snowflake size={22} color="#0ea5e9" />
            <View style={{ flex: 1 }}>
              <Text style={z.freezeTitle}>Your {rewardStreak.currentStreak}-day reward streak is at risk</Text>
              <Text style={z.freezeText}>
                {rewardStreak.atRiskForDate ? `You missed ${new Date(`${rewardStreak.atRiskForDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. ` : ''}
                Freeze it in your wallet before you play the quiz or book a pickup today, or your tier drops to Bronze.
              </Text>
            </View>
            <View style={z.freezeCta}><Text style={z.freezeCtaText}>Freeze</Text></View>
          </TouchableOpacity>
        </View>
      )}

      {/* Welcome bonus banner — shown once, right after claiming on the scratch card */}
      {showWelcomeBonusBanner && (
        <View style={[z.container, { marginTop: 20, paddingHorizontal: pad }]}>
          <TouchableOpacity activeOpacity={0.9} onPress={() => setShowWelcomeBonusBanner(false)}>
            <LinearGradient colors={['#166534', '#15803d', '#22c55e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={z.welcomeBonusBanner}>
              <KarmaCoin size={30} />
              <Text style={z.welcomeBonusText}>🎁 Welcome, Early Bird! Your {formatNumber(EARLY_BIRD_COINS)} Karma Coins have been credited successfully. Schedule your first pickup today and unlock even more rewards, badges, and exclusive partner vouchers.</Text>
              <X size={16} color="rgba(255,255,255,0.7)" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}

      {diwali && (
        <View style={[z.container, { marginTop: 24, paddingHorizontal: pad, gap: 20 }]}>
          <DiwaliDiyaTracker
            litDays={[...quizDays, ...pickupDays]}
            seenKey={`diwaliDiyasSeen_${userSuffix}`}
            onQuiz={() => nav('Quiz')}
            onPickup={() => nav('SchedulePickup')}
            isMobile={isMobile}
          />
          <DiwaliCleanupCard onPress={() => nav('SchedulePickup')} isMobile={isMobile} />
        </View>
      )}
      {kids && (
        <View style={[z.container, { marginTop: 24, paddingHorizontal: pad }]}>
          <KidsToyCard onPress={() => nav('SchedulePickup')} onCertificate={() => setShowKidsGreeting(true)} isMobile={isMobile} />
        </View>
      )}
      {kids && (
        <KidsGreetingModal
          visible={showKidsGreeting}
          name={userName}
          pickups={totalPickups}
          quizDays={quizDays.length}
          onClose={() => setShowKidsGreeting(false)}
          onQuiz={() => { setShowKidsGreeting(false); nav('Quiz'); }}
        />
      )}
      {diwali && (
        <DiwaliGreetingModal visible={showDiwaliGreeting} name={userName} pickups={totalPickups} onClose={() => setShowDiwaliGreeting(false)} />
      )}

      {/* ════════ TWO ACTION CARDS: Schedule + Quiz ════════ */}
      <View style={[z.container, { marginTop: 24, paddingHorizontal: pad }]}>
        <View style={[z.actionPair, isMobile && { flexDirection: 'column' }]}>
          {/* Schedule Pickup */}
          <TouchableOpacity style={z.actionCard} activeOpacity={0.85} onPress={() => nav('SchedulePickup')}>
            <LinearGradient colors={['#052e16', '#166534']} style={z.actionCardGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
              <View style={z.actionCardDecor} />
              <FestiveCardCap height={16} />
              <View style={z.actionCardTop}>
                <View style={z.actionCardIconBg}>
                  <Truck size={28} color="#4ade80" />
                </View>
                <ArrowRight size={20} color="rgba(255,255,255,0.4)" />
              </View>
              <Text style={z.actionCardTitle}>Schedule a pickup</Text>
              <Text style={z.actionCardSub}>Turn your clutter into KarmaCoins — sustainable pickup, zero effort, planet-friendly</Text>
              <View style={z.actionCardCTA}>
                <Text style={z.actionCardCTAText}>Schedule now</Text>
                <ArrowRight size={14} color="#4ade80" />
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* Daily Quiz */}
          <TouchableOpacity style={z.actionCard} activeOpacity={0.85} onPress={() => nav('Quiz')}>
            <LinearGradient colors={['#3b0764', '#6b21a8']} style={z.actionCardGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
              <View style={[z.actionCardDecor, { backgroundColor: 'rgba(168,85,247,0.2)' }]} />
              <FestiveCardCap height={16} />
              <View style={z.actionCardTop}>
                <View style={[z.actionCardIconBg, { backgroundColor: 'rgba(168,85,247,0.2)' }]}>
                  <Gamepad2 size={28} color="#c084fc" />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {quizPlayedToday === false && <QuizLiveChip />}
                  <View style={z.streakChip}>
                    <Flame size={12} color="#fb923c" />
                    <Text style={z.streakChipText}>{quizStreak} streak</Text>
                  </View>
                  <ArrowRight size={20} color="rgba(255,255,255,0.4)" />
                </View>
              </View>
              <Text style={z.actionCardTitle}>Daily eco-quiz</Text>
              <Text style={z.actionCardSub}>Test your green IQ — earn KarmaCoins XP daily</Text>
              {quizPlayedToday ? (
                <View style={z.actionCardCTA}>
                  <BadgeCheck size={14} color="#c084fc" />
                  <Text style={[z.actionCardCTAText, { color: '#c084fc' }]}>Played today · unlocks 12:00 AM</Text>
                </View>
              ) : (
                <View style={z.actionCardCTA}>
                  <Text style={[z.actionCardCTAText, { color: '#c084fc' }]}>Play now</Text>
                  <ArrowRight size={14} color="#c084fc" />
                </View>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>

      {/* ════════ REFER BANNER ════════ */}
      <View style={[z.container, { marginTop: 28, paddingHorizontal: pad }]}>
        <LinearGradient colors={['#4338ca', '#7c3aed', '#db2777']} style={[z.referBanner, isMobile && { flexDirection: 'column', gap: 16, padding: 20 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <View style={z.referBannerDecor} />
          <View style={{ flex: isMobile ? undefined : 1, zIndex: 1 }}>
            <Text style={[z.referTitle, isMobile && { fontSize: 18 }]}>Invite friends, earn together</Text>
            <Text style={z.referSub}>Share your referral code. When a friend signs up with it and verifies their phone number, you both get 1,000 bonus KarmaCoins XP</Text>
          </View>
          <TouchableOpacity style={z.referBtn} onPress={() => nav('Referral')}>
            <Users size={18} color="#422006" />
            <Text style={z.referBtnText}>Refer now</Text>
          </TouchableOpacity>
        </LinearGradient>
      </View>


      {/* ════════ IMPACT — carbon footprint entry (reuses the order card styles). Hidden until the carbon API is live. ════════ */}
      {CARBON_API_READY && (
        <View style={[z.container, { marginTop: 28, paddingHorizontal: pad }]}>
          <View style={z.sectionHead}>
            <View>
              <Text style={z.sectionLabel}>IMPACT</Text>
              <Text style={z.sectionTitle}>Your impact</Text>
            </View>
          </View>
          <CarbonImpactCard onPress={() => nav('CarbonFootprint')} />
        </View>
      )}

      {/* ════════ DISCOVER FEATURES ════════ */}
      <View style={[z.container, { marginTop: 28, paddingHorizontal: pad }]}>
        <View style={z.sectionHead}>
          <View>
            <Text style={z.sectionLabel}>EXPLORE</Text>
            <Text style={z.sectionTitle}>Discover features</Text>
          </View>
        </View>

        <View style={[z.discoverRow, isMobile && { gap: 10 }]}>
          {FEATURE_DETAILS.filter((f) => f.id !== 'carbon' || CARBON_API_READY).map((f, i) => {
            const Icon = f.icon || Package;
            const cardW = isMobile ? Math.floor((width - 2 * pad - 10) / 2) : undefined;
            return (
              <TouchableOpacity
                key={f.id}
                style={[z.discoverCard, cardW ? { width: cardW } : undefined]}
                activeOpacity={0.85}
                onPress={() => (f.id === 'knowledge' ? nav('KnowledgeHub') : (f as any).route ? nav((f as any).route) : setSelectedFeature(f))}
              >
                <LinearGradient colors={f.gradient} style={z.discoverCardInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                  <View style={z.discoverCardDecor} />
                  <View style={z.discoverIconBg}>
                    <Icon size={24} color="rgba(255,255,255,0.9)" />
                  </View>
                  <Text style={z.discoverCardTitle}>{f.title}</Text>
                  <Text style={z.discoverCardDesc}>{f.desc.substring(0, 50)}...</Text>
                  <View style={z.discoverCardArrow}>
                    <ArrowRight size={14} color="rgba(255,255,255,0.5)" />
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* ════════ RECENT ORDERS (full width) ════════ */}
      <View style={[z.container, { marginTop: 28, paddingHorizontal: pad }]}>
        <View style={z.sectionHead}>
          <View>
            <Text style={z.sectionLabel}>ACTIVITY</Text>
            <Text style={z.sectionTitle}>Recent orders</Text>
          </View>
          <TouchableOpacity onPress={() => nav('Orders')}>
            <Text style={z.viewAll}>View all orders →</Text>
          </TouchableOpacity>
        </View>

        {recentOrders.length === 0 ? (
          <View style={z.emptyOrders}>
            <Package size={44} color={colors.border} />
            <Text style={z.emptyText}>No orders yet</Text>
            <TouchableOpacity style={z.emptyBtn} onPress={() => nav('SchedulePickup')}>
              <Text style={z.emptyBtnText}>Schedule your first pickup</Text>
            </TouchableOpacity>
          </View>
        ) : isMobile ? (
          <View style={{ gap: 10 }}>
            {recentOrders.map((order, i) => {
              const sc = STATUS_CLR[order.status] || STATUS_CLR.Scheduled;
              return (
                <TouchableOpacity key={i} style={z.mobileOrderCard} onPress={() => nav('BookingDetails', { booking: order.raw })} activeOpacity={0.7}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                      <View style={z.orderDot}><Package size={14} color="#15803d" /></View>
                      <Text style={[z.orderItemText, { flexShrink: 1 }]} numberOfLines={1}>{order.type}</Text>
                    </View>
                    <View style={[z.statusPill, { backgroundColor: sc.bg }]}>
                      <Text style={[z.statusPillText, { color: sc.text }]}>{order.status}</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={z.ordersCellText}>{order.id} · {order.date}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={z.orderCoinsText}>{order.credits == null ? '—' : `${formatBookingCoins(order.credits)} coins`}</Text>
                      <View style={[z.orderArrow, { backgroundColor: colors.primarySoft }]}>
                        <ChevronRight size={14} color={colors.primary} strokeWidth={2.75} />
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={z.ordersTable}>
            <View style={z.ordersHead}>
              <Text style={[z.ordersHeadText, z.ordersCol, { flex: 2 }]}>Item</Text>
              <Text style={[z.ordersHeadText, z.ordersCol, { flex: 1.5 }]}>Order ID</Text>
              <Text style={[z.ordersHeadText, z.ordersCol, { flex: 1.5 }]}>Date</Text>
              <Text style={[z.ordersHeadText, z.ordersCol, { flex: 1 }]}>Status</Text>
              <Text style={[z.ordersHeadText, z.ordersCol, { flex: 1, textAlign: 'right' }]}>Coins</Text>
              <View style={z.ordersChevron} />
            </View>
            {recentOrders.map((order, i) => {
              const sc = STATUS_CLR[order.status] || STATUS_CLR.Scheduled;
              return (
                <TouchableOpacity key={i} style={[z.ordersRow, i % 2 === 0 && { backgroundColor: colors.surfaceAlt }]} onPress={() => nav('BookingDetails', { booking: order.raw })} activeOpacity={0.7}>
                  <View style={[z.ordersCell, z.ordersCol, { flex: 2, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                    <View style={z.orderDot}><Package size={14} color="#15803d" /></View>
                    <Text style={[z.orderItemText, { flex: 1 }]} numberOfLines={1}>{order.type}</Text>
                  </View>
                  <Text style={[z.ordersCellText, z.ordersCol, { flex: 1.5 }]} numberOfLines={1}>{order.id}</Text>
                  <Text style={[z.ordersCellText, z.ordersCol, { flex: 1.5 }]} numberOfLines={1}>{order.date}</Text>
                  <View style={[z.ordersCol, { flex: 1 }]}>
                    <View style={[z.statusPill, { backgroundColor: sc.bg }]}>
                      <Text style={[z.statusPillText, { color: sc.text }]}>{order.status}</Text>
                    </View>
                  </View>
                  <Text style={[z.orderCoinsText, z.ordersCol, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>{formatBookingCoins(order.credits)}</Text>
                  <View style={z.ordersChevron}>
                    <View style={[z.orderArrow, { backgroundColor: colors.primarySoft }]}>
                      <ChevronRight size={14} color={colors.primary} strokeWidth={2.75} />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      <FestiveWinterScene />
      <View style={{ height: 60 }} />
      <WebFooter />


      {/* ════════ FEATURE DETAIL MODAL ════════ */}
      {selectedFeature && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setSelectedFeature(null)}>
          <TouchableOpacity style={z.modalOverlay} activeOpacity={1} onPress={() => setSelectedFeature(null)}>
            <TouchableOpacity activeOpacity={1} style={z.modalCard} onPress={() => {}}>
              <LinearGradient colors={selectedFeature.gradient} style={z.modalHeader}>
                <View style={z.modalHeaderDecor} />
                <Text style={z.modalEmoji}>{selectedFeature.emoji}</Text>
                <Text style={z.modalTitle}>{selectedFeature.title}</Text>
                <Text style={z.modalDesc}>{selectedFeature.desc}</Text>
                <TouchableOpacity style={z.modalCloseBtn} onPress={() => setSelectedFeature(null)}>
                  <X size={18} color="rgba(255,255,255,0.7)" />
                </TouchableOpacity>
              </LinearGradient>

              <View style={z.modalBody}>
                <Text style={z.modalStepsTitle}>How it works</Text>
                {selectedFeature.steps.map((step, i) => (
                  <View key={i} style={z.modalStep}>
                    <View style={[z.modalStepNum, { backgroundColor: selectedFeature.accent + '20' }]}>
                      <Text style={[z.modalStepNumText, { color: selectedFeature.accent }]}>{i + 1}</Text>
                    </View>
                    <Text style={z.modalStepText}>{step}</Text>
                  </View>
                ))}

                <View style={[z.modalBenefit, { backgroundColor: selectedFeature.accent + '12', borderColor: selectedFeature.accent + '30' }]}>
                  <CheckCircle2 size={18} color={selectedFeature.accent} />
                  <Text style={[z.modalBenefitText, { color: selectedFeature.accent }]}>{selectedFeature.benefit}</Text>
                </View>

                {(selectedFeature as any).navTarget && (
                  <TouchableOpacity
                    style={[z.modalCta, { backgroundColor: selectedFeature.gradient[1] }]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    onPress={() => {
                      const target = (selectedFeature as any).navTarget;
                      setSelectedFeature(null);
                      nav(target);
                    }}
                  >
                    <Text style={z.modalCtaText}>{(selectedFeature as any).ctaLabel}</Text>
                    <ArrowRight size={16} color="#ffffff" />
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}
    </ScrollView>

    <StreakModal visible={showStreak} onClose={() => setShowStreak(false)} streak={streak} activeToday={pickupToday} />
    <QuizCalendarModal visible={showQuizCal} onClose={() => setShowQuizCal(false)} playedDates={quizDays} unfinishedDates={quizUnfinished} streak={quizStreak} />
    {showLaunchPopup && <LaunchDayPopup onClose={() => setShowLaunchPopup(false)} />}
    <FestiveScreenEffect />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  container: { maxWidth: MAX, width: '100%', alignSelf: 'center', paddingHorizontal: 32 },

  // Hero — compact
  hero: { paddingTop: 24, paddingBottom: 28, position: 'relative', overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  heroDecor1: { position: 'absolute', top: -80, right: -80, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.03)' },
  heroDecor2: { position: 'absolute', bottom: -50, left: '25%', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.02)' },
  heroGrid: { flexDirection: 'row', gap: 32, alignItems: 'center' },
  heroLeft: { flex: 1 },
  heroGreet: { color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase' },
  heroName: { color: 'white', fontSize: 22, fontWeight: '900', letterSpacing: -0.3, marginBottom: 16 },
  heroBalance: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  // No background/border circle here — a static ring behind the coin shows
  // through as a "second circle" while the coin does its 3D spin.
  heroCoinGlow: { alignItems: 'center', justifyContent: 'center' },
  heroBalNum: { fontSize: 38, fontWeight: '900', color: 'white', letterSpacing: -2 },
  heroBalLabel: { fontSize: 12, color: 'rgba(255,255,255,0.4)', fontWeight: '600', marginTop: 1 },
  redeemBanner: { marginTop: 14, maxWidth: 320, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  redeemBannerText: { color: 'rgba(255,255,255,0.75)', fontSize: 11.5, fontWeight: '600', lineHeight: 16 },

  // Stats — single horizontal row on right
  heroRight: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', alignItems: 'center' },
  statTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  statIconBg: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  statVal: { fontSize: 20, fontWeight: '900', marginBottom: 2 },
  statLabel: { fontSize: 10, color: 'rgba(255,255,255,0.4)', fontWeight: '600' },

  // Action pair
  actionPair: { flexDirection: 'row', gap: 20 },
  actionCard: { flex: 1, borderRadius: 18, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.1, shadowRadius: 16, elevation: 6 },
  actionCardGrad: { flex: 1, padding: 22, minHeight: 160, justifyContent: 'space-between', position: 'relative', overflow: 'hidden' },
  actionCardDecor: { position: 'absolute', top: -25, right: -25, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(74,222,128,0.1)' },
  actionCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  actionCardIconBg: { width: 44, height: 44, borderRadius: 13, backgroundColor: 'rgba(74,222,128,0.15)', alignItems: 'center', justifyContent: 'center' },
  actionCardTitle: { color: 'white', fontSize: 18, fontWeight: '900', marginBottom: 4, letterSpacing: -0.3 },
  actionCardSub: { color: 'rgba(255,255,255,0.55)', fontSize: 12, fontWeight: '500', lineHeight: 18, marginBottom: 12 },
  actionCardCTA: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionCardCTAText: { color: '#4ade80', fontWeight: '800', fontSize: 14 },
  streakChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  streakChipText: { color: '#fbbf24', fontSize: 12, fontWeight: '700' },
  liveChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(239,68,68,0.18)', borderWidth: 1, borderColor: 'rgba(248,113,113,0.5)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#f87171' },
  liveChipText: { color: '#fecaca', fontSize: 12, fontWeight: '800' },

  // Section headers
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 },
  sectionLabel: { fontSize: 10, fontWeight: '900', color: '#16a34a', letterSpacing: 2, marginBottom: 3 },
  sectionTitle: { fontSize: 20, fontWeight: '900', color: c.text, letterSpacing: -0.3 },
  viewAll: { color: '#16a34a', fontWeight: '700', fontSize: 14 },

  // Discover
  discoverRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'center' },
  discoverCard: { width: '31.5%', borderRadius: 16, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 3 },
  discoverCardInner: { padding: 18, minHeight: 150, justifyContent: 'space-between', position: 'relative', overflow: 'hidden' },
  discoverCardDecor: { position: 'absolute', top: -15, right: -15, width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.08)' },
  discoverIconBg: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  discoverCardTitle: { color: 'white', fontSize: 14, fontWeight: '800', marginBottom: 4 },
  discoverCardDesc: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '500', lineHeight: 16 },
  discoverCardArrow: { position: 'absolute', bottom: 16, right: 16, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },

  // Orders table
  ordersTable: { backgroundColor: c.surface, borderRadius: 20, overflow: 'hidden', shadowColor: c.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.04, shadowRadius: 12, elevation: 2, borderWidth: 1, borderColor: c.border },
  ordersHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, backgroundColor: c.surfaceAlt, borderBottomWidth: 1, borderBottomColor: c.border },
  ordersHeadText: { fontSize: 11, fontWeight: '800', color: c.textFaint, textTransform: 'uppercase', letterSpacing: 0.5 },
  ordersRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: c.border },
  ordersCell: {},
  // Same flex basis and right gap in the header and every row, so columns line up.
  ordersCol: { minWidth: 0, flexBasis: 0, paddingRight: 12 },
  ordersChevron: { width: 24, alignItems: 'flex-end' },
  ordersCellText: { fontSize: 13, fontWeight: '600', color: c.textMuted },
  orderDot: { width: 32, height: 32, borderRadius: 10, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  orderItemText: { fontSize: 14, fontWeight: '700', color: c.text },
  statusPill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusPillText: { fontSize: 11, fontWeight: '800' },
  orderCoinsText: { fontSize: 14, fontWeight: '800', color: '#16a34a' },
  orderArrow: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },

  mobileOrderCard: { backgroundColor: c.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: c.border, shadowColor: c.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 1 },
  emptyOrders: { backgroundColor: c.surface, borderRadius: 20, padding: 50, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: c.border },
  emptyText: { color: c.textFaint, fontSize: 15, fontWeight: '600' },
  emptyBtn: { backgroundColor: '#15803d', borderRadius: 14, paddingHorizontal: 24, paddingVertical: 14, marginTop: 8 },
  emptyBtnText: { color: 'white', fontWeight: '800', fontSize: 14 },

  // Refer banner
  referBanner: { borderRadius: 24, padding: 32, flexDirection: 'row', alignItems: 'center', gap: 32, overflow: 'hidden', position: 'relative' },
  referBannerDecor: { position: 'absolute', top: -40, right: 100, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.1)' },
  referTitle: { color: 'white', fontSize: 22, fontWeight: '900', marginBottom: 8 },
  referSub: { color: 'rgba(255,255,255,0.6)', fontSize: 14, fontWeight: '500', lineHeight: 22 },
  referBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#facc15', borderRadius: 14, paddingHorizontal: 24, paddingVertical: 14, flexShrink: 0 },
  referBtnText: { color: '#422006', fontWeight: '900', fontSize: 15 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 460, backgroundColor: c.surface, borderRadius: 24, overflow: 'hidden', shadowColor: c.shadow, shadowOffset: { width: 0, height: 20 }, shadowOpacity: 0.25, shadowRadius: 40, elevation: 20 },
  modalHeader: { padding: 28, paddingTop: 32, position: 'relative', overflow: 'hidden' },
  modalHeaderDecor: { position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.08)' },
  modalCloseBtn: { position: 'absolute', top: 16, right: 16, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  modalEmoji: { fontSize: 40, marginBottom: 12 },
  modalTitle: { color: 'white', fontSize: 24, fontWeight: '900', marginBottom: 8, letterSpacing: -0.5 },
  modalDesc: { color: 'rgba(255,255,255,0.75)', fontSize: 14, fontWeight: '500', lineHeight: 22 },
  modalBody: { padding: 28 },
  modalStepsTitle: { fontSize: 14, fontWeight: '800', color: c.text, marginBottom: 16, textTransform: 'uppercase', letterSpacing: 1 },
  modalStep: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
  modalStepNum: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  modalStepNumText: { fontSize: 14, fontWeight: '900' },
  modalStepText: { fontSize: 15, fontWeight: '600', color: c.textMuted, flex: 1 },
  modalBenefit: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 14, borderRadius: 14, borderWidth: 1 },
  modalBenefitText: { fontSize: 14, fontWeight: '800' },
  modalCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, height: 48, borderRadius: 14 },
  modalCtaText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },

  // Welcome bonus banner
  welcomeBonusBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 18, padding: 16 },
  freezeBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#f0f9ff', borderWidth: 1, borderColor: '#bae6fd' },
  freezeTitle: { color: '#0369a1', fontSize: 14, fontWeight: '900', marginBottom: 2 },
  freezeText: { color: '#0c4a6e', fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  freezeCta: { backgroundColor: '#0ea5e9', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 100 },
  freezeCtaText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },
  welcomeBonusText: { flex: 1, color: 'white', fontSize: 13, fontWeight: '700', lineHeight: 19 },

  // Featured rewards
  rewardCard: { width: 150, borderRadius: 18, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 2 },
  rewardCardInner: { padding: 16, minHeight: 130, justifyContent: 'center' },
  rewardCardEmoji: { fontSize: 30, marginBottom: 10 },
  rewardCardBrand: { color: 'white', fontSize: 14, fontWeight: '900', marginBottom: 3 },
  rewardCardLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: '600', lineHeight: 15 },
  firstPickupCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#15803d', borderRadius: 16, paddingVertical: 16, marginTop: 18 },
  firstPickupCtaText: { color: 'white', fontSize: 15, fontWeight: '900' },
}));
