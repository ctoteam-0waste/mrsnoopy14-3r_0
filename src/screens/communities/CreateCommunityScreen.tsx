import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Switch, TouchableOpacity, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, makeStyles } from '../../theme';
import { setPageMeta } from '../../utils/pageMeta';
import { WebFooter } from '../../components/shared/WebFooter';
import { communityApi, isLoginError, CaptainCommunity } from '../../services/eventhub';
import { EventHubHeader, PrimaryButton, Field, Notice, SectionTitle, MAX_WIDTH, goLogin } from '../../components/events/EventUI';
import { InviteCard, StatusBadge } from '../../components/communities/SocietyUI';

// karmaverse.earth/communities/new: a resident adds their housing society and becomes its captain.
export function CreateCommunityScreen({ navigation }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [form, setForm] = useState({ name: '', locality: '', city: '', address: '', households: '', phone: '' });
  const [approval, setApproval] = useState(true);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [created, setCreated] = useState<CaptainCommunity | null>(null);

  useEffect(() => setPageMeta({ title: 'Add your society | KarmaVerse EventHub' }), []);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const missing = Object.values(form).some((v) => !v.trim());

  const submit = async () => {
    setErr('');
    if (missing) { setErr('Fill in every field.'); return; }
    if (!adult) { setErr('Please confirm that you are 18 or older.'); return; }
    setBusy(true);
    try {
      const r = await communityApi.create({
        name: form.name.trim(), locality: form.locality.trim(), city: form.city.trim(), address: form.address.trim(),
        households: Number(form.households.replace(/[^\d]/g, '')), phone: form.phone, joinMode: approval ? 'approval' : 'code', adult: true,
      });
      setCreated(r.community);
    } catch (e: any) {
      if (isLoginError(e)) { goLogin(navigation, 'CommunityCreate'); return; }
      setErr(e?.message || 'Could not add your society. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <EventHubHeader navigation={navigation} title={created ? 'Society added' : 'Add your society'} subtitle="Housing societies and RWAs" active="societies" />
        <View style={styles.page}>
          {created ? (
            <View style={{ gap: 14 }}>
              <View style={styles.row}><Text style={styles.title}>{created.name}</Text><StatusBadge status={created.status} /></View>
              <Notice tone="good">
                You are the captain. The KarmaVerse team will contact you on your phone number to verify the society. Until then it
                doesn't show publicly or on the society leaderboards, but you can already invite neighbours and enter events.
              </Notice>
              <SectionTitle>Invite your neighbours</SectionTitle>
              <InviteCard community={created} />
              <View style={styles.row}>
                <PrimaryButton label="Manage my society" onPress={() => navigation.replace('CommunityManage', { id: created.id })} />
                <PrimaryButton quiet label="See events" onPress={() => navigation.navigate('Events')} />
              </View>
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.note}>
                You become the society's captain: you approve neighbours who join, and enter the society in events. The address and
                your phone number are only for the KarmaVerse team, to verify the society. They are never shown publicly.
              </Text>
              <Field id="cm-name" label="Society name *" value={form.name} onChangeText={set('name')} maxLength={80} placeholder="DLF Park Place" />
              <Field id="cm-locality" label="Sector or locality *" value={form.locality} onChangeText={set('locality')} maxLength={80} placeholder="Sector 54" />
              <Field id="cm-city" label="City *" value={form.city} onChangeText={set('city')} maxLength={60} />
              <Field id="cm-address" label="Full address *" value={form.address} onChangeText={set('address')} maxLength={200} multiline hint="For verification only" />
              <Field id="cm-homes" label="Number of homes *" value={form.households} onChangeText={set('households')} keyboardType="number-pad" maxLength={5} hint="Shown publicly as a range, like 200–500 homes" />
              <Field id="cm-phone" label="Your mobile number *" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={16} hint="The team calls this number to verify the society" />

              <Text style={styles.label}>Who can join</Text>
              <View style={styles.row}>
                {[[true, 'I approve each person', 'Recommended'], [false, 'Anyone with the code', '']].map(([v, label, tag]) => (
                  <TouchableOpacity key={String(v)} onPress={() => setApproval(v as boolean)} style={[styles.choice, approval === v && styles.choiceOn]}
                    accessibilityRole="radio" accessibilityState={{ checked: approval === v }}>
                    <Text style={[styles.choiceText, approval === v && styles.choiceTextOn]}>{label as string}</Text>
                    {!!tag && <Text style={styles.tag}>{tag as string}</Text>}
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.consent}>
                <Switch value={adult} onValueChange={setAdult} trackColor={{ true: colors.primary, false: colors.borderStrong }} accessibilityLabel="I am 18 or older" />
                <Text style={styles.consentText}>I am 18 or older, and I live in or help run this society. Children can take part through a parent's account.</Text>
              </View>
              {!!err && <Notice tone="bad">{err}</Notice>}
              <PrimaryButton label="Add society" busy={busy} onPress={submit} />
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
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 56, maxWidth: 720, width: '100%', alignSelf: 'center', flexGrow: 1 },
  form: { gap: 14, maxWidth: MAX_WIDTH },
  note: { fontSize: 14, lineHeight: 21, color: c.textMuted },
  label: { fontSize: 13, fontWeight: '700', color: c.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '900', color: c.text },
  choice: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, gap: 2 },
  choiceOn: { borderColor: c.primary, backgroundColor: c.primarySoft },
  choiceText: { fontSize: 14, fontWeight: '700', color: c.text },
  choiceTextOn: { color: c.primaryDeep },
  tag: { fontSize: 11, fontWeight: '700', color: c.primary },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  consentText: { flex: 1, fontSize: 13, lineHeight: 19, color: c.text },
}));
