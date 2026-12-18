import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Platform, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, makeStyles } from '../../theme';
import { setPageMeta } from '../../utils/pageMeta';
import { WebFooter } from '../../components/shared/WebFooter';
import {
  communityApi, eventHub, isLoginError, takesSocieties, fmtRange,
  CaptainCommunity, CommunityMember, MyCommunity, EventCard,
} from '../../services/eventhub';
import { EventHubHeader, StateView, PrimaryButton, SectionTitle, Notice, Field, MAX_WIDTH, goLogin } from '../../components/events/EventUI';
import { InviteCard, StatusBadge, placeOf } from '../../components/communities/SocietyUI';
import { SocietyEventRow } from './CommunityDetailScreen';

type Op = 'approve' | 'remove' | 'promote' | 'demote' | 'make_captain';
const ROLE_LABEL = { captain: 'Captain', co_captain: 'Co-captain', member: 'Member' } as const;

// karmaverse.earth/my-society/<id>: the captain's and co-captains' home for one society.
export function ManageCommunityScreen({ navigation, route }: any) {
  const styles = useStyles();
  const id = String(route?.params?.id || '');
  const [community, setCommunity] = useState<CaptainCommunity | null>(null);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [mine, setMine] = useState<MyCommunity | null>(null);
  const [events, setEvents] = useState<EventCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState('');

  const load = useCallback(async () => {
    setError(null);
    setNeedsLogin(false);
    try {
      const [m, my, list] = await Promise.all([
        communityApi.members(id),
        communityApi.mine(),
        eventHub.list().catch(() => ({ events: [] as EventCard[], categories: [] })),
      ]);
      setCommunity(m.community);
      setMembers(m.members);
      setMine(my.communities.find((x) => x.community.id === id) || null);
      setEvents(list.events);
    } catch (e: any) {
      if (isLoginError(e)) setNeedsLogin(true);
      setError(e?.message || "Couldn't load your society.");
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => setPageMeta({ title: `${community?.name || 'My society'} | KarmaVerse EventHub` }), [community?.name]);

  const isCaptain = mine?.role === 'captain';
  const run = async (key: string, fn: () => Promise<any>, ok: string): Promise<boolean> => {
    setMsg(null);
    setBusy(key);
    try {
      await fn();
      setMsg({ tone: 'good', text: ok });
      await load();
      return true;
    } catch (e: any) {
      setMsg({ tone: 'bad', text: e?.message || 'That did not work. Please try again.' });
      return false;
    } finally {
      setBusy('');
      setConfirm('');
    }
  };
  // Removing someone or handing over the captaincy asks for a second tap.
  const member = (m: CommunityMember, op: Op, ok: string) => {
    const key = `${op}:${m.userId}`;
    if ((op === 'remove' || op === 'make_captain') && confirm !== key) { setConfirm(key); return; }
    run(key, () => communityApi.updateMember(id, m.userId, op), ok);
  };

  const requests = members.filter((m) => m.status === 'pending');
  const active = members.filter((m) => m.status === 'active');
  const entered = new Set((mine?.events || []).map((e) => e.event.id));
  const canEnter = events.filter((e) => takesSocieties(e) && e.status !== 'completed' && e.registration !== 'closed' && !entered.has(e.id));
  const usable = community && community.status !== 'rejected' && community.status !== 'suspended';

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <EventHubHeader navigation={navigation} title={community?.name || 'My society'} subtitle={community ? placeOf(community) : undefined} active="societies" />
        <View style={styles.page}>
          <StateView loading={!community && !error} error={error} onRetry={load} onLogin={needsLogin ? () => goLogin(navigation, 'CommunityManage', { id }) : undefined}>
            {community && (
              <View style={{ gap: 12 }}>
                <View style={styles.row}>
                  <StatusBadge status={community.status} />
                  <Text style={styles.muted}>{community.members} active {community.members === 1 ? 'member' : 'members'} · you are {mine ? ROLE_LABEL[mine.role].toLowerCase() : 'a leader'}</Text>
                </View>
                {community.status === 'pending' && (
                  <Notice>The KarmaVerse team will contact the captain to verify the society. Until then it is hidden from public pages and the society leaderboards.</Notice>
                )}
                {!usable && <Notice tone="bad">{`${community.status === 'rejected' ? 'This society was not approved' : 'This society is suspended'}.${community.statusNote ? ` Reason: ${community.statusNote}` : ''} Contact the KarmaVerse team if you think this is a mistake.`}</Notice>}
                {!!msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

                {usable && (
                  <>
                    <SectionTitle eyebrow="Grow the team">Invite neighbours</SectionTitle>
                    <InviteCard community={community} />
                  </>
                )}

                <SectionTitle eyebrow={requests.length ? `${requests.length} waiting` : 'Requests'}>Join requests</SectionTitle>
                {requests.length === 0 && <Text style={styles.muted}>No one is waiting. New requests appear here.</Text>}
                {requests.map((m) => (
                  <View key={m.userId} style={styles.person}>
                    <PersonText m={m} />
                    <View style={styles.row}>
                      <PrimaryButton label="Approve" busy={busy === `approve:${m.userId}`} onPress={() => member(m, 'approve', `${m.name} is now a member.`)} />
                      <PrimaryButton quiet danger label={confirm === `remove:${m.userId}` ? 'Tap again to decline' : 'Decline'} busy={busy === `remove:${m.userId}`}
                        onPress={() => member(m, 'remove', `Declined ${m.name}.`)} />
                    </View>
                  </View>
                ))}

                <SectionTitle eyebrow="Team">Members</SectionTitle>
                {active.map((m) => {
                  // Your own row never has actions: a captain's row is "captain", and a
                  // co-captain can only act on plain members.
                  const target = m.role === 'member' || isCaptain;
                  return (
                    <View key={m.userId} style={styles.person}>
                      <PersonText m={m} />
                      {m.role !== 'captain' && target && (
                        <View style={styles.row}>
                          {isCaptain && m.role === 'member' && <SmallAction label="Make co-captain" onPress={() => member(m, 'promote', `${m.name} is now a co-captain.`)} />}
                          {isCaptain && m.role === 'co_captain' && <SmallAction label="Make member" onPress={() => member(m, 'demote', `${m.name} is now a member.`)} />}
                          {isCaptain && <SmallAction label={confirm === `make_captain:${m.userId}` ? 'Tap again: hand over' : 'Make captain'} onPress={() => member(m, 'make_captain', `${m.name} is now the captain. You are a co-captain.`)} />}
                          <SmallAction danger label={confirm === `remove:${m.userId}` ? 'Tap again to remove' : 'Remove'} onPress={() => member(m, 'remove', `Removed ${m.name}.`)} />
                        </View>
                      )}
                    </View>
                  );
                })}

                <SectionTitle eyebrow="Challenges">Events</SectionTitle>
                {(mine?.events || []).map((e) => <SocietyEventRow key={e.event.id} item={e} navigation={navigation} />)}
                {usable && canEnter.map((e) => (
                  <View key={e.id} style={styles.person}>
                    <View style={{ flex: 1, minWidth: 200 }}>
                      <Text style={styles.name}>{e.title}</Text>
                      <Text style={styles.muted}>{fmtRange(e.startAt, e.endAt)} · open to societies</Text>
                    </View>
                    <PrimaryButton label="Enter society" busy={busy === `enroll:${e.id}`}
                      onPress={() => run(`enroll:${e.id}`, () => communityApi.enroll(id, e.slug), `${community.name} entered ${e.title}. Ask members to register and choose the society.`)} />
                  </View>
                ))}
                {!(mine?.events || []).length && !canEnter.length && <Text style={styles.muted}>No society events are open right now. They will appear here.</Text>}

                {isCaptain && usable && <Settings community={community} busy={busy} run={run} />}
                {mine && mine.role !== 'captain' && (
                  <PrimaryButton quiet danger label={confirm === 'leave' ? 'Tap again to leave' : 'Leave society'}
                    onPress={() => (confirm === 'leave'
                      ? run('leave', () => communityApi.leave(id), 'You left the society.').then((ok) => { if (ok) navigation.navigate('Communities'); })
                      : setConfirm('leave'))} />
                )}
              </View>
            )}
          </StateView>
        </View>
        {Platform.OS === 'web' && <WebFooter />}
      </ScrollView>
    </SafeAreaView>
  );
}

function PersonText({ m }: { m: CommunityMember }) {
  const styles = useStyles();
  return (
    <View style={{ flex: 1, minWidth: 180 }}>
      <Text style={styles.name}>{m.name}</Text>
      <Text style={styles.muted}>{[m.status === 'active' ? ROLE_LABEL[m.role] : 'Wants to join', m.unit].filter(Boolean).join(' · ')}</Text>
    </View>
  );
}

function SmallAction({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const styles = useStyles();
  return (
    <TouchableOpacity onPress={onPress} style={styles.small} accessibilityRole="button">
      <Text style={[styles.smallText, danger && styles.smallDanger]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Settings({ community, busy, run }: { community: CaptainCommunity; busy: string; run: (k: string, fn: () => Promise<any>, ok: string) => Promise<boolean> }) {
  const styles = useStyles();
  const [phone, setPhone] = useState(community.captainPhone.replace(/^\+91/, ''));
  const approval = community.joinMode === 'approval';
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle eyebrow="Captain">Settings</SectionTitle>
      <View style={styles.person}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Text style={styles.name}>Who can join</Text>
          <Text style={styles.muted}>{approval ? 'You approve each person who uses the code.' : 'Anyone with the code joins at once.'}</Text>
        </View>
        <PrimaryButton quiet label={approval ? 'Let anyone with the code join' : 'Approve each person'} busy={busy === 'mode'}
          onPress={() => run('mode', () => communityApi.update(community.id, { joinMode: approval ? 'code' : 'approval' }), 'Saved.')} />
      </View>
      <View style={styles.person}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Text style={styles.name}>New invite code</Text>
          <Text style={styles.muted}>The old code and QR stop working. Use this if the code was shared outside the society.</Text>
        </View>
        <PrimaryButton quiet label="Make a new code" busy={busy === 'code'}
          onPress={() => run('code', () => communityApi.update(community.id, { regenerateCode: true }), 'New invite code ready. Share it again.')} />
      </View>
      <View style={styles.person}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Field id="cap-phone" label="Your mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16}
            hint="Only the KarmaVerse team sees it" />
        </View>
        <PrimaryButton quiet label="Save number" busy={busy === 'phone'} onPress={() => run('phone', () => communityApi.update(community.id, { phone }), 'Number saved.')} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 56, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center', flexGrow: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  muted: { fontSize: 13, color: c.textMuted },
  person: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 14, backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  name: { fontSize: 15, fontWeight: '800', color: c.text },
  small: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 100, backgroundColor: c.surfaceAlt },
  smallText: { fontSize: 12, fontWeight: '700', color: c.primaryDeep },
  smallDanger: { color: c.danger },
}));
