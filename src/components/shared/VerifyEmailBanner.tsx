import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ActivityIndicator, StyleProp, ViewStyle } from 'react-native';
import { Mail, X, CheckCircle2 } from 'lucide-react-native';
import { profileService } from '../../services/profile';
import { OtpInput } from './OtpInput';
import { useTheme, makeStyles } from '../../theme';

// P-04 (7.3): "Verify your email" for logged-in users whose email is not verified
// yet (mostly accounts made before P-04). Never required (team answer Q13), so the
// banner can be hidden with X until the app is opened again. "Verify" sends a code
// to the email on the account and opens the code screen; a right code marks the
// email verified and the banner goes away.

// Hidden with X: stays hidden on every screen until the app is opened again.
let hiddenThisSession = false;

const formatWait = (s: number) => {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const h = Math.floor(s / 3600);
  const m = Math.ceil((s % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
};

export function VerifyEmailBanner({
  email,
  isEmailVerified,
  onVerified,
  containerStyle,
}: {
  email?: string;
  isEmailVerified?: boolean;
  // Called with the updated profile (or null if it wasn't returned) once verified.
  onVerified?: (profile: any) => void;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(hiddenThisSession);
  const [open, setOpen] = useState(false);
  const [verified, setVerified] = useState(false);

  // Shown only when the profile says the email is NOT verified (false), never
  // while the profile is still loading (undefined).
  if (!email || isEmailVerified !== false || verified || (hidden && !open)) return null;

  return (
    <View style={containerStyle}>
      <View style={styles.banner}>
        <View style={styles.iconWrap}>
          <Mail size={20} color={colors.warning} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Verify your email</Text>
          <Text style={styles.sub}>Confirm {email} so you can use it to reset your password.</Text>
        </View>
        <TouchableOpacity style={styles.verifyBtn} onPress={() => setOpen(true)} activeOpacity={0.85} accessibilityRole="button">
          <Text style={styles.verifyBtnText}>Verify</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { hiddenThisSession = true; setHidden(true); }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel="Hide for now"
        >
          <X size={16} color={colors.textFaint} />
        </TouchableOpacity>
      </View>
      <VerifyEmailModal
        visible={open}
        email={email}
        onClose={() => setOpen(false)}
        onVerified={(profile) => { setOpen(false); setVerified(true); onVerified?.(profile); }}
      />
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
