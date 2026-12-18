import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StatusBar, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { WebFooter } from '../components/shared/WebFooter';
import { showAlert } from '../utils/alert';
import { LinearGradient } from 'expo-linear-gradient';
import { Package, Truck, CheckCircle2, ChevronRight, Clock, Star } from 'lucide-react-native';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { RatingModal } from '../components/shared/RatingModal';
import { isDiwaliSeason } from '../utils/festive';
import { DiwaliHeaderDecor, DiwaliStrip, DiwaliBackdrop } from '../components/festive/Diwali';
import { bookingService } from '../services/booking';
import { useTheme, makeStyles } from '../theme';
import { bookingCoins, formatBookingCoins, bookingBoost } from '../utils/bookingCoins';
import { rememberBooking } from '../utils/bookingCache';
import { bookingStatusLabel, systemCancelNote } from '../utils/bookingStatus';
import { useUserSocket } from '../context/UserSocketContext';
import { festiveHeaderColors, festiveEdge } from '../theme/festival';
import { FestiveHeaderDecor, FestiveTicker, BoostChip } from '../components/festive/Festival';
import { CompanyPickupTag } from '../components/shared/CompanyPickupTag';
import { isOfficeBooking } from '../services/b2b';

export function OrdersScreen({ navigation, route }: any) {
  const { latestUpdate } = useUserSocket();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const diwali = isDiwaliSeason();
  const { colors, isDark } = useTheme();
  const [activeTab, setActiveTab] = useState<'Active' | 'History'>(route?.params?.tab === 'History' ? 'History' : 'Active');
  // Opened again with a tab while Orders was already open. `at` changes on every
  // open, so asking for the same tab twice still switches back to it.
  useEffect(() => {
    if (route?.params?.tab === 'History' || route?.params?.tab === 'Active') setActiveTab(route.params.tab);
  }, [route?.params?.tab, route?.params?.at]);
  const [orders, setOrders] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Bookings rated this session — gives instant UI feedback before the next refetch
  const [ratedOrders, setRatedOrders] = useState<Set<string>>(new Set());
  const [ratingTarget, setRatingTarget] = useState<{ orderId: string; agentName: string; agentInitials: string } | null>(null);

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        setIsLoading(true);
        const data = await bookingService.getMyBookings();
        setOrders(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Failed to fetch orders', error);
      } finally {
        setIsLoading(false);
      }
    };

    const unsubscribe = navigation.addListener('focus', () => {
      fetchOrders();
    });
    fetchOrders();
    return unsubscribe;
    // latestUpdate: a socket event (agent assigned, picked up…) refetches, so the
    // status changes without a refresh.
  }, [navigation, latestUpdate]);

  const handleRatingSubmit = async (rating: number, comment: string) => {
    if (!ratingTarget) return;
    const orderId = ratingTarget.orderId;
    try {
      await bookingService.submitRating(orderId, rating, comment);
      setRatedOrders(prev => new Set(prev).add(orderId));
      setRatingTarget(null);
    } catch (error: any) {
      const msg = error?.response?.data?.message;
      if (msg === 'You have already rated this booking') {
        setRatedOrders(prev => new Set(prev).add(orderId));
        setRatingTarget(null);
      } else {
        showAlert('Could not submit rating', msg || 'Please try again.');
      }
    }
  };

  const formatOrder = (order: any) => {
    const uiStatus = bookingStatusLabel(order.status, order);

    const dateObj = new Date(order.pickupDate);
    const dateStr = dateObj.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

    const mainCategory = order.categories?.[0]?.subCategory || order.categories?.[0]?.category || 'Mixed items';
    const typeLabel = order.categories?.length > 1 ? `${mainCategory} +${order.categories.length - 1}` : mainCategory;

    const rawId = order._id || order.id || '00000000';
    const shortId = `#${rawId.substring(0, 8).toUpperCase()}`;

    return {
      id: shortId,
      originalId: rawId,
      rawOrder: order,
      type: typeLabel,
      date: `${dateStr}, ${order.timeSlot}`,
      status: uiStatus,
      credits: bookingCoins(order),
      boosted: bookingBoost(order),
      weight: 'Est. calculation',
      rawStatus: order.status,
      cancelNote: systemCancelNote(order),
      isRated: !!order.isRated
    };
  };

  const formattedOrders = (Array.isArray(orders) ? orders : []).map(formatOrder);

  const filteredOrders = formattedOrders.filter(order => {
    if (activeTab === 'Active') return order.status === 'Scheduled' || order.status === 'In progress';
    return order.status === 'Completed' || order.status === 'Cancelled';
  });


  const getStatusColor = (status: string) => {
    switch(status) {
      case 'Completed': return { bg: '#dcfce7', text: '#16a34a', icon: <CheckCircle2 size={14} color="#16a34a" /> };
      case 'In progress': return { bg: '#fef08a', text: '#ca8a04', icon: <Truck size={14} color="#ca8a04" /> };
      case 'Cancelled': return { bg: '#fee2e2', text: '#dc2626', icon: <Package size={14} color="#dc2626" /> };
      case 'Scheduled': default: return { bg: '#e0f2fe', text: '#0284c7', icon: <Clock size={14} color="#0284c7" /> };
    }
  };

  return (
    <View style={styles.rootContainer}>
      {diwali && <DiwaliBackdrop dark={isDark} />}
      <StatusBar barStyle="light-content" />
      <ScrollView style={[styles.container, diwali && { backgroundColor: 'transparent' }]} contentContainerStyle={{ paddingBottom: Platform.OS === 'web' ? 0 : 100 }} showsVerticalScrollIndicator={false}>

        <LinearGradient colors={festiveHeaderColors(['#052e16', '#166534', '#15803d'])} style={[styles.header, diwali && { overflow: 'hidden' }, festiveEdge()]}>

          <FestiveHeaderDecor />
          {diwali && <DiwaliHeaderDecor wide={width >= 768} />}
          <View style={styles.headerTop}>
            <Text style={styles.headerSubtitle}>Track your impact</Text>
            <Text style={styles.headerTitle}>My sustainable pickups</Text>
          </View>

          {/* Custom Tab Switcher (Integrated into Header bottom) */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'Active' && styles.tabBtnActive]}
              onPress={() => setActiveTab('Active')}
            >
              <Text style={[styles.tabText, activeTab === 'Active' && styles.tabTextActive]}>Active</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'History' && styles.tabBtnActive]}
              onPress={() => setActiveTab('History')}
            >
              <Text style={[styles.tabText, activeTab === 'History' && styles.tabTextActive]}>Past history</Text>
            </TouchableOpacity>
          </View>
          <FestiveTicker />
        </LinearGradient>

        <View style={styles.scrollContent}>
          {diwali && <DiwaliStrip onPress={() => navigation.navigate('SchedulePickup')} />}

          {isLoading ? (
             <View style={{ marginTop: 40, alignItems: 'center' }}>
               <ActivityIndicator size="large" color={colors.primary} />
               <Text style={{ marginTop: 12, color: colors.textMuted }}>Loading your pickups...</Text>
             </View>
          ) : filteredOrders.length === 0 ? (
            <View style={styles.emptyState}>
              <Package size={56} color={colors.textFaint} />
              <Text style={styles.emptyText}>No {activeTab.toLowerCase()} pickups found.</Text>
              {activeTab === 'Active' && (
                <TouchableOpacity style={styles.scheduleBtn} onPress={() => navigation.navigate('SchedulePickup')}>
                  <Text style={styles.scheduleBtnText}>Schedule a pickup</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            filteredOrders.map(order => {
              const sc = getStatusColor(order.status);
              const isOrderRated = order.isRated || ratedOrders.has(order.originalId);
              return (
                <TouchableOpacity 
                  key={order.originalId || order.id} 
                  style={styles.orderCard} 
                  activeOpacity={0.7}
                  onPress={() => {
                    if (order.status === 'Completed' || order.status === 'Cancelled') {
                      navigation.navigate('BookingDetails', { booking: order.rawOrder });
                    } else {
                      navigation.navigate('OrderTracking', { bookingId: rememberBooking(order.rawOrder) });
                    }
                  }}
                >
                  <View style={styles.cardHeader}>
                    <View style={{ flexShrink: 1, gap: 4 }}>
                      <Text style={styles.orderId}>{order.id}</Text>
                      {isOfficeBooking(order.rawOrder) && <CompanyPickupTag />}
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
                      {sc.icon}
                      <Text style={[styles.statusText, { color: sc.text }]}>{order.status}</Text>
                    </View>
                  </View>

                  <View style={styles.cardBody}>
                    <View style={styles.iconBox}>
                      <Package size={24} color={colors.primary} />
                    </View>
                    <View style={styles.infoBox}>
                      <Text style={styles.orderType}>{order.type}</Text>
                      <Text style={styles.orderDate}>{order.date} • {order.weight}</Text>
                      {!!order.cancelNote && <Text style={styles.cancelNote}>{order.cancelNote}</Text>}
                    </View>
                  </View>

                  <View style={styles.cardFooter}>
                    <View style={styles.creditsBox}>
                      <Text style={styles.creditsLabel}>Est. reward</Text>
                      <View style={styles.creditsRow}>
                        <KarmaCoin size={16} />
                        <Text style={styles.creditsValue}>{formatBookingCoins(order.credits)}</Text>
                        <BoostChip multiplier={order.boosted} style={{ marginLeft: 6, alignSelf: 'center' }} />
                      </View>
                    </View>
                    <ChevronRight size={20} color={colors.textFaint} />
                  </View>

                  {/* Rate agent button — only on completed unrated orders in History tab */}
                  {activeTab === 'History' && order.status === 'Completed' && !isOrderRated && (
                    <TouchableOpacity
                      style={styles.rateBtn}
                      activeOpacity={0.8}
                      onPress={(e) => {
                        e.stopPropagation();
                        const agent = order.rawOrder?.agent;
                        const agentName = agent?.name || 'Your Agent';
                        const agentInitials = agentName
                          .split(' ')
                          .map((n: string) => n[0])
                          .join('')
                          .toUpperCase();
                        setRatingTarget({ orderId: order.originalId, agentName, agentInitials });
                      }}
                    >
                      <Star size={14} color="#f59e0b" fill="#f59e0b" />
                      <Text style={styles.rateBtnText}>Rate agent</Text>
                    </TouchableOpacity>
                  )}

                  {/* Already rated badge */}
                  {activeTab === 'History' && order.status === 'Completed' && isOrderRated && (
                    <View style={styles.ratedBadge}>
                      <Star size={12} color="#16a34a" fill="#16a34a" />
                      <Text style={styles.ratedBadgeText}>Rated</Text>
                    </View>
                  )}
                </TouchableOpacity>
              )
            })
          )}
        </View>
        {Platform.OS === 'web' && <WebFooter />}
      </ScrollView>

      {/* Rating Modal — triggered from History tab "Rate agent" button */}
      {ratingTarget && (
        <RatingModal
          visible={!!ratingTarget}
          agentName={ratingTarget.agentName}
          agentInitials={ratingTarget.agentInitials}
          bookingId={ratingTarget.orderId}
          onSkip={() => setRatingTarget(null)}
          onSubmit={handleRatingSubmit}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  rootContainer: { flex: 1, backgroundColor: c.bg },
  container: { flex: 1, backgroundColor: c.bg },
  header: {
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTop: { marginBottom: 20 },
  headerSubtitle: { color: '#86efac', fontSize: 12, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  headerTitle: { fontSize: 28, fontWeight: '900', color: 'white', letterSpacing: 0.5 },

  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.15)',
    borderRadius: 100,
    padding: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    maxWidth: 500,
    alignSelf: 'center',
    width: '100%',
  },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 100 },
  tabBtnActive: { backgroundColor: 'white', elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
  tabText: { color: 'rgba(255,255,255,0.6)', fontWeight: '700', fontSize: 13, letterSpacing: 0.5 },
  tabTextActive: { color: '#064e3b', fontWeight: '900' },

  scrollContent: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 100, gap: 16, maxWidth: 800, width: '100%', alignSelf: 'center' },

  emptyState: { alignItems: 'center', justifyContent: 'center', marginTop: 80 },
  emptyText: { color: c.textFaint, marginTop: 16, fontSize: 16, fontWeight: '600' },
  scheduleBtn: { marginTop: 24, backgroundColor: c.primary, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 100, shadowColor: c.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  scheduleBtnText: { color: c.onPrimary, fontWeight: '800', fontSize: 15 },

  orderCard: { backgroundColor: c.surface, borderRadius: 24, padding: 18, elevation: 6, shadowColor: c.shadow, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 20, borderWidth: 1, borderColor: c.border },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 14 },
  orderId: { fontSize: 14, color: c.textMuted, fontWeight: '800', letterSpacing: 0.5 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 100, gap: 6 },
  statusText: { fontSize: 12, fontWeight: '800' },

  cardBody: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 16 },
  iconBox: { width: 52, height: 52, backgroundColor: c.primarySoft, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  infoBox: { flex: 1 },
  orderType: { fontSize: 16, fontWeight: '800', color: c.text, marginBottom: 6 },
  orderDate: { fontSize: 13, color: c.textMuted, fontWeight: '600' },
  cancelNote: { fontSize: 12.5, color: '#dc2626', fontWeight: '600', marginTop: 4 },

  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.surfaceAlt, padding: 14, borderRadius: 16 },
  creditsBox: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  creditsLabel: { fontSize: 13, color: c.textMuted, fontWeight: '700' },
  creditsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  creditsValue: { fontSize: 16, fontWeight: '900', color: c.primary },
  rateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, backgroundColor: '#fffbeb', borderWidth: 1.5, borderColor: '#fcd34d', borderRadius: 12, paddingVertical: 10 },
  rateBtnText: { fontSize: 13, fontWeight: '800', color: '#d97706' },
  ratedBadge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 12, backgroundColor: c.primarySoft, borderRadius: 12, paddingVertical: 8 },
  ratedBadgeText: { fontSize: 12, fontWeight: '700', color: c.primary },
}));
