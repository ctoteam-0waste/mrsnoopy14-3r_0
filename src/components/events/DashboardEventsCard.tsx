import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, Users } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { eventHub, ehCacheReady, eventHubConfigured, EventCard } from '../../services/eventhub';
import { categoryTheme, timeLeftLabel, ctaLabel } from './EventUI';

const SHOW = 2;

// Live events first (featured ahead of the rest), then upcoming ones by start date.
function pick(events: EventCard[]): EventCard[] {
  return events
    .filter((e) => e.status !== 'completed' && e.published !== false)
    .sort((a, b) =>
      (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1) ||
      (a.featured ? 0 : 1) - (b.featured ? 0 : 1) ||
      new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, SHOW);
}

/**
 * "Events & challenges" on the app's Dashboard: up to two live or upcoming EventHub
 * events, with a link to the Events tab. Shows nothing when there are none, when
 * EventHub isn't configured for this build, or when it can't be reached.
 */
export function DashboardEventsCard({ navigation, style }: { navigation: any; style?: any }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [events, setEvents] = useState<EventCard[]>([]);

  useEffect(() => {
    if (!eventHubConfigured()) return;
    let alive = true;
    (async () => {
      await ehCacheReady();
      const cached = eventHub.cachedList();
      if (cached && alive) setEvents(pick(cached.events));
      try {
        const fresh = await eventHub.list();
        if (alive) setEvents(pick(fresh.events));
      } catch { /* keep the saved list, or stay hidden */ }
    })();
    return () => { alive = false; };
  }, []);

  if (!events.length) return null;

  return (
    <View style={style}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Events & challenges</Text>
        <TouchableOpacity style={styles.seeAll} onPress={() => navigation.navigate('EventsTab')} accessibilityRole="link">
          <Text style={styles.seeAllText}>See all</Text>
          <ChevronRight size={14} color={colors.primary} />
        </TouchableOpacity>
      </View>
      <View style={{ gap: 10 }}>
        {events.map((e) => {
          const t = categoryTheme(e.category);
          const left = timeLeftLabel(e);
          return (
            <TouchableOpacity
              key={e.id}
              style={styles.row}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('EventDetail', { slug: e.slug })}
              accessibilityRole="link"
              accessibilityLabel={`${e.title}. ${left || ''}`}
            >
              <LinearGradient colors={[t.from, t.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
                <t.Icon size={22} color={t.ink} />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <View style={styles.badgeRow}>
                  {e.status === 'live' ? (
                    <View style={[styles.badge, styles.badgeLive]}><View style={styles.liveDot} /><Text style={[styles.badgeText, styles.badgeLiveText]}>LIVE</Text></View>
                  ) : (
                    <View style={styles.badge}><Text style={styles.badgeText}>UPCOMING</Text></View>
                  )}
                  {!!left && <Text style={styles.left} numberOfLines={1}>{left}</Text>}
                </View>
                <Text style={styles.eventTitle} numberOfLines={2}>{e.title}</Text>
                <View style={styles.metaRow}>
                  <Users size={12} color={colors.textMuted} />
                  <Text style={styles.meta} numberOfLines={1}>{e.participants.toLocaleString('en-IN')} joined</Text>
                  <Text style={styles.cta}>{ctaLabel(e)}</Text>
                </View>
              </View>
              <ChevronRight size={18} color={colors.textFaint} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 16, fontWeight: '700', color: c.text },
  seeAll: { flexDirection: 'row', alignItems: 'center' },
  seeAllText: { fontSize: 12, color: c.primary, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, elevation: 2 },
  icon: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: c.surfaceAlt },
  badgeLive: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(22,163,74,0.12)' },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, color: c.textMuted },
  badgeLiveText: { color: '#16a34a' },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16a34a' },
  left: { flexShrink: 1, fontSize: 11, color: c.textMuted, fontWeight: '600' },
  eventTitle: { fontSize: 14, fontWeight: '700', color: c.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  meta: { flex: 1, fontSize: 11, color: c.textMuted },
  cta: { fontSize: 11, fontWeight: '700', color: c.primary },
}));
