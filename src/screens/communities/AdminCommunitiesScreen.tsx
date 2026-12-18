import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Phone } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { setPageMeta } from '../../utils/pageMeta';
import { eventHubAdmin, isLoginError, fmtDate, AdminCommunity, CommunityStatus, COMMUNITY_TYPE_LABEL } from '../../services/eventhub';
import { EventHubHeader, StateView, PrimaryButton, Notice, Field, MAX_WIDTH, goLogin } from '../../components/events/EventUI';
import { SocietyAvatar, StatusBadge, placeOf } from '../../components/communities/SocietyUI';

const FILTERS: { key: '' | CommunityStatus; label: string }[] = [
  { key: 'pending', label: 'To verify' },
  { key: 'verified', label: 'Verified' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'rejected', label: 'Rejected' },
  { key: '', label: 'All' },
];

// karmaverse.earth/admin/communities: the team verifies societies. Admin and owner roles only.
export function AdminCommunitiesScreen({ navigation }: any) {
  const styles = useStyles();
  const [status, setStatus] = useState<'' | CommunityStatus>('pending');
  const [q, setQ] = useState('');
  const [data, setData] = useState<{ communities: AdminCommunity[]; totals: Partial<Record<CommunityStatus, number>> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setNeedsLogin(false);
    try {
      setData(await eventHubAdmin.communities(status, q.trim()));
    } catch (e: any) {
      if (isLoginError(e)) setNeedsLogin(true);
      setError(e?.status === 403 ? 'This page is for EventHub admins.' : e?.message || "Couldn't load societies.");
    }
  }, [status, q]);

  useEffect(() => { setData(null); load(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPageMeta({ title: 'Societies | EventHub admin' }), []);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <EventHubHeader navigation={navigation} title="Societies" subtitle="Verify housing societies before they appear publicly" active="admin" />
        <View style={styles.page}>
          <View style={styles.row}>
            {FILTERS.map((f) => (
              <TouchableOpacity key={f.key || 'all'} onPress={() => setStatus(f.key)} style={[styles.chip, status === f.key && styles.chipOn]}>
                <Text style={[styles.chipText, status === f.key && styles.chipTextOn]}>
                  {f.label}{f.key && data?.totals[f.key] ? ` (${data.totals[f.key]})` : ''}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={[styles.row, { alignItems: 'flex-end' }]}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Field id="adm-cq" label="Search" value={q} onChangeText={setQ} placeholder="Name, sector, city or captain" onSubmitEditing={load} />
            </View>
            <PrimaryButton quiet label="Search" onPress={load} />
          </View>
          <StateView loading={!data && !error} error={error} onRetry={load} onLogin={needsLogin ? () => goLogin(navigation, 'AdminCommunities') : undefined}
            empty={!!data && !data.communities.length} emptyText={status === 'pending' ? 'No society is waiting for verification.' : 'No societies here.'}>
            <View style={{ gap: 12 }}>
              {data?.communities.map((c) => <AdminSociety key={c.id} c={c} onChanged={load} />)}
            </View>
          </StateView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function AdminSociety({ c, onChanged }: { c: AdminCommunity; onChanged: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [note, setNote] = useState(c.verificationNote);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ bad?: boolean; t: string } | null>(null);

  const act = async (op: 'verify' | 'reject' | 'suspend' | 'reopen') => {
    setMsg(null);
    if ((op === 'reject' || op === 'suspend') && note.trim().length < 3) {
      setMsg({ bad: true, t: 'Write a short reason first. The captain sees it.' });
      return;
    }
    setBusy(op);
    try {
      await eventHubAdmin.updateCommunity(c.id, op, note.trim());
      onChanged();
    } catch (e: any) {
      setMsg({ bad: true, t: e?.message || 'Could not save.' });
    } finally {
      setBusy('');
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SocietyAvatar name={c.name} size={44} />
        <View style={{ flex: 1, minWidth: 200 }}>
          <Text style={styles.name}>{c.name}</Text>
          <Text style={styles.muted}>{COMMUNITY_TYPE_LABEL[c.type] || c.type} · {placeOf(c)} · added {fmtDate(c.createdAt || '')}</Text>
        </View>
        <StatusBadge status={c.status} />
      </View>
      <View style={styles.grid}>
        <Info label="Address (private)" value={c.address} />
        <Info label="Homes (as claimed)" value={String(c.householdsCount)} />
        <Info label="Captain" value={c.captainName} />
        <View style={styles.info}>
          <Text style={styles.infoLabel}>Captain phone (private)</Text>
          {c.captainPhone ? (
            <TouchableOpacity onPress={() => Linking.openURL(`tel:${c.captainPhone}`)} style={styles.rowTight}>
              <Phone size={14} color={colors.primary} /><Text style={styles.linkText}>{c.captainPhone}</Text>
            </TouchableOpacity>
          ) : <Text style={styles.infoValue}>Not given yet</Text>}
        </View>
        <Info label="Members" value={`${c.members} active · ${c.pendingRequests} waiting`} />
        <Info label="Events entered" value={String(c.events)} />
        {c.status === 'verified' && <Info label="Verified" value={`${c.verifiedBy} · ${fmtDate(c.verifiedAt || '')}`} />}
      </View>
      <Field id={`note-${c.id}`} label="Note" value={note} onChangeText={setNote} maxLength={300}
        hint="How you verified it (call, RWA letter, notice-board photo), or why you reject or suspend it. The captain sees reasons for refusal." />
      {!!msg && <Notice tone={msg.bad ? 'bad' : 'good'}>{msg.t}</Notice>}
      <View style={styles.row}>
        {c.status !== 'verified' && <PrimaryButton label="Verify" busy={busy === 'verify'} onPress={() => act('verify')} />}
        {c.status === 'pending' && <PrimaryButton quiet danger label="Reject" busy={busy === 'reject'} onPress={() => act('reject')} />}
        {c.status === 'verified' && <PrimaryButton quiet danger label="Suspend" busy={busy === 'suspend'} onPress={() => act('suspend')} />}
        {(c.status === 'rejected' || c.status === 'suspended') && <PrimaryButton quiet label="Back to pending" busy={busy === 'reopen'} onPress={() => act('reopen')} />}
      </View>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.info}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} selectable>{value || '–'}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 56, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center', flexGrow: 1, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  rowTight: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 100, backgroundColor: c.surfaceAlt },
  chipOn: { backgroundColor: c.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: c.textMuted },
  chipTextOn: { color: c.onPrimary },
  card: { gap: 12, padding: 16, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.border },
  name: { fontSize: 17, fontWeight: '900', color: c.text },
  muted: { fontSize: 13, color: c.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  info: { flexGrow: 1, flexBasis: 200, gap: 2 },
  infoLabel: { fontSize: 11, fontWeight: '800', color: c.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  infoValue: { fontSize: 14, color: c.text },
  linkText: { fontSize: 14, fontWeight: '700', color: c.primary },
}));
