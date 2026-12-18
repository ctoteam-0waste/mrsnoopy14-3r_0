import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Switch, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckCircle2, Clock } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { setPageMeta } from '../../utils/pageMeta';
import { WebFooter } from '../../components/shared/WebFooter';
import { communityApi, hasLogin, isLoginError, Community } from '../../services/eventhub';
import { EventHubHeader, PrimaryButton, Field, Notice, goLogin } from '../../components/events/EventUI';
import { SocietyCard } from '../../components/communities/SocietyUI';

// karmaverse.earth/c/<code> (the invite link and QR code) and the "Join with a code" button.
export function JoinCommunityScreen({ navigation, route }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const fromLink = String(route?.params?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const [code, setCode] = useState(fromLink);
  const [unit, setUnit] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [done, setDone] = useState<{ community: Community; status: 'active' | 'pending'; already: boolean } | null>(null);

  useEffect(() => {
    hasLogin().then(setLoggedIn);
    return setPageMeta({ title: 'Join your society | KarmaVerse EventHub' });
  }, []);

  const login = () => goLogin(navigation, 'JoinCommunity', code ? { code } : undefined);

  const submit = async () => {
    setErr('');
    if (code.length !== 6) { setErr('Enter the 6-character invite code from your captain.'); return; }
    if (!adult) { setErr('Please confirm that you are 18 or older.'); return; }
    setBusy(true);
    try {
      const r = await communityApi.join(code, unit.trim());
      setDone({ community: r.community, status: r.status, already: r.alreadyMember });
    } catch (e: any) {
      if (isLoginError(e)) { login(); return; }
      setErr(e?.message || 'Could not join. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <EventHubHeader navigation={navigation} title="Join your society" subtitle="Take part in green challenges as a team" active="societies" />
        <View style={styles.page}>
          {done ? (
            <View style={{ gap: 14 }}>
              <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                {done.status === 'active'
                  ? <CheckCircle2 size={56} color={colors.primary} />
                  : <Clock size={56} color={colors.textMuted} />}
              </View>
              <SocietyCard community={done.community} />
              <Notice tone={done.status === 'active' ? 'good' : 'info'}>
                {done.status === 'active'
                  ? `${done.already ? 'You are already' : 'You are now'} a member of ${done.community.name}. When you register for a society event, choose ${done.community.name} so your points count for it.`
                  : `Your request to join ${done.community.name} is with the captain. You'll see it under My societies once they approve it.`}
              </Notice>
              <View style={styles.row}>
                <PrimaryButton label="Find an event" onPress={() => navigation.navigate('Events')} />
                <PrimaryButton quiet label="My societies" onPress={() => navigation.navigate('Communities')} />
              </View>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <Text style={styles.note}>
                Your society's captain has a 6-character invite code. It is on the invite link and the QR code they shared.
              </Text>
              <Field id="join-code" label="Invite code *" value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                autoCapitalize="characters" autoCorrect={false} maxLength={6} style={styles.codeInput} />
              <Field id="join-unit" label="Flat or tower (optional)" value={unit} onChangeText={setUnit} maxLength={40}
                hint="Helps your captain recognise you. Only the captain and co-captains see it." />
              <View style={styles.consent}>
                <Switch value={adult} onValueChange={setAdult} trackColor={{ true: colors.primary, false: colors.borderStrong }} accessibilityLabel="I am 18 or older" />
                <Text style={styles.consentText}>I am 18 or older. Children can take part through a parent's account.</Text>
              </View>
              {!!err && <Notice tone="bad">{err}</Notice>}
              {loggedIn === false
                ? <PrimaryButton label="Log in to join" onPress={login} />
                : <PrimaryButton label="Join society" busy={busy} onPress={submit} />}
              <Text style={styles.small}>No code? Ask your RWA or society captain, or add your society yourself.</Text>
              <PrimaryButton quiet label="Add my society" onPress={() => navigation.navigate('CommunityCreate')} />
            </View>
          )}
        </View>
        {Platform.OS === 'web' && <WebFooter />}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 56, maxWidth: 560, width: '100%', alignSelf: 'center', flexGrow: 1 },
  note: { fontSize: 15, lineHeight: 22, color: c.textMuted },
  small: { fontSize: 13, color: c.textMuted, textAlign: 'center' },
  codeInput: { fontSize: 24, fontWeight: '900', letterSpacing: 6, textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  consentText: { flex: 1, fontSize: 13, lineHeight: 19, color: c.text },
}));
