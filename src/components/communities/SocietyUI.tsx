import React, { useState } from 'react';
import { View, Text, Pressable, Share, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { Users, MapPin, BadgeCheck, Clock, Share2, Copy } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { Community, CaptainCommunity } from '../../services/eventhub';
import { PrimaryButton, Notice } from '../events/EventUI';

/** Initials on a green tile, the society's picture until logos are added. */
export function SocietyAvatar({ name, size = 52 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'S';
  return (
    <LinearGradient colors={['#052e16', '#15803d']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: size * 0.28, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#bbf7d0', fontWeight: '900', fontSize: size * 0.36 }}>{initials}</Text>
    </LinearGradient>
  );
}

export function StatusBadge({ status }: { status?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (status === 'verified') {
    return <View style={[styles.badge, { backgroundColor: colors.successSoft }]}><BadgeCheck size={12} color={colors.success} /><Text style={[styles.badgeText, { color: colors.success }]}>Verified</Text></View>;
  }
  if (status === 'pending') {
    return <View style={[styles.badge, { backgroundColor: colors.surfaceAlt }]}><Clock size={12} color={colors.textMuted} /><Text style={styles.badgeText}>Awaiting verification</Text></View>;
  }
  if (status === 'rejected' || status === 'suspended') {
    return <View style={[styles.badge, { backgroundColor: colors.dangerSoft }]}><Text style={[styles.badgeText, { color: colors.danger }]}>{status === 'rejected' ? 'Not approved' : 'Suspended'}</Text></View>;
  }
  return null;
}

/** "Sector 54, Gurugram" */
export const placeOf = (c: { locality?: string; city?: string }) => [c.locality, c.city].filter(Boolean).join(', ');

export function SocietyCard({ community, onPress, right }: { community: Community; onPress?: () => void; right?: React.ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'link' : undefined}
      style={({ hovered, pressed }: any) => [styles.card, (hovered || pressed) && onPress && styles.cardHover]}>
      <SocietyAvatar name={community.name} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.name} numberOfLines={2}>{community.name}</Text>
        <View style={styles.metaRow}>
          <MapPin size={12} color={colors.textMuted} />
          <Text style={styles.meta} numberOfLines={1}>{placeOf(community)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Users size={12} color={colors.textMuted} />
          <Text style={styles.meta}>{community.members} {community.members === 1 ? 'member' : 'members'}{community.households ? ` · ${community.households}` : ''}</Text>
        </View>
      </View>
      {right}
    </Pressable>
  );
}

/**
 * The captain's invite: QR code (for printing on notice boards and lift posters), the
 * link and the code, with Share (phones) or Copy (web).
 */
export function InviteCard({ community }: { community: CaptainCommunity }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [msg, setMsg] = useState('');
  const text = `Join ${community.name} on KarmaVerse and take part in green challenges as a society. Open ${community.inviteUrl} or enter code ${community.joinCode}.`;
  const share = async () => {
    setMsg('');
    try {
      if (Platform.OS === 'web') {
        const nav: any = typeof navigator !== 'undefined' ? navigator : null;
        if (nav?.share) { await nav.share({ title: `Join ${community.name}`, text, url: community.inviteUrl }); return; }
        await nav?.clipboard?.writeText(text);
        setMsg('Invite copied. Paste it in your society\'s WhatsApp group.');
        return;
      }
      await Share.share({ message: text });
    } catch { /* cancelled */ }
  };
  return (
    <View style={styles.invite}>
      <View style={styles.qrBox} accessibilityLabel={`QR code for ${community.inviteUrl}`}>
        <QRCode value={community.inviteUrl} size={148} color="#052e16" backgroundColor="#ffffff" />
      </View>
      <View style={{ flex: 1, minWidth: 220, gap: 8 }}>
        <Text style={styles.inviteLabel}>INVITE CODE</Text>
        <Text style={styles.code} selectable>{community.joinCode}</Text>
        <Text style={styles.meta} selectable>{community.inviteUrl}</Text>
        <Text style={styles.help}>
          {community.joinMode === 'approval'
            ? 'People who use this code appear under Requests. Approve your neighbours there.'
            : 'Anyone with this code joins straight away.'}
          {' '}Print the QR code for your notice board or lifts.
        </Text>
        <PrimaryButton label={Platform.OS === 'web' ? 'Share or copy invite' : 'Share invite'} onPress={share}
          icon={Platform.OS === 'web' ? <Copy size={16} color={colors.onPrimary} /> : <Share2 size={16} color={colors.onPrimary} />} />
        {!!msg && <Notice tone="good">{msg}</Notice>}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.border },
  cardHover: { borderColor: c.primary },
  name: { fontSize: 16, fontWeight: '800', color: c.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { fontSize: 13, color: c.textMuted, flexShrink: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  badgeText: { fontSize: 11, fontWeight: '800', color: c.textMuted },
  invite: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, padding: 18, backgroundColor: c.surface, borderRadius: 20, borderWidth: 1, borderColor: c.border, alignItems: 'center' },
  qrBox: { padding: 12, backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: c.border },
  inviteLabel: { fontSize: 11, fontWeight: '800', color: c.textMuted, letterSpacing: 1 },
  code: { fontSize: 30, fontWeight: '900', color: c.primaryDeep, letterSpacing: 6 },
  help: { fontSize: 13, color: c.textMuted, lineHeight: 19 },
}));
