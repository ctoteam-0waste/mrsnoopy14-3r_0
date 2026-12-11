import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ActivityIndicator, StyleProp, ViewStyle } from 'react-native';
import { Mail, X, CheckCircle2, Phone, Lock, UserCheck } from 'lucide-react-native';
import { profileService } from '../../services/profile';
import { OtpInput } from './OtpInput';
import { PhoneVerificationModal } from './PhoneVerificationModal';
import { PasswordModal } from './PasswordModal';
import { setToken } from '../../utils/tokenStore';
import { useUserSocket } from '../../context/UserSocketContext';
import { useTheme, makeStyles } from '../../theme';

// Jira KAR-899 (replaces the P-04 7.3 "Verify your email" banner): one
// "Complete your profile" banner on Home and Profile. It lists only what the
// account is missing, each with its own button:
//   Verify your email     the email is not verified (P-04 7.3, code to the email)
//   Add your mobile number no phone on the account (older Google, Facebook and
//                          Apple accounts); SMS code, the same window as booking
//   Set a password        no password (Google, Facebook and Apple accounts);
//                          the P-04 7.6 "Set a password" window
// A line goes away once it is done; the banner goes once nothing is missing.
// Never required (team answer Q13): X hides it until the app is opened again.

// Hidden with X: stays hidden on every screen until the app is opened again.
let hiddenThisSession = false;

// What the banner needs from GET /users/profile. null or undefined = not loaded
// yet, and nothing is shown until it is.
export type ProfileGaps = {
  email?: string;
  isEmailVerified?: boolean;
  phone?: string;
  hasPassword?: boolean;
};

export const profileGaps = (p: any): ProfileGaps => ({
  email: p?.email,
  isEmailVerified: p?.isEmailVerified,
  phone: p?.phone,
  hasPassword: p?.hasPassword,
});

const formatWait = (s: number) => {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const h = Math.floor(s / 3600);
  const m = Math.ceil((s % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
};

export function CompleteProfileBanner({
  profile,
  onChange,
  containerStyle,
}: {
  profile?: ProfileGaps | null;
  // Called with the fresh profile after any step is finished, so the screen can update.
  onChange?: (profile: any) => void;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const socket = useUserSocket();
  const [hidden, setHidden] = useState(hiddenThisSession);
  const [open, setOpen] = useState<'email' | 'phone' | 'password' | null>(null);

  // Strict checks, so nothing shows while the profile is loading, or for a field
  // an older backend doesn't send (hasPassword).
  const needsEmail = Boolean(profile?.email) && profile?.isEmailVerified === false;
  const needsPhone = Boolean(profile) && !profile?.phone;
  const needsPassword = profile?.hasPassword === false;

  // After a step: read the profile again, so every line shows the real state.
  const refresh = async (fallback: Partial<ProfileGaps>) => {
    try {
      const res = await profileService.getProfile();
      const fresh = res?.data ?? res;
      onChange?.(fresh && typeof fresh === 'object' && '_id' in fresh ? fresh : { ...profile, ...fallback });
    } catch {
      onChange?.({ ...profile, ...fallback });
    }
  };

  const modals = (
    <>
      <VerifyEmailModal
        visible={open === 'email'}
        email={profile?.email || ''}
        onClose={() => setOpen(null)}
        onVerified={() => { setOpen(null); refresh({ isEmailVerified: true }); }}
      />
      <PhoneVerificationModal
        visible={open === 'phone'}
        reason="Add your mobile number to secure your KarmaVerse account. We'll send a code to check it."
        onClose={() => setOpen(null)}
        onVerified={() => { setOpen(null); refresh({}); }}
      />
      <PasswordModal
        visible={open === 'password'}
        phone={profile?.phone}
        onClose={() => setOpen(null)}
        onSaved={async (token?: string) => {
          // Saving a password logs out other devices and returns a new token for this one.
          if (token) { await setToken(token); socket?.reconnect?.(); }
          setOpen(null);
          refresh({ hasPassword: true });
        }}
      />
    </>
  );

  if (!needsEmail && !needsPhone && !needsPassword) return open ? modals : null;
  if (hidden && !open) return null;

  const row = (key: 'email' | 'phone' | 'password', icon: React.ReactNode, title: string, sub: string, button: string) => (
    <View style={styles.row} key={key}>
      <View style={styles.rowIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      <TouchableOpacity style={styles.verifyBtn} onPress={() => setOpen(key)} activeOpacity={0.85} accessibilityRole="button">
        <Text style={styles.verifyBtnText}>{button}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={containerStyle}>
      <View style={styles.box}>
        <View style={styles.header}>
          <View style={styles.iconWrap}>
            <UserCheck size={20} color={colors.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Complete your profile</Text>
            <Text style={styles.sub}>Secure your KarmaVerse account by finishing these steps.</Text>
          </View>
          <TouchableOpacity
            onPress={() => { hiddenThisSession = true; setHidden(true); }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Hide for now"
          >
            <X size={16} color={colors.textFaint} />
          </TouchableOpacity>
        </View>
        {needsEmail && row('email', <Mail size={18} color={colors.primary} />, 'Verify your email', `Confirm ${profile?.email} so you can use it to reset your password.`, 'Verify')}
        {needsPhone && row('phone', <Phone size={18} color={colors.primary} />, 'Add your mobile number', 'So you can log in and get pickup updates by SMS.', 'Add')}
        {needsPassword && row('password', <Lock size={18} color={colors.primary} />, 'Set a password', 'So you can also log in with your email or mobile number.', 'Set')}
      </View>
      {modals}
    </View>
  );
}

function VerifyEmailModal({
  visible,
  email,
  onClose,
  onVerified,
}: {
  visible: boolean;
  email: string;
  onClose: () => void;
  onVerified: (profile: any) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [wait, setWait] = useState(0);
  const [done, setDone] = useState(false);
  const [profile, setProfile] = useState<any>(null);

  const offline = 'No internet connection. Please check your network and try again.';

  const send = async () => {
    setSending(true);
    setError('');
    setNote('');
    try {
      const res = await profileService.sendVerifyEmailCode();
      setCode('');
      setWait(Number(res?.data?.retryAfter) || 90);
    } catch (e: any) {
      const body = e?.response?.data;
      const w = Number(body?.data?.retryAfter);
      if (w > 0) setWait(w);
      if (body?.code === 'EMAIL_ALREADY_VERIFIED') { setDone(true); return; }
      // A code was sent less than 90 s ago and still works.
      if (body?.code === 'EMAIL_CODE_LIMIT' && body?.data?.limit === 'cooldown') {
        setNote('We already sent a code to this address a moment ago. Please use that code.');
        return;
      }
      setError(!e?.response ? offline : (body?.message || 'Could not send the code. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  // A new code each time the screen opens (the backend reuses a recent one, see above).
  useEffect(() => {
    if (!visible) return;
    setCode(''); setError(''); setNote(''); setDone(false); setProfile(null);
    send();
  }, [visible]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const confirm = async () => {
    if (code.length < 6 || checking) return;
    setChecking(true);
    setError('');
    setNote('');
    try {
      const res = await profileService.confirmVerifyEmail(code);
      setProfile(res?.data ?? null);
      setDone(true);
    } catch (e: any) {
      const body = e?.response?.data;
      if (body?.code === 'EMAIL_ALREADY_VERIFIED') { setDone(true); return; }
      if (body?.code === 'OTP_TOO_MANY_ATTEMPTS') { setCode(''); setWait(0); }
      setError(!e?.response ? offline : (body?.message || 'Wrong or expired code. Please try again.'));
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={done ? () => onVerified(profile) : onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {done ? (
            <>
              <View style={[styles.cardIcon, { backgroundColor: colors.successSoft }]}>
                <CheckCircle2 size={28} color={colors.success} />
              </View>
              <Text style={styles.cardTitle}>Email verified</Text>
              <Text style={[styles.cardSub, { marginBottom: 20 }]}>Thanks! {email} is now verified.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => onVerified(profile)} activeOpacity={0.85}>
                <Text style={styles.primaryBtnText}>Done</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.cardIcon}>
                <Mail size={28} color={colors.primary} />
              </View>
              <Text style={styles.cardTitle}>Verify your email</Text>
              <Text style={styles.cardSub}>
                {sending && !note && !error ? 'Sending a 6-digit code to ' : "We've sent a 6-digit code to "}
                <Text style={styles.cardEmail}>{email}</Text>. It's valid for 10 minutes. Can't find it? Check your spam folder.
              </Text>

              <OtpInput value={code} onChange={(v) => { setCode(v); setError(''); }} disabled={checking} />
              {error ? <Text style={styles.error}>{error}</Text>
                : note ? <Text style={styles.note}>{note}</Text>
                : <View style={{ height: 12 }} />}

              <TouchableOpacity
                style={[styles.primaryBtn, (code.length < 6 || checking) && { opacity: 0.5 }]}
                onPress={confirm}
                disabled={code.length < 6 || checking}
                activeOpacity={0.85}
              >
                {checking ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Verify email</Text>}
              </TouchableOpacity>

              <TouchableOpacity style={styles.linkBtn} onPress={() => { if (wait <= 0 && !sending) send(); }} disabled={wait > 0 || sending}>
                <Text style={[styles.linkText, (wait > 0 || sending) && { color: colors.textFaint }]}>
                  {sending ? 'Sending…' : wait > 0 ? `Resend code in ${formatWait(wait)}` : "Didn't receive it? Resend code"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={onClose} disabled={checking}>
                <Text style={styles.secondaryBtnText}>Not now</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  box: { padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.warning, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft },
  rowTitle: { fontSize: 13.5, fontWeight: '800', color: c.text },
  rowSub: { fontSize: 12, color: c.textMuted, marginTop: 2, lineHeight: 16 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.warning },
  iconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceAlt },
  title: { fontSize: 14.5, fontWeight: '800', color: c.text },
  sub: { fontSize: 12.5, color: c.textMuted, marginTop: 2, lineHeight: 17 },
  verifyBtn: { paddingHorizontal: 16, height: 36, borderRadius: 18, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  verifyBtnText: { color: 'white', fontWeight: '800', fontSize: 13.5 },
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', paddingHorizontal: 24 },
  card: { backgroundColor: c.surface, borderRadius: 24, padding: 24, width: '100%', maxWidth: 420, alignSelf: 'center' },
  cardIcon: { width: 60, height: 60, borderRadius: 18, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  cardTitle: { fontSize: 19, fontWeight: '800', color: c.text, marginBottom: 8 },
  cardSub: { fontSize: 14, color: c.textMuted, lineHeight: 20 },
  cardEmail: { color: c.primary, fontWeight: '800' },
  error: { color: c.danger, fontSize: 12.5, fontWeight: '600', textAlign: 'center', marginTop: 10, marginBottom: 12 },
  note: { color: c.textMuted, fontSize: 12.5, textAlign: 'center', marginTop: 10, marginBottom: 12 },
  primaryBtn: { height: 52, borderRadius: 14, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: 'white', fontSize: 15, fontWeight: '800' },
  linkBtn: { alignItems: 'center', marginTop: 14 },
  linkText: { color: c.primary, fontWeight: '700', fontSize: 14 },
  secondaryBtn: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  secondaryBtnText: { color: c.textMuted, fontSize: 14.5, fontWeight: '700' },
}));
