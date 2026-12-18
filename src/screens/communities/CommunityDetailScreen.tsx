import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Trophy, Users, MapPin, Home } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { setPageMeta } from '../../utils/pageMeta';
import { WebFooter } from '../../components/shared/WebFooter';
import { communityApi, ehCacheReady, fmtRange, CommunityPage, CommunityEvent } from '../../services/eventhub';
import { EventHubHeader, StateView, PrimaryButton, SectionTitle, StatusPill, MAX_WIDTH, pts } from '../../components/events/EventUI';
import { SocietyAvatar, StatusBadge, placeOf } from '../../components/communities/SocietyUI';

// karmaverse.earth/communities/<slug>: a verified society's public page.
export function CommunityDetailScreen({ navigation, route }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const slug = String(route?.params?.slug || '');
  const [c, setC] = useState<CommunityPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    await ehCacheReady();
    const cached = communityApi.cachedGet(slug);
    setC(cached);
    try { setC(await communityApi.get(slug)); } catch (e: any) { if (!cached) setError(e?.message || "Couldn't load this society."); }
  }, [slug]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!c) return;
    return setPageMeta({
      title: `${c.name}, ${c.city} | KarmaVerse societies`,
      description: `${c.name} (${placeOf(c)}) takes part in KarmaVerse green challenges as a society. ${c.members} members.`,
    });
  }, [c]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <EventHubHeader navigation={navigation} title="Society" active="societies" />
        <View style={styles.page}>
          <StateView loading={!c && !error} error={error} onRetry={load}>
            {c && (
              <View style={{ gap: 18 }}>
                <View style={styles.head}>
                  <SocietyAvatar name={c.name} size={76} />
                  <View style={{ flex: 1, minWidth: 220, gap: 6 }}>
                    <Text style={styles.name} accessibilityRole="header">{c.name}</Text>
                    <StatusBadge status={c.verified ? 'verified' : 'pending'} />
                    <View style={styles.facts}>
                      <Fact icon={<MapPin size={14} color={colors.textMuted} />} text={placeOf(c)} />
                      <Fact icon={<Users size={14} color={colors.textMuted} />} text={`${c.members} ${c.members === 1 ? 'member' : 'members'} on KarmaVerse`} />
                      {!!c.households && <Fact icon={<Home size={14} color={colors.textMuted} />} text={c.households} />}
                    </View>
                  </View>
                </View>
                <View style={styles.cta}>
                  <Text style={styles.ctaText}>Live here? Ask your captain for the invite code and join the team.</Text>
                  <PrimaryButton label="Join with a code" onPress={() => navigation.navigate('JoinCommunity')} />
                </View>

                <SectionTitle eyebrow="Challenges">Events</SectionTitle>
                {c.events.length === 0
                  ? <Text style={styles.muted}>{c.name} hasn't entered an event yet.</Text>
                  : c.events.map((e) => <SocietyEventRow key={e.event.id} item={e} navigation={navigation} />)}
              </View>
            )}
          </StateView>
        </View>
        {Platform.OS === 'web' && <WebFooter />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Fact({ icon, text }: { icon: React.ReactNode; text: string }) {
  const styles = useStyles();
  return <View style={styles.fact}>{icon}<Text style={styles.factText}>{text}</Text></View>;
}

/** One event the society entered, with its rank or how many more active members it needs. */
export function SocietyEventRow({ item, navigation, action }: { item: CommunityEvent; navigation: any; action?: React.ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const e = item.event;
  const needed = Math.max(0, item.minMembersToRank - item.activeMembers);
  return (
    <View style={styles.eventRow}>
      <View style={{ flex: 1, minWidth: 220, gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><StatusPill status={e.status} /></View>
        <Text style={styles.eventTitle}>{e.title}</Text>
        <Text style={styles.muted}>{fmtRange(e.startAt, e.endAt)}</Text>
        {item.rank ? (
          <View style={styles.rankRow}>
            <Trophy size={14} color={colors.coin} />
            <Text style={styles.rankText}>#{item.rank} in Top societies · {pts(item.points)}{item.rankAverage ? ` · #${item.rankAverage} Most engaged` : ''}</Text>
          </View>
        ) : (
          <Text style={styles.muted}>
            {item.activeMembers} active {item.activeMembers === 1 ? 'member' : 'members'}
            {needed > 0 ? ` · ${needed} more to appear on the society leaderboard` : ''}
          </Text>
        )}
      </View>
      <View style={{ gap: 8 }}>
        {action}
        <PrimaryButton quiet label="Leaderboard" onPress={() => navigation.navigate('EventLeaderboard', { slug: e.slug, scope: 'community' })} />
        <PrimaryButton quiet label="Event" onPress={() => navigation.navigate('EventDetail', { slug: e.slug })} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 56, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center', flexGrow: 1 },
  head: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, alignItems: 'center' },
  name: { fontSize: 28, fontWeight: '900', color: c.text, letterSpacing: -0.5 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  factText: { fontSize: 14, color: c.textMuted },
  cta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18, backgroundColor: c.primarySoft },
  ctaText: { flex: 1, minWidth: 220, fontSize: 14, fontWeight: '600', color: c.primaryDeep },
  muted: { fontSize: 13, color: c.textMuted },
  eventRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, padding: 16, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.border },
  eventTitle: { fontSize: 17, fontWeight: '800', color: c.text },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rankText: { fontSize: 13, fontWeight: '700', color: c.text },
}));
