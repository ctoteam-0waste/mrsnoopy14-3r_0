import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Modal, Animated, Dimensions, Platform, Image, useWindowDimensions, AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken } from '../utils/tokenStore';
import { LinearGradient } from 'expo-linear-gradient';
import { Bell, ChevronRight, Truck, Camera, Clock, Users, Package, Flame, Gamepad2, Gift, Star, ShieldCheck, Coins, BadgeCheck, ArrowRight, X, WifiOff, RefreshCw, Trophy, Snowflake, Leaf } from 'lucide-react-native';
import { useTheme, makeStyles } from '../theme';
import { bookingCoins, formatBookingCoins, bookingBoost } from '../utils/bookingCoins';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { NotificationPanel } from '../components/shared/NotificationPanel';
import NotificationPermissionBanner from '../components/shared/NotificationPermissionBanner';
import NotificationPrimerModal from '../components/shared/NotificationPrimerModal';
import { UserAvatar } from '../components/shared/UserAvatar';
import { Avatar } from '../components/shared/Avatar';
import { resolveAvatar } from '../utils/avatar';
import { AnimatedPickupCta } from '../components/shared/AnimatedPickupCta';
import { QuizCalendarModal } from '../components/shared/QuizCalendarModal';
import { loadQuizDays, QuizDays } from '../utils/quizHistory';
import { StreakModal } from '../components/shared/StreakModal';
import { LaunchDayPopup } from '../components/shared/LaunchDayPopup';
import { CoachMarkTour, CoachMarkStep } from '../components/shared/CoachMarkTour';
import { hasSeenTour, markTourSeen, TourId } from '../utils/coachMarks';
import { tabBarHeight } from '../utils/layout';
import { useNotifications } from '../context/NotificationContext';
import { profileService } from '../services/profile';
import { getLocalDateStr } from '../utils/quizDate';
import { bookingService } from '../services/booking';
import { streakService, StreakStatus } from '../services/streak';
import { loadPickupStreak } from '../utils/pickupStreak';
import { BACKEND_BASE } from '../services/api';
import { showRedeemInfoOnce, useRedeemNotice } from '../utils/redeemInfo';
import { useUserSocket } from '../context/UserSocketContext';
import { CarbonImpactCard } from '../components/carbon/CarbonImpactCard';
import { CARBON_API_READY } from '../services/carbon';
import { getStableUserSuffix } from '../utils/userId';
import { isLaunchDay } from '../utils/launchDay';
import { EARLY_BIRD_COINS } from '../utils/earlyBird';
import { bookingStatusLabel } from '../utils/bookingStatus';
import { rememberBooking } from '../utils/bookingCache';
import { formatNumber } from '../utils/numberFormat';
import { ARTICLES, articleThumb } from '../data/articles';
import { remoteImage } from '../utils/remoteImage';
import { festiveHeaderColors, festiveEdge, hasFestiveHeader } from '../theme/festival';
import { FestiveBackdrop, FestiveHeaderDecor, FestiveHeaderFigures, FestiveTicker, BoostChip, FestiveHomeBanner, FestiveScreenEffect, FestiveWinterScene, FestiveCardCap } from '../components/festive/Festival';

// Articles shown in the Home carousel; the full list is in Knowledge hub.
const HOME_ARTICLES = 6;


const STATUS_COLOR: any = {
  Completed: { bg: "rgba(22,163,74,0.1)", text: "#16a34a", dot: "#16a34a" },
  "In progress": { bg: "rgba(245,158,11,0.1)", text: "#d97706", dot: "#f59e0b" },
  Scheduled: { bg: "rgba(2,132,199,0.1)", text: "#0284c7", dot: "#0284c7" },
  Cancelled: { bg: "rgba(220,38,38,0.1)", text: "#dc2626", dot: "#dc2626" },
};

const CARD_WIDTH = Math.round(Dimensions.get('window').width * 0.42);

const FEATURES = [
  {
    id: 'pickup',
    emoji: '🚛',
    tag: 'PICKUP',
    title: 'Schedule a pickup',
    desc: 'Give your old items a second life — book a pickup in 3 taps and earn KarmaCoins XP for going green.',
    benefit: 'Earn Credits on Pickup',
    benefitIcon: <Coins size={16} color="#f59e0b" />,
    bg: ['#064e3b', '#065f46'] as [string, string],
    accent: '#4ade80',
    steps: ['Select item type', 'Choose time slot', 'Earn Credits ✅'],
    navTarget: 'SchedulePickup',
    ctaLabel: 'Schedule now',
  },
  {
    id: 'carbon',
    emoji: '🌱',
    tag: 'CARBON',
    title: 'Carbon footprint',
    desc: 'Answer a few quick questions about your day to see your carbon footprint, where it comes from, and simple ways to cut it.',
    benefit: 'Know & cut your CO₂',
    benefitIcon: <Leaf size={16} color="#bef264" />,
    bg: ['#365314', '#4d7c0f'] as [string, string],
    accent: '#bef264',
    steps: ['Tap your answers', 'See your footprint 🌍', 'Track it monthly'],
    navTarget: 'CarbonFootprint',
    ctaLabel: 'Calculate my footprint',
  },
  {
    id: 'earn',
    emoji: '🪙',
    tag: 'EARN',
    title: 'KarmaCoins XP',
    desc: 'Your coins live in two wallets — Pickup coins from every pickup (always 10 = ₹1), and Reward coins from quizzes, referrals and more that grow in value as your streak runs.',
    benefit: 'Pickup + Reward coins',
    benefitIcon: <Star size={16} color="#fbbf24" fill="#fbbf24" />,
    bg: ['#312e81', '#4338ca'] as [string, string],
    accent: '#a78bfa',
    steps: ['Earn in 2 wallets', 'Grow your streak 🔥', 'Redeem for cash'],
    navTarget: 'Wallet',
    ctaLabel: 'View my wallet',
  },
  {
    id: 'redeem',
    emoji: '🎁',
    tag: 'REDEEM',
    title: 'Amazing rewards',
    desc: 'Use your credits for eco products, vouchers, plant trees, or donate to green causes. Real rewards, real impact.',
    benefit: 'Eco-friendly Goodies',
    benefitIcon: <Gift size={16} color="#f472b6" />,
    bg: ['#831843', '#9d174d'] as [string, string],
    accent: '#f472b6',
    steps: ['Earn credits', 'Open Store 🛍️', 'Redeem & smile'],
    navTarget: 'Store',
    ctaLabel: 'Open store',
  },
  {
    id: 'impact',
    emoji: '🌍',
    tag: 'IMPACT',
    title: 'Your green impact',
    desc: 'See your personal contribution — CO₂ saved, trees equivalent, and your rank among eco heroes in your city.',
    benefit: 'Track Your Journey',
    benefitIcon: <ShieldCheck size={16} color="#34d399" />,
    bg: ['#0c4a6e', '#0369a1'] as [string, string],
    accent: '#38bdf8',
    steps: ['Recover more', 'Climb ranks 📊', 'Become Eco Hero 🏆'],
    navTarget: 'Profile',
    ctaLabel: 'See my impact',
  },
  {
    id: 'refer',
    emoji: '👥',
    tag: 'REFER',
    title: 'Invite friends',
    desc: 'Share your referral code. When your friend signs up with it and verifies their phone number, you both get 1,000 bonus KarmaCoins XP!',
    benefit: 'Bonus for Every Friend',
    benefitIcon: <Coins size={16} color="#fb923c" />,
    bg: ['#134e4a', '#0f766e'] as [string, string],
    accent: '#2dd4bf',
    steps: ['Share code', 'Friend joins 🤝', 'Both get rewards!'],
    navTarget: 'Referral',
    ctaLabel: 'Invite friends',
  },
];

function FeatureCard({ feature, onPress }: { feature: typeof FEATURES[0], onPress: () => void }) {
  const styles = useStyles();
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress}>
      <LinearGradient colors={feature.bg} style={[styles.featureCard, { width: CARD_WIDTH }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <View style={styles.featureTagRow}>
          <View style={[styles.featureTag, { backgroundColor: feature.accent + '30', borderColor: feature.accent + '60' }]}>
            <Text style={[styles.featureTagText, { color: feature.accent }]}>{feature.tag}</Text>
          </View>
        </View>

        <View style={styles.featureMedia}>
          {feature.id === 'earn'
            ? <KarmaCoin size={40} />
            : <Text style={styles.featureEmoji}>{feature.emoji}</Text>}
        </View>
        <Text style={styles.featureTitle} numberOfLines={2}>{feature.title}</Text>

        <View style={styles.featureActionRow}>
          <Text style={[styles.featureActionText, { color: feature.accent }]}>Learn more</Text>
          <ArrowRight size={12} color={feature.accent} />
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}


function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still awake, night owl? 🦉';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardScreen({ navigation, route }: any) {
  const styles = useStyles();
  const { colors, festival } = useTheme();
  const redeemNote = useRedeemNotice();
  const [userName, setUserName] = useState('Loading...');
  const [userGender, setUserGender] = useState<string | null>(null);
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [streak, setStreak] = useState(0);
  const [pickupToday, setPickupToday] = useState(false);
  const [rewardStreak, setRewardStreak] = useState<StreakStatus | null>(null);
  const [quizUnfinished, setQuizUnfinished] = useState<string[]>([]);
  const [quizStreak, setQuizStreak] = useState(0);
  const [isOffline, setIsOffline] = useState(false);
  const offlineAnim = useRef(new Animated.Value(0)).current;
  const [quizHistory, setQuizHistory] = useState<string[]>([]);
  const [showQuizCal, setShowQuizCal] = useState(false);
  const [showStreak, setShowStreak] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const { notifications, unreadCount, markRead, markAllRead, clearAll } = useNotifications();
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [totalPickups, setTotalPickups] = useState(0);
  const [selectedFeature, setSelectedFeature] = useState<typeof FEATURES[0] | null>(null);
  const [quizPlayedToday, setQuizPlayedToday] = useState(false);
  const [showLaunchPopup, setShowLaunchPopup] = useState(false);
  const [showWelcomeBonusBanner, setShowWelcomeBonusBanner] = useState(false);

  // First-visit tour. 'pending' waits for the launch-day popup to close; the
  // notification primer and redeem-info popup are held until the tour is 'done'.
  const [tourState, setTourState] = useState<'checking' | 'pending' | 'running' | 'done'>('checking');
  const insets = useSafeAreaInsets();
  const { width: windowW, height: windowH } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const balanceRef = useRef<View>(null);
  const pickupRef = useRef<View>(null);
  const quizRef = useRef<View>(null);
  const impactRef = useRef<View>(null);
  const sectionY = useRef({ pickup: 0, impact: 0, quiz: 0 });
  type TourScroll = keyof typeof sectionY.current | 'top' | 'stay';
  // Four steps (KAR-961): Skip or Back on every card, and a user who has seen it
  // once never gets it again on any device (see utils/coachMarks).
  const tourSteps: (CoachMarkStep & { scroll: TourScroll })[] = [
    {
      targetRef: pickupRef,
      scroll: 'pickup',
      title: 'Schedule a pickup',
      body: 'Choose your recyclables and a time slot. A pickup partner collects them from your address, and you earn coins for every kg.',
    },
    {
      targetRef: balanceRef,
      scroll: 'top',
      title: 'Your KarmaCoins XP',
      body: 'Every pickup and daily quiz adds coins here. Tap Wallet to see your history and redeem coins for cash (10 XP = ₹1).',
    },
    {
      targetRef: quizRef,
      scroll: 'quiz',
      title: 'Daily eco-quiz',
      body: 'Answer 3 quick questions each day to earn bonus coins and grow your quiz streak.',
    },
    {
      getRect: () => {
        const h = tabBarHeight(insets.bottom);
        return { x: 0, y: windowH - h, width: windowW, height: h };
      },
      scroll: 'stay',
      title: 'Move around the app',
      body: 'Use these tabs to switch between Home, Orders, Wallet and Store. You can watch this tour again from Profile.',
    },
  ];
  // One-step "new feature" spotlights, each shown once to users who already know the app.
  const [spotlight, setSpotlight] = useState<TourId | null>(null);
  const spotlightSteps: Partial<Record<TourId, (CoachMarkStep & { scroll: TourScroll })[]>> = {
    'feature:carbon': [{
      targetRef: impactRef,
      scroll: 'impact',
      title: 'New: your carbon footprint',
      body: 'Answer 6 quick questions to see your monthly carbon footprint, where it comes from and how to bring it down.',
    }],
  };
  const finishSpotlight = async () => {
    const id = spotlight;
    setSpotlight(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    if (id) await markTourSeen(id);
  };
  const scrollToStep = (steps: { scroll: TourScroll }[]) => async (index: number) => {
    const target = steps[index].scroll;
    if (target === 'stay') return;
    const y = target === 'top' ? 0 : sectionY.current[target];
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 140), animated: true });
    await new Promise((r) => setTimeout(r, 400));
  };
  const finishTour = async () => {
    setTourState('done');
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    await markTourSeen('dashboard');
    const token = await getToken();
    showRedeemInfoOnce(`firstHomeRedeemInfo_${getStableUserSuffix(token)}`);
  };

  // Profile > App tour opens Home with replayTour set, to watch the tour again.
  useEffect(() => {
    if (!route?.params?.replayTour) return;
    setSpotlight(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    const t = setTimeout(() => setTourState('running'), 600);
    return () => clearTimeout(t);
  }, [route?.params?.replayTour]);

  // New signup arriving straight from the Welcome Celebration scratch card —
  // show the "coins added" banner once, then clear the param so it doesn't
  // reappear on the next tab focus.
  useEffect(() => {
    if (route?.params?.justClaimedWelcomeBonus) {
      setShowWelcomeBonusBanner(true);
      navigation.setParams({ justClaimedWelcomeBonus: undefined });
    }
  }, [route?.params?.justClaimedWelcomeBonus]);
  // A booking socket event (agent assigned, picked up...) refetches, so Recent orders
  // changes from Scheduled to In progress without leaving Home.
  const { latestUpdate } = useUserSocket();
  const refreshHomeRef = useRef<() => void>(() => {});
  useEffect(() => { if (latestUpdate) refreshHomeRef.current(); }, [latestUpdate]);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [profileData, ordersData] = await Promise.all([
          profileService.getProfile().catch(() => ({})),
          bookingService.getMyBookings().catch(() => [])
        ]);

        // A signed-in user without a verified phone (social sign-in) must verify it
        // first; this also catches the app being reopened on the OTP page.
        if (profileData?.isPhoneVerified === false) {
          (navigation.getParent() ?? navigation).reset({ index: 0, routes: [{ name: 'Login', params: { verifyPhone: true } }] });
          return;
        }
        if (profileData.name) setUserName(String(profileData.name).trim());
        setUserGender(profileData.demographics?.gender || profileData.gender || null);
        setAvatarId(await resolveAvatar(profileData, profileService.updateAvatar));
        setBalance(profileData.karmaCoins || profileData.coins || 0);

        if (ordersData && Array.isArray(ordersData)) {
          const formattedOrders = ordersData.slice(0, 2).map((order: any) => {
            const uiStatus = bookingStatusLabel(order.status, order);

            const dateObj = new Date(order.pickupDate);
            const dateStr = dateObj.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
            const mainCategory = order.categories?.[0]?.subCategory || order.categories?.[0]?.category || 'Mixed Waste';
            
            const rawId = order._id || order.id || '00000000';
            return {
              id: `#${rawId.substring(0, 8).toUpperCase()}`,
              type: mainCategory,
              date: dateStr,
              status: uiStatus,
              credits: bookingCoins(order),
              boosted: bookingBoost(order),
              raw: order,
            };
          });
          setRecentOrders(formattedOrders);
          setTotalPickups(ordersData.filter((o: any) => o.status === 'COMPLETED').length);
        }
      } catch (error) {
        console.error("Failed to load dashboard data", error);
      }
    };
    
    const fetchQuizStreak = async () => {
      const suffix = getStableUserSuffix(await getToken());
      const show = ({ days, unfinished, streak, playedToday }: QuizDays) => {
        setQuizHistory(days);
        setQuizUnfinished(unfinished);
        setQuizStreak(streak);
        setQuizPlayedToday(playedToday);
      };
      show(await loadQuizDays(suffix, false));
      show(await loadQuizDays(suffix));
    };

    // Pickup streak: days in a row with a completed pickup (GET /streak/pickup). The
    // reward streak (/streak/status) sets the tier; Home uses it only for the freeze prompt.
    const fetchPickupStreak = async () => {
      loadPickupStreak().then(({ streak: s, activeToday }) => { setStreak(s); setPickupToday(activeToday); }).catch(() => {});
      setRewardStreak(await streakService.getStatus().catch(() => null));
    };

    // Streaks change when the app comes back to the front and at midnight IST.
    const appState = AppState.addEventListener('change', (st) => {
      if (st === 'active') { fetchQuizStreak(); fetchPickupStreak(); }
    });
    let midnight: ReturnType<typeof setTimeout>;
    const scheduleMidnight = () => {
      const ist = Date.now() + 5.5 * 3600e3;
      midnight = setTimeout(() => { fetchQuizStreak(); fetchPickupStreak(); scheduleMidnight(); }, 86400e3 - (ist % 86400e3) + 2000);
    };
    scheduleMidnight();

    refreshHomeRef.current = fetchDashboardData;
    const unsubscribe = navigation.addListener('focus', () => {
      fetchDashboardData();
      fetchQuizStreak();
      fetchPickupStreak();
    });
    fetchDashboardData();
    fetchQuizStreak();
    fetchPickupStreak();

    (async () => {
      // Home redirects a user without a verified phone to the OTP page; don't start
      // its pop-ups (redeem info, tour, greetings) over that page.
      const prof = await profileService.getProfile().catch(() => null);
      if (prof?.isPhoneVerified === false) return;
      const token = await getToken();
      let launchPopup = false;

      if (isLaunchDay()) {
        const suffix = getStableUserSuffix(token);
        const todayStr = getLocalDateStr();
        const key = `launchDayConfettiSeen_${suffix}`;
        const lastSeen = await AsyncStorage.getItem(key);
        if (lastSeen !== todayStr) {
          launchPopup = true;
          setShowLaunchPopup(true);
          await AsyncStorage.setItem(key, todayStr);
        }
      }

      if (await hasSeenTour('dashboard', prof?.seenTours)) {
        setTourState('done');
        const redeemShown = await showRedeemInfoOnce(`firstHomeRedeemInfo_${getStableUserSuffix(token)}`);
        if (!redeemShown && !launchPopup && CARBON_API_READY && !(await hasSeenTour('feature:carbon', prof?.seenTours))) {
          setTimeout(() => setSpotlight('feature:carbon'), 1200);
        }
      } else if (launchPopup) {
        setTourState('pending');
      } else {
        // Let the header and sections lay out before measuring the first target.
        setTimeout(() => setTourState('running'), 900);
      }
    })();

    return () => { unsubscribe(); appState.remove(); clearTimeout(midnight); };
  }, [navigation]);

  // Network connectivity check
  const isOfflineRef = useRef(false);
  useEffect(() => {
    const setOnline = () => {
      if (isOfflineRef.current) {
        isOfflineRef.current = false;
        Animated.timing(offlineAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setIsOffline(false));
      }
    };
    const setOffline = () => {
      if (!isOfflineRef.current) {
        isOfflineRef.current = true;
        setIsOffline(true);
        Animated.timing(offlineAnim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
      }
    };

    if (Platform.OS === 'web') {
      if (!navigator.onLine) setOffline();
      window.addEventListener('online', setOnline);
      window.addEventListener('offline', setOffline);
      return () => {
        window.removeEventListener('online', setOnline);
        window.removeEventListener('offline', setOffline);
      };
    } else {
      const checkNet = () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        fetch(`${BACKEND_BASE}/`, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
          .then(() => { clearTimeout(timer); setOnline(); })
          .catch(() => { clearTimeout(timer); setOffline(); });
      };
      checkNet();
      const interval = setInterval(checkNet, 8000);
      return () => clearInterval(interval);
    }
  }, []);


  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <FestiveBackdrop />

    {/* Offline banner */}
    {isOffline && (
      <Animated.View style={[styles.offlineBanner, { opacity: offlineAnim, transform: [{ translateY: offlineAnim.interpolate({ inputRange: [0, 1], outputRange: [-48, 0] }) }] }]}>
        <WifiOff size={15} color="white" />
        <Text style={styles.offlineText}>No internet connection</Text>
        <TouchableOpacity onPress={() => {
          fetch(`${BACKEND_BASE}/`, { method: 'HEAD', cache: 'no-store' })
            .then(() => { setIsOffline(false); })
            .catch(() => {});
        }}>
          <RefreshCw size={14} color="rgba(255,255,255,0.8)" />
        </TouchableOpacity>
      </Animated.View>
    )}
    <ScrollView ref={scrollRef} style={[styles.container, !!festival?.backdrop && { backgroundColor: 'transparent' }]} contentContainerStyle={{ paddingBottom: 100 }} showsVerticalScrollIndicator={false}>
      {/* Green Header */}
      <LinearGradient colors={festiveHeaderColors(['#052e16', '#166534', '#15803d'])} style={[styles.header, festiveEdge()]}>

        <FestiveHeaderDecor flyby moonRight={112} />
        {/* Top bar */}
        <View style={styles.topBar}>
          <View style={styles.userInfo}>
            <TouchableOpacity style={styles.avatar} onPress={() => navigation.navigate('Profile')}>
              {avatarId ? (
                <Avatar avatarId={avatarId} size={40} ring />
              ) : (
                <UserAvatar gender={userGender} size={40} ring />
              )}
            </TouchableOpacity>
            <View style={styles.greetBlock}>
              <Text style={styles.greetingText}>{getGreeting()},</Text>
              <View style={styles.nameRow}>
                <Text style={[styles.nameText, styles.nameShrink]} numberOfLines={1} ellipsizeMode="tail">{userName.split(' ')[0]}</Text>
                <Text style={styles.nameText}> 👋</Text>
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <TouchableOpacity style={styles.bellButton} onPress={() => setShowNotifications(true)}>
              <Bell size={20} color="white" />
              {unreadCount > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{unreadCount > 9 ? '9+' : String(unreadCount)}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* KarmaCoins XP card */}
        <View ref={balanceRef} collapsable={false} style={styles.creditsCard}>
          <View style={styles.creditsHeader}>
            <Text style={styles.creditsLabel}>KarmaCoins XP balance</Text>
            <TouchableOpacity style={styles.walletLink} onPress={() => navigation.navigate('Wallet')}>
              <Text style={styles.walletLinkText}>Wallet</Text>
              <ChevronRight size={14} color="#86efac" />
            </TouchableOpacity>
          </View>
          <View style={styles.balanceRow}>
            <KarmaCoin size={44} glow animated />
            <Text style={styles.balanceText}>{formatNumber(balance)}</Text>
          </View>

          {redeemNote.show ? (
            <View style={[styles.redeemBanner, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              <FestiveHeaderFigures size={42} mound style={{ position: 'absolute', right: 12, bottom: '100%', marginBottom: -5 }} />
              <KarmaCoin size={18} />
              <Text style={[styles.redeemBannerText, { flex: 1 }]}>{redeemNote.banner}</Text>
            </View>
          ) : (
            <View>
              <FestiveHeaderFigures size={42} mound style={{ position: 'absolute', right: 12, bottom: 0 }} />
            </View>
          )}
        </View>

        {/* Stats grid — mirrors the web dashboard (Total KarmaCoins XP / Pickup streak / Eco Quiz Streak / Eco Actions).
            "Sustainability Actions" didn't fit a phone-width tile and was cut off. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          {[
            { Icon: Coins, color: '#4ade80', val: formatNumber(balance), label: 'Total KarmaCoins XP', onPress: () => navigation.navigate('Wallet') },
            { Icon: Flame, color: '#fb923c', val: `${streak}`, label: 'Pickup streak', onPress: () => setShowStreak(true) },
            { Icon: Trophy, color: '#c084fc', val: `${quizStreak}`, label: 'Eco Quiz Streak', onPress: () => setShowQuizCal(true) },
            { Icon: Package, color: '#22d3ee', val: `${totalPickups}`, label: 'Eco Actions', onPress: () => navigation.navigate('Orders', { tab: 'History', at: Date.now() }) },
          ].map((st, i) => (
            <TouchableOpacity key={i} style={styles.statTile} activeOpacity={0.7} onPress={st.onPress}>
              <View style={styles.statTileTop}>
                <View style={[styles.statTileIcon, { backgroundColor: st.color + '22' }]}>
                  <st.Icon size={14} color={st.color} />
                </View>
                <Text style={styles.statTileLabel} numberOfLines={1}>{st.label}</Text>
                <ChevronRight size={13} color="rgba(255,255,255,0.4)" />
              </View>
              <Text style={[styles.statTileVal, { color: st.color }]}>{st.val}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <FestiveTicker />
      </LinearGradient>

      <QuizCalendarModal visible={showQuizCal} onClose={() => setShowQuizCal(false)} playedDates={quizHistory} unfinishedDates={quizUnfinished} streak={quizStreak} />
      <StreakModal visible={showStreak} onClose={() => setShowStreak(false)} streak={streak} activeToday={pickupToday} />

      {/* Notifications-off nudge — links to OS settings when the user turned push off */}
      <NotificationPermissionBanner />

      {festival?.banner && (
        <View style={[styles.section, { marginTop: 12 }]}>
          <FestiveHomeBanner onNavigate={(target) => navigation.navigate(target)} />
        </View>
      )}

      {/* A missed day can be frozen only today; a quiz, pickup or referral first restarts the streak. */}
      {rewardStreak?.freezeAvailable && (
        <View style={styles.section}>
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate('Wallet')} style={styles.freezeBanner} accessibilityRole="button">
            <Snowflake size={22} color="#0ea5e9" />
            <View style={{ flex: 1 }}>
              <Text style={styles.freezeTitle}>Your {rewardStreak.currentStreak}-day streak is at risk</Text>
              <Text style={styles.freezeText}>
                {rewardStreak.atRiskForDate ? `You missed ${new Date(`${rewardStreak.atRiskForDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. ` : ''}
                Freeze it in your wallet before you play the quiz or book a pickup today, or your tier drops to Bronze.
              </Text>
            </View>
            <View style={styles.freezeCta}><Text style={styles.freezeCtaText}>Freeze</Text></View>
          </TouchableOpacity>
        </View>
      )}

      {/* Welcome bonus banner — shown once, right after claiming on the scratch card */}
      {showWelcomeBonusBanner && (
        <View style={styles.section}>
          <TouchableOpacity activeOpacity={0.9} onPress={() => setShowWelcomeBonusBanner(false)}>
            <LinearGradient colors={['#166534', '#15803d', '#22c55e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.welcomeBonusBanner}>
              <KarmaCoin size={26} />
              <Text style={styles.welcomeBonusText}>🎁 Welcome, Early Bird! Your {formatNumber(EARLY_BIRD_COINS)} KarmaCoins XP have been credited successfully. Schedule your first pickup today and unlock even more rewards, badges, and exclusive partner vouchers.</Text>
              <X size={16} color="rgba(255,255,255,0.7)" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}

      {/* Schedule pickup CTA (Featured-rewards partner cards removed to match web) */}
      <View
        ref={pickupRef}
        collapsable={false}
        style={styles.section}
        onLayout={(e) => { sectionY.current.pickup = e.nativeEvent.layout.y; }}
      >
        <AnimatedPickupCta
          label={recentOrders.length > 0 ? 'Schedule a Pickup' : 'Schedule Your First Pickup'}
          onPress={() => navigation.navigate('SchedulePickup')}
        />
      </View>

      {/* Impact — carbon footprint entry (reuses the Recent orders card styles). Hidden until the carbon API is live. */}
      {CARBON_API_READY && (
        <View style={styles.section} onLayout={(e) => { sectionY.current.impact = e.nativeEvent.layout.y; }}>
          <Text style={styles.sectionTitle}>Your impact</Text>
          <View ref={impactRef} collapsable={false}>
            <CarbonImpactCard onPress={() => navigation.navigate('CarbonFootprint')} />
          </View>
        </View>
      )}

      {/* Impact Cards */}
      {/* Feature Discovery — Swipeable Cards */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text numberOfLines={1} style={[styles.sectionTitle, { marginBottom: 0, flexShrink: 0 }]}>Discover the feature ✨</Text>
          <Text numberOfLines={1} style={styles.discoverSub}>Swipe to explore →</Text>
        </View>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={CARD_WIDTH + 16}
          snapToAlignment="start"
          contentContainerStyle={{ paddingHorizontal: 4, gap: 16, paddingBottom: 8 }}
        >
          {FEATURES.filter((f) => f.id !== 'carbon' || CARBON_API_READY).map((feature) => (
            <FeatureCard key={feature.id} feature={feature} onPress={() => setSelectedFeature(feature)} />
          ))}
        </ScrollView>
      </View>

      {/* Daily Eco-Quiz Banner */}
      <View
        ref={quizRef}
        collapsable={false}
        style={styles.section}
        onLayout={(e) => { sectionY.current.quiz = e.nativeEvent.layout.y; }}
      >
        <TouchableOpacity activeOpacity={0.88} onPress={() => navigation.navigate('Quiz')} style={styles.quizCard}>
          <LinearGradient colors={['#3b0764', '#4c1d95', '#6b21a8']} style={styles.quizGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
            <View pointerEvents="none" style={styles.quizDecor} />
            <FestiveCardCap height={16} />
            <View style={styles.quizTop}>
              <View style={styles.quizIconBg}>
                <Gamepad2 size={28} color="#d8b4fe" />
              </View>
              <View style={styles.quizTopRight}>
                <View style={styles.quizStreakChip}>
                  <Trophy size={14} color="#e9d5ff" />
                  <Text style={styles.quizStreakChipText}>{quizStreak} streak</Text>
                </View>
                <ArrowRight size={22} color="#ffffff" />
              </View>
            </View>
            <Text style={styles.quizTitle}>Daily eco-quiz</Text>
            <Text style={styles.quizSub}>Test your green IQ — earn KarmaCoins XP daily.</Text>
            {quizPlayedToday ? (
              <View style={styles.quizCta}>
                <BadgeCheck size={16} color="#c084fc" />
                <Text style={styles.quizCtaText}>Played today · unlocks 12:00 AM</Text>
              </View>
            ) : (
              <View style={styles.quizCta}>
                <Text style={styles.quizCtaText}>Play now</Text>
                <ArrowRight size={16} color="#c084fc" />
              </View>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* Smart Quick Actions — context-aware based on user state */}
      {(() => {
        const hasActiveOrder = recentOrders.some(o => o.status === 'In progress' || o.status === 'Scheduled');
        type ActionConfig = { id: string; label: string; IconComp: any; color: string; bg: string; iconBg: string; navTarget: string; navParams?: Record<string, string>; badge?: string };
        const picked: ActionConfig[] = [];

        if (!quizPlayedToday) picked.push({ id: 'quiz', label: "Today's\nquiz", IconComp: Gamepad2, color: '#d97706', bg: '#fffbeb', iconBg: 'rgba(217,119,6,0.1)', navTarget: 'Quiz', badge: '🔥 New' });
        if (hasActiveOrder) picked.push({ id: 'track', label: 'Track\npickup', IconComp: Truck, color: '#0891b2', bg: '#f0f9ff', iconBg: 'rgba(8,145,178,0.1)', navTarget: 'Orders', navParams: { tab: 'Active' }, badge: '● Live' });

        // Redeem sits AFTER the pickup actions (never between Track and Schedule).
        const defaults: ActionConfig[] = [
          { id: 'pickup',  label: 'Schedule\npickup', IconComp: Truck,  color: '#16a34a', bg: '#f0fdf4', iconBg: 'rgba(22,163,74,0.1)',    navTarget: 'SchedulePickup' },
          ...(balance >= 1000 ? [{ id: 'redeem', label: 'Redeem\nrewards', IconComp: Gift, color: '#db2777', bg: '#fdf2f8', iconBg: 'rgba(219,39,119,0.1)', navTarget: 'Store' }] : []),
          { id: 'refer',   label: 'Refer\n& earn',    IconComp: Users,  color: '#db2777', bg: '#fdf2f8', iconBg: 'rgba(219,39,119,0.1)',   navTarget: 'Referral' },
          { id: 'orders',  label: 'My\norders',       IconComp: Clock,  color: '#7c3aed', bg: '#faf5ff', iconBg: 'rgba(124,58,237,0.1)',   navTarget: 'Orders' },
          { id: 'wallet',  label: 'My\nwallet',       IconComp: Coins,  color: '#d97706', bg: '#fffbeb', iconBg: 'rgba(217,119,6,0.1)',    navTarget: 'Wallet' },
          { id: 'quiz_d',  label: "Today's\nquiz",    IconComp: Gamepad2, color: '#d97706', bg: '#fffbeb', iconBg: 'rgba(217,119,6,0.1)', navTarget: 'Quiz' },
        ];
        for (const def of defaults) {
          if (picked.length >= 4) break;
          if (!picked.find(a => a.id === def.id && a.id !== 'quiz_d')) picked.push(def);
        }
        const actions = picked.slice(0, 4);

        return (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Quick actions</Text>
            <View style={styles.actionsGrid}>
              {actions.map((action) => (
                <TouchableOpacity key={action.id} style={[styles.actionBtn, { backgroundColor: action.bg }]} onPress={() => navigation.navigate(action.navTarget, action.navParams ? { ...action.navParams, at: Date.now() } : undefined)}>
                  {action.badge && (
                    <View style={styles.actionBadge}>
                      <Text style={styles.actionBadgeText}>{action.badge}</Text>
                    </View>
                  )}
                  <View style={[styles.actionIconBg, { backgroundColor: action.iconBg }]}>
                    <action.IconComp size={20} color={action.color} />
                  </View>
                  <Text style={styles.actionText} numberOfLines={2} adjustsFontSizeToFit allowFontScaling={false}>{action.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        );
      })()}

      {/* Recent Orders */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Recent orders</Text>
          <TouchableOpacity style={styles.seeAllBtn} onPress={() => navigation.navigate('Orders')}>
            <Text style={styles.seeAllText}>See all</Text>
            <ChevronRight size={14} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={styles.ordersList}>
          {recentOrders.length === 0 ? (
            <View style={{ padding: 20, alignItems: 'center' }}>
              <Text style={{ color: colors.textFaint }}>No recent orders.</Text>
            </View>
          ) : recentOrders.map((order) => {
            const sc = STATUS_COLOR[order.status] || STATUS_COLOR['Scheduled'];
            return (
              <TouchableOpacity key={order.raw?._id || order.id} style={styles.orderCard} activeOpacity={0.7}
                onPress={() => {
                  if (order.status === 'Completed' || order.status === 'Cancelled') {
                    navigation.navigate('BookingDetails', { booking: order.raw });
                  } else {
                    navigation.navigate('OrderTracking', { bookingId: rememberBooking(order.raw) });
                  }
                }}>
                <View style={styles.orderIconBg}>
                  <Package size={18} color={colors.primary} />
                </View>
                <View style={styles.orderContent}>
                  <View style={styles.orderRowJustify}>
                    <Text style={styles.orderTitle} numberOfLines={1}>{order.type}</Text>
                    <View style={[styles.orderStatusBadge, { backgroundColor: sc.bg }]}>
                      <View style={[styles.orderStatusDot, { backgroundColor: sc.dot }]} />
                      <Text style={[styles.orderStatusText, { color: sc.text }]}>{order.status}</Text>
                    </View>
                  </View>
                  <View style={styles.orderRowJustify}>
                    <Text style={styles.orderSub} numberOfLines={1}>{order.id} • {order.date}</Text>
                    <View style={styles.orderCreditsBadge}>
                      <KarmaCoin size={14} />
                      <Text style={styles.orderCreditsText}>{formatBookingCoins(order.credits)}</Text>
                      <BoostChip multiplier={order.boosted} style={{ marginLeft: 4 }} />
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Knowledge Hub (LinkedIn Articles) */}
      <View style={[styles.section, { marginBottom: 40 }]}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Knowledge hub</Text>
          <TouchableOpacity style={styles.seeAllBtn} onPress={() => navigation.navigate('KnowledgeHub')}>
            <Text style={styles.seeAllText}>More articles</Text>
            <ChevronRight size={14} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
          {ARTICLES.slice(0, HOME_ARTICLES).map((a) => (
            <TouchableOpacity key={a.id} style={styles.articleCard} activeOpacity={0.8} onPress={() => navigation.navigate('ArticleDetail', { id: a.id })}>
              <Image source={remoteImage(articleThumb(a.image))} style={[styles.articleImgPlaceholder, { backgroundColor: colors.surfaceAlt }]} resizeMode="cover" />
              <Text style={[styles.articleCategory, { color: a.categoryColor }]} numberOfLines={1}>{a.category}</Text>
              <Text style={styles.articleTitle} numberOfLines={2}>{a.title}</Text>
              <Text style={styles.articleSource}>{a.readTime}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Feature Details Modal */}
      <Modal visible={!!selectedFeature} transparent animationType="slide" onRequestClose={() => setSelectedFeature(null)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setSelectedFeature(null)} />
          {selectedFeature && (
            <View style={[styles.modalContent, { paddingBottom: Math.max(40, insets.bottom + 28) }]}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  {selectedFeature.id === 'earn'
                    ? <View style={{ marginBottom: 8 }}><KarmaCoin size={36} /></View>
                    : <Text style={styles.modalEmoji}>{selectedFeature.emoji}</Text>}
                  <Text style={styles.modalTitle}>{selectedFeature.title}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedFeature(null)} style={styles.closeBtn}>
                  <X size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalDesc}>{selectedFeature.desc}</Text>

              <View style={styles.modalStepsContainer}>
                {selectedFeature.steps.map((step, index) => (
                  <View key={index} style={styles.modalStepRow}>
                    <View style={[styles.stepCircle, { backgroundColor: selectedFeature.accent + '20' }]}>
                      <Text style={{ color: selectedFeature.accent, fontWeight: '900' }}>{index + 1}</Text>
                    </View>
                    <Text style={styles.modalStepText}>{step}</Text>
                  </View>
                ))}
              </View>

              <View style={[styles.modalBenefit, { backgroundColor: selectedFeature.accent + '15', borderColor: selectedFeature.accent + '30' }]}>
                {selectedFeature.benefitIcon}
                <Text style={[styles.modalBenefitText, { color: selectedFeature.accent }]}>{selectedFeature.benefit}</Text>
              </View>

              {(selectedFeature as any).navTarget && (
                <TouchableOpacity
                  style={[styles.modalCta, { backgroundColor: selectedFeature.accent }]}
                  activeOpacity={0.85}
                  onPress={() => {
                    setSelectedFeature(null);
                    navigation.navigate((selectedFeature as any).navTarget);
                  }}
                >
                  <Text style={styles.modalCtaText}>{(selectedFeature as any).ctaLabel || 'Open'}</Text>
                  <ArrowRight size={16} color="white" />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </Modal>

      <FestiveWinterScene />
    </ScrollView>

    <NotificationPrimerModal enabled={tourState === 'done' && !spotlight} />
    <CoachMarkTour
      visible={tourState === 'running'}
      steps={tourSteps}
      onBeforeStep={scrollToStep(tourSteps)}
      onFinish={finishTour}
    />
    {spotlight && spotlightSteps[spotlight] && (
      <CoachMarkTour
        visible
        steps={spotlightSteps[spotlight]!}
        onBeforeStep={scrollToStep(spotlightSteps[spotlight]!)}
        onFinish={finishSpotlight}
      />
    )}

    <NotificationPanel
      visible={showNotifications}
      onClose={() => setShowNotifications(false)}
      notifications={notifications}
      unreadCount={unreadCount}
      onMarkRead={markRead}
      onMarkAllRead={markAllRead}
      onClearAll={clearAll}
    />

    {showLaunchPopup && (
      <LaunchDayPopup
        onClose={() => {
          setShowLaunchPopup(false);
          setTourState((s) => (s === 'pending' ? 'running' : s));
        }}
      />
    )}
    <FestiveScreenEffect />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  offlineBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#ef4444', paddingVertical: 10, paddingHorizontal: 16, zIndex: 99 },
  offlineText: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '700', color: 'white' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 24, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  userInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, marginRight: 12 },
  greetBlock: { flex: 1, minWidth: 0 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  greetingText: { color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: '500' },
  nameText: { color: 'white', fontSize: 16, fontWeight: '700' },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  nameShrink: { flexShrink: 1 },
  bellButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  bellBadge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#ef4444', borderWidth: 2, borderColor: '#052e16', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  bellBadgeText: { fontSize: 10, fontWeight: '800', color: 'white' },
  creditsCard: { borderRadius: 24, padding: 20, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  creditsHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  creditsLabel: { fontSize: 12, color: 'rgba(255,255,255,0.6)', fontWeight: '600', letterSpacing: 1 },
  walletLink: { flexDirection: 'row', alignItems: 'center' },
  walletLinkText: { fontSize: 12, color: '#86efac', fontWeight: '600' },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 },
  balanceText: { fontSize: 42, color: 'white', fontWeight: '800' },
  redeemBanner: { marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  redeemBannerText: { color: 'rgba(255,255,255,0.75)', fontSize: 11.5, fontWeight: '600', lineHeight: 16 },
  statTile: { flexGrow: 1, flexBasis: '46%', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  statTileTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  statTileIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  statTileLabel: { flex: 1, fontSize: 10, color: 'rgba(255,255,255,0.75)', fontWeight: '600' },
  statTileVal: { fontSize: 20, fontWeight: '900' },
  section: { paddingHorizontal: 20, marginTop: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: c.text, marginBottom: 12 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center' },
  seeAllText: { fontSize: 12, color: c.primary, fontWeight: '600' },
  actionsGrid: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  actionBtn: { flex: 1, padding: 12, borderRadius: 16, alignItems: 'center', gap: 8, position: 'relative' },
  actionIconBg: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 10, color: '#374151', fontWeight: '600', textAlign: 'center' },
  actionBadge: { position: 'absolute', top: 6, right: 6, backgroundColor: '#16a34a', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2 },
  actionBadgeText: { color: 'white', fontSize: 8, fontWeight: '800' },
  impactGrid: { flexDirection: 'row', gap: 12 },
  impactCard: { flex: 1, padding: 16, borderRadius: 16, elevation: 1 },
  impactCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  impactIconWrapper: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  impactValue: { fontSize: 20, fontWeight: '800', color: '#111827' },
  impactLabel: { fontSize: 12, fontWeight: '600', color: '#374151' },
  impactSub: { fontSize: 10, fontWeight: '500', color: '#9ca3af', marginTop: 2 },
  ordersList: { gap: 12 },
  orderCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: c.surface, borderRadius: 16, elevation: 2, borderWidth: 1, borderColor: c.border },
  orderIconBg: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  orderContent: { flex: 1, minWidth: 0 },
  orderRowJustify: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  orderTitle: { flex: 1, minWidth: 0, marginRight: 8, fontSize: 14, fontWeight: '700', color: c.text },
  orderStatusBadge: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12 },
  orderStatusDot: { width: 6, height: 6, borderRadius: 3 },
  orderStatusText: { fontSize: 11, fontWeight: '600' },
  orderSub: { flex: 1, minWidth: 0, marginRight: 8, fontSize: 12, color: c.textFaint, fontWeight: '500' },
  orderCreditsBadge: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  orderCreditsText: { fontSize: 13, color: '#d97706', fontWeight: '700' },
  quizCard: { borderRadius: 24, overflow: 'hidden', elevation: 6, shadowColor: '#4c1d95', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 16 },
  quizGrad: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 24, minHeight: 186, position: 'relative', overflow: 'hidden' },
  quizDecor: { position: 'absolute', top: -34, right: -34, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(168,85,247,0.22)' },
  quizTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 },
  quizTopRight: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  quizIconBg: { width: 52, height: 52, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  quizStreakChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6 },
  quizStreakChipText: { color: '#e9d5ff', fontSize: 13, fontWeight: '800' },
  quizTitle: { color: 'white', fontSize: 22, fontWeight: '900', letterSpacing: -0.3, marginBottom: 6 },
  quizSub: { color: 'rgba(255,255,255,0.75)', fontSize: 14, fontWeight: '500', lineHeight: 20, marginBottom: 18 },
  quizCta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quizCtaText: { color: '#c4a5ff', fontWeight: '800', fontSize: 16 },
  quizStreakRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
  quizStreakLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quizStreakCount: { fontSize: 18, fontWeight: '900', color: 'white' },
  quizStreakLabel: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.8)' },
  quizStreakTap: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.7)' },
  articleCard: { width: 220, backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden', elevation: 2, borderWidth: 1, borderColor: c.border },
  articleImgPlaceholder: { height: 120, width: '100%', alignItems: 'center', justifyContent: 'center' },
  articleCategory: { paddingHorizontal: 12, paddingTop: 10, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  articleTitle: { paddingHorizontal: 12, paddingTop: 4, fontSize: 14, fontWeight: '700', color: c.text, paddingBottom: 4, minHeight: 44 },
  articleSource: { paddingHorizontal: 12, paddingBottom: 12, fontSize: 11, color: c.textMuted, fontWeight: '500' },
  discoverSub: { fontSize: 12, color: c.textFaint, fontWeight: '600', flexShrink: 1, marginLeft: 8, textAlign: 'right' },

  // Feature Discovery Card Styles
  featureCard: { borderRadius: 24, padding: 20, height: 198, justifyContent: 'space-between', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.2, shadowRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  featureTagRow: { marginBottom: 14 },
  featureTag: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  featureTagText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  // Fixed-height media slot keeps the title/action aligned across cards regardless of
  // whether the media is an emoji or the coin (emoji metrics differ between Expo Go and a release build).
  featureMedia: { height: 44, justifyContent: 'center', marginBottom: 10 },
  featureEmoji: { fontSize: 40, lineHeight: 44 },
  featureTitle: { fontSize: 18, fontWeight: '900', color: 'white', marginBottom: 10, letterSpacing: -0.3, lineHeight: 23 },
  featureDesc: { fontSize: 13, color: 'rgba(255,255,255,0.75)', lineHeight: 20, fontWeight: '500', marginBottom: 18 },
  featureActionRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto' },
  featureActionText: { fontSize: 11, fontWeight: '800' },
  
  // Modal Styles
  modalOverlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: c.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 24, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  modalEmoji: { fontSize: 40, marginBottom: 8 },
  modalTitle: { fontSize: 24, fontWeight: '900', color: c.text, letterSpacing: -0.5 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  modalDesc: { fontSize: 15, color: c.textMuted, lineHeight: 24, marginBottom: 24 },
  modalStepsContainer: { gap: 16, marginBottom: 32 },
  modalStepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepCircle: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalStepText: { fontSize: 15, fontWeight: '600', color: c.text, flex: 1 },
  modalBenefit: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderRadius: 16, borderWidth: 1 },
  modalBenefitText: { fontSize: 15, fontWeight: '800' },
  modalCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, paddingVertical: 14, borderRadius: 100 },
  modalCtaText: { color: 'white', fontWeight: '900', fontSize: 15 },

  // Welcome bonus banner
  welcomeBonusBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 14 },
  freezeBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#f0f9ff', borderWidth: 1, borderColor: '#bae6fd' },
  freezeTitle: { color: '#0369a1', fontSize: 14, fontWeight: '900', marginBottom: 2 },
  freezeText: { color: '#0c4a6e', fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  freezeCta: { backgroundColor: '#0ea5e9', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 100 },
  freezeCtaText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },
  welcomeBonusText: { flex: 1, color: 'white', fontSize: 12, fontWeight: '700', lineHeight: 17 },

  // Featured rewards
  rewardCard: { width: 130, borderRadius: 16, overflow: 'hidden', elevation: 2 },
  rewardCardInner: { padding: 14, minHeight: 110, justifyContent: 'center' },
  rewardCardEmoji: { fontSize: 26, marginBottom: 8 },
  rewardCardBrand: { color: 'white', fontSize: 12, fontWeight: '900', marginBottom: 2 },
  rewardCardLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: '600', lineHeight: 13 },
}));
