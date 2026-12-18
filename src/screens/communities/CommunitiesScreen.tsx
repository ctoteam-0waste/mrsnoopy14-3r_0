import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Search, Plus, KeyRound, ChevronRight } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { setPageMeta } from '../../utils/pageMeta';
import { WebFooter } from '../../components/shared/WebFooter';
import { communityApi, ehCacheReady, hasLogin, isLeader, Community, MyCommunity } from '../../services/eventhub';
import { EventHubHeader, StateView, PrimaryButton, SectionTitle, Grid, useColumns, MAX_WIDTH, Contours, goLogin } from '../../components/events/EventUI';
import { SocietyCard, StatusBadge } from '../../components/communities/SocietyUI';

// karmaverse.earth/communities: housing societies that take part in events as a team.
export function CommunitiesScreen({ navigation }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { cols } = useColumns(340);
  const [list, setList] = useState<Community[] | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [mine, setMine] = useState<MyCommunity[] | null>(null);
  const [loggedIn, setLoggedIn] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    await ehCacheReady();
    const cached = communityApi.cachedList();
    if (cached) { setList(cached.communities); setCities(cached.cities); }
    try {
      const d = await communityApi.list();
      setList(d.communities);
      setCities(d.cities);
    } catch (e: any) {
      if (!cached) setError(e?.message || "Couldn't load societies.");
    }
  }, []);

  const loadMine = useCallback(async () => {
    const ok = await hasLogin();
    setLoggedIn(ok);
    if (!ok) return;
    try { setMine((await communityApi.mine()).communities); } catch { setMine([]); }
  }, []);

  useEffect(() => {
    load();
    loadMine();
    const unsub = navigation.addListener?.('focus', loadMine);
    const off = setPageMeta({
      title: 'Housing societies | KarmaVerse EventHub',
      description: 'Housing societies and RWAs taking part in KarmaVerse green challenges as a team. Create your society or join yours with an invite code.',
    });
    return () => { off?.(); unsub?.(); };
  }, [load, loadMine, navigation]);

  const needle = q.trim().toLowerCase();
  const shown = (list || []).filter((c) =>
    (!city || c.city === city) && (!needle || `${c.name} ${c.locality} ${c.city}`.toLowerCase().includes(needle)));

  const start = (route: string) => (loggedIn ? navigation.navigate(route) : goLogin(navigation, route));

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <EventHubHeader navigation={navigation} title="Societies" subtitle="Take on green challenges with your neighbours" active="societies" />
        <View style={styles.page}>
          <LinearGradient colors={['#052e16', '#14532d', '#166534']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={{ position: 'absolute', right: 0, top: 0 }} pointerEvents="none"><Contours opacity={0.18} /></View>
            <Text style={styles.heroTitle}>Your society, one team</Text>
            <Text style={styles.heroText}>
              Bring your housing society or RWA onto KarmaVerse. Every neighbour's verified points add up on the society leaderboards:
              Top societies for total impact and Most engaged for the best participation.
            </Text>
            <View style={styles.row}>
              <PrimaryButton light label="Join with a code" icon={<KeyRound size={16} color={colors.primaryDeep} />} onPress={() => start('JoinCommunity')} />
              <PrimaryButton label="Add your society" icon={<Plus size={16} color={colors.onPrimary} />} onPress={() => start('CommunityCreate')}
                style={styles.ghost} />
            </View>
          </LinearGradient>

          {!!mine?.length && (
            <>
              <SectionTitle eyebrow="Yours">My societies</SectionTitle>
              <View style={{ gap: 10 }}>
                {mine.map((m) => (
                  <SocietyCard
                    key={m.community.id}
                    community={m.community}
                    onPress={() => isLeader(m)
                      ? navigation.navigate('CommunityManage', { id: m.community.id })
                      : m.community.verified ? navigation.navigate('CommunityDetail', { slug: m.community.slug }) : undefined}
                    right={
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        {m.status === 'pending'
                          ? <Text style={styles.waiting}>Waiting for the captain</Text>
                          : <Text style={styles.role}>{m.role === 'captain' ? 'Captain' : m.role === 'co_captain' ? 'Co-captain' : 'Member'}</Text>}
                        <StatusBadge status={m.community.status} />
                        {!!m.pendingRequests && <Text style={styles.requests}>{m.pendingRequests} to approve</Text>}
                        {isLeader(m) && <ChevronRight size={18} color={colors.textFaint} />}
                      </View>
                    }
                  />
                ))}
              </View>
            </>
          )}

          <SectionTitle eyebrow="On KarmaVerse">Verified societies</SectionTitle>
          <View style={styles.filters}>
            <View style={styles.search}>
              <Search size={16} color={colors.textMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search by name or sector" placeholderTextColor={colors.textFaint}
                style={styles.searchInput} accessibilityLabel="Search societies" />
            </View>
            {cities.length > 1 && (
              <View style={styles.row}>
                {['', ...cities].map((c) => (
                  <TouchableOpacity key={c || 'all'} onPress={() => setCity(c)} style={[styles.chip, city === c && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: city === c }}>
                    <Text style={[styles.chipText, city === c && styles.chipTextOn]}>{c || 'All cities'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
          <StateView loading={!list && !error} error={error} onRetry={load} empty={!!list && !shown.length}
            emptyText={list?.length ? 'No society matches that search.' : 'No verified societies yet. Add yours and be the first.'}>
            <Grid cols={cols}>
              {shown.map((c) => <SocietyCard key={c.id} community={c} onPress={() => navigation.navigate('CommunityDetail', { slug: c.slug })} />)}
            </Grid>
          </StateView>
        </View>
        {Platform.OS === 'web' && <WebFooter />}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 20, paddingBottom: 56, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center', flexGrow: 1, gap: 6 },
  hero: { borderRadius: 24, padding: 22, gap: 12, overflow: 'hidden', marginTop: 12 },
  heroTitle: { fontSize: 26, fontWeight: '900', color: '#ffffff', letterSpacing: -0.5 },
  heroText: { fontSize: 15, lineHeight: 22, color: '#dcfce7', maxWidth: 640 },
  ghost: { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  role: { fontSize: 12, fontWeight: '800', color: c.primaryDeep },
  waiting: { fontSize: 12, fontWeight: '700', color: c.textMuted },
  requests: { fontSize: 12, fontWeight: '800', color: c.warning },
  filters: { gap: 10, marginBottom: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingHorizontal: 12 },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: c.text },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 100, backgroundColor: c.surfaceAlt },
  chipOn: { backgroundColor: c.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: c.textMuted },
  chipTextOn: { color: c.onPrimary },
}));
