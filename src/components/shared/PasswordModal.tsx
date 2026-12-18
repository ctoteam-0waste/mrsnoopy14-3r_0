import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { Lock, CheckCircle2, X, Eye, EyeOff } from 'lucide-react-native';
import { profileService } from '../../services/profile';
import { authService } from '../../services/auth';
import { OtpInput } from './OtpInput';
import { useTheme, makeStyles } from '../../theme';

// P-04 (7.6): "Change password" (accounts with a password) and "Set a password"
// (Google, Apple or Facebook accounts without one), from Profile. The backend says
// which proofs the account can use (GET /users/password/options):
//   password        the current password
//   email / sms     a code to the account's verified email / phone
//   recent-sign-in  only for accounts with no verified email or phone: allowed within
//                   10 minutes of signing in with Google, Apple or Facebook
// Saving logs out the other devices and returns a new login token for this one.
// `offer` (team answer Q16): opened right after a social sign-in that started from
// Forgot password; "Not now" is offered, and accounts that already have a
// password see nothing.

type Proof = 'password' | 'email' | 'sms' | 'recent';
type Options = { hasPassword: boolean; ways: string[]; phone?: string | null; email?: string | null; provider?: string; recentSignInSecondsLeft?: number };

const PROVIDERS: Record<string, string> = { google: 'Google', apple: 'Apple', facebook: 'Facebook' };

const formatWait = (s: number) => {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const h = Math.floor(s / 3600);
  const m = Math.ceil((s % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
};

// KAR-895: a password box with an eye button inside it, on the right. Tapping it
// shows what was typed; tapping again hides it. Hidden by default, and each box
// has its own button. Typing is not cleared when the button is tapped.
function SecretInput({ marginTop = 0, ...props }: React.ComponentProps<typeof TextInput> & { marginTop?: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ marginTop }}>
      <TextInput {...props} style={[styles.input, { paddingRight: 48 }]} secureTextEntry={hidden} />
      <TouchableOpacity
        style={styles.eyeBtn}
        onPress={() => setHidden((h) => !h)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
      >
        {hidden ? <EyeOff size={18} color={colors.textFaint} /> : <Eye size={18} color={colors.textFaint} />}
      </TouchableOpacity>
    </View>
  );
}

export function PasswordModal({
  visible,
  phone,
  offer = false,
  onClose,
  onSaved,
}: {
  visible: boolean;
  phone?: string;            // the real phone number (for an SMS code), from the profile
  offer?: boolean;
  onClose: () => void;
  onSaved: (token?: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState('');
  const [proof, setProof] = useState<Proof | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedToken, setSavedToken] = useState<string | null>(null);

  const message = (e: any, fallback: string) =>
    !e?.response ? 'No internet connection. Please check your network and try again.' : (e?.response?.data?.message || fallback);

  useEffect(() => {
    if (!visible) return;
    setOptions(null); setLoadError(''); setProof(null); setCurrentPassword(''); setCode(''); setCodeSent(false);
    setWait(0); setNewPassword(''); setConfirmPassword(''); setError(''); setNote(''); setSavedToken(null);
    (async () => {
      try {
        const res = await profileService.getPasswordOptions();
        const o: Options = res?.data ?? res;
        if (offer && o?.hasPassword) { onClose(); return; } // nothing to offer
        setOptions(o);
        const ways = o?.ways || [];
        setProof(o?.hasPassword ? 'password' : ways.includes('email') ? 'email' : ways.includes('sms') ? 'sms' : ways.includes('recent-sign-in') ? 'recent' : null);
      } catch (e: any) {
        setLoadError(message(e, 'Could not load your password settings. Please try again.'));
      }
    })();
  }, [visible]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const switchProof = (p: Proof) => { setProof(p); setCode(''); setCodeSent(false); setWait(0); setError(''); setNote(''); };

  const sendCode = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      if (proof === 'email') {
        const res = await profileService.sendPasswordEmailCode();
        setWait(Number((res?.data ?? res)?.retryAfter) || 90);
      } else {
        const res = await authService.sendOtp(String(phone || ''), 'change-password');
        setWait(Number(res?.data?.retryAfter) || 60);
      }
      setCode('');
      setCodeSent(true);
    } catch (e: any) {
      const body = e?.response?.data;
      const w = Number(body?.data?.retryAfter);
      if (w > 0) setWait(w);
      if (body?.code === 'EMAIL_CODE_LIMIT' && body?.data?.limit === 'cooldown') {
        setCodeSent(true);
        setNote('We already sent a code a moment ago. Please use that code.');
      } else {
        setError(message(e, 'Could not send the code. Please try again.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (busy) return;
    setError(''); setNote('');
    // KAR-896: the password rule (team decision 11 Dec): at least 8 characters, with a number.
    if (newPassword.length < 8 || !/\d/.test(newPassword)) { setError('The new password must be at least 8 characters and include at least 1 number.'); return; }
    if (newPassword !== confirmPassword) { setError("The passwords you entered don't match. Please make sure both passwords are the same."); return; }
    setBusy(true);
    try {
      let body: { newPassword: string; currentPassword?: string; otp?: string; otpToken?: string } = { newPassword };
      if (proof === 'password') body.currentPassword = currentPassword;
      else if (proof === 'email') body.otp = code;
      else if (proof === 'sms') {
        const v = await authService.verifyOtp(String(phone || ''), code, 'change-password');
        body.otpToken = v?.data?.otpToken;
      }
      const res = await profileService.changePassword(body);
      setSavedToken((res?.data ?? res)?.token || '');
    } catch (e: any) {
      const b = e?.response?.data;
      if (b?.code === 'WRONG_PASSWORD' && typeof b?.data?.triesLeft === 'number') {
        setError(`Wrong current password. ${b.data.triesLeft} ${b.data.triesLeft === 1 ? 'try' : 'tries'} left.`);
      } else {
        if (b?.code === 'OTP_TOO_MANY_ATTEMPTS') { setCode(''); setCodeSent(false); setWait(0); }
        setError(message(e, 'Could not save the password. Please try again.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const hasPassword = !!options?.hasPassword;
  const title = hasPassword ? 'Change password' : 'Set a password';
  const ways = options?.ways || [];
  const providerName = PROVIDERS[options?.provider || ''] || 'your sign-in provider';
  const recentExpired = proof === 'recent' && (options?.recentSignInSecondsLeft ?? 0) <= 0;
  const proofReady = proof === 'password' ? !!currentPassword : proof === 'email' || proof === 'sms' ? code.length === 6 : proof === 'recent';
  const canSave = !!proof && !recentExpired && proofReady && !!newPassword && !!confirmPassword && !busy;

  const closeOrNotNow = () => (savedToken !== null ? onSaved(savedToken || undefined) : onClose());

  return (
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={closeOrNotNow}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.header}>
              <View style={[styles.icon, savedToken !== null && { backgroundColor: colors.successSoft }]}>
                {savedToken !== null ? <CheckCircle2 size={26} color={colors.success} /> : <Lock size={24} color={colors.primary} />}
              </View>
              {savedToken === null && (
                <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Close">
                  <X size={20} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {savedToken !== null ? (
              <>
                <Text style={styles.title}>{hasPassword ? 'Password changed' : 'Password set'}</Text>
                <Text style={styles.sub}>You can now log in with your new password. For your safety, other devices have been logged out.</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => onSaved(savedToken || undefined)} activeOpacity={0.85}>
                  <Text style={styles.primaryBtnText}>Done</Text>
                </TouchableOpacity>
              </>
            ) : !options ? (
              <>
                <Text style={styles.title}>Password</Text>
                {loadError ? <Text style={styles.error}>{loadError}</Text> : <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />}
              </>
            ) : !proof ? (
              <>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.sub}>This account has no verified email or mobile number, so a password can't be set here. Please contact support.</Text>
              </>
            ) : recentExpired ? (
              <>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.sub}>For your safety, please log out and sign in with {providerName} again, then set your password within 10 minutes.</Text>
              </>
            ) : (
              <>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.sub}>
                  {offer
                    ? `You signed in with ${providerName}. Set a password so you can also log in with your email or mobile number.`
                    : hasPassword ? 'First confirm it\'s you, then choose a new password.' : 'Add a password so you can also log in with your email or mobile number.'}
                </Text>

                {/* Proof */}
                {proof === 'password' && (
                  <SecretInput
                    value={currentPassword}
                    onChangeText={(t) => { setCurrentPassword(t); setError(''); }}
                    placeholder="Current password"
                    placeholderTextColor={colors.textFaint}
                    autoComplete="password"
                  />
                )}
                {(proof === 'email' || proof === 'sms') && (
                  codeSent ? (
                    <>
                      <Text style={styles.label}>Code sent to {proof === 'email' ? options.email : options.phone}</Text>
                      <OtpInput value={code} onChange={(v) => { setCode(v); setError(''); }} disabled={busy} />
                      <TouchableOpacity style={styles.linkBtn} disabled={wait > 0 || busy} onPress={sendCode}>
                        <Text style={[styles.linkText, (wait > 0 || busy) && { color: colors.textFaint }]}>
                          {wait > 0 ? `Resend code in ${formatWait(wait)}` : "Didn't receive it? Resend code"}
                        </Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity style={styles.secondaryBtn} onPress={sendCode} disabled={busy} activeOpacity={0.85}>
                      {busy ? <ActivityIndicator color={colors.primary} /> : (
                        <Text style={styles.secondaryBtnText}>Send a code to {proof === 'email' ? options.email : options.phone}</Text>
                      )}
                    </TouchableOpacity>
                  )
                )}
                {proof === 'password' && ways.includes('email') && (
                  <TouchableOpacity style={styles.linkBtn} onPress={() => switchProof('email')}>
                    <Text style={styles.linkText}>Forgot it? Use a code to {options.email}</Text>
                  </TouchableOpacity>
                )}
                {proof === 'password' && ways.includes('sms') && (
                  <TouchableOpacity style={styles.linkBtn} onPress={() => switchProof('sms')}>
                    <Text style={styles.linkText}>Use an SMS code to {options.phone}</Text>
                  </TouchableOpacity>
                )}
                {proof !== 'password' && hasPassword && (
                  <TouchableOpacity style={styles.linkBtn} onPress={() => switchProof('password')}>
                    <Text style={styles.linkText}>Use my current password</Text>
                  </TouchableOpacity>
                )}
                {proof === 'email' && ways.includes('sms') && (
                  <TouchableOpacity style={styles.linkBtn} onPress={() => switchProof('sms')}>
                    <Text style={styles.linkText}>Use an SMS code instead</Text>
                  </TouchableOpacity>
                )}
                {proof === 'sms' && ways.includes('email') && (
                  <TouchableOpacity style={styles.linkBtn} onPress={() => switchProof('email')}>
                    <Text style={styles.linkText}>Use an email code instead</Text>
                  </TouchableOpacity>
                )}

                {/* New password */}
                {/* KAR-897: no rule in the placeholder; a wrong password gets the rule as an error */}
                <SecretInput
                  marginTop={16}
                  value={newPassword}
                  onChangeText={(t) => { setNewPassword(t); setError(''); }}
                  placeholder="New password"
                  placeholderTextColor={colors.textFaint}
                  autoComplete="password-new"
                />
                <SecretInput
                  value={confirmPassword}
                  onChangeText={(t) => { setConfirmPassword(t); setError(''); }}
                  placeholder="Confirm new password"
                  placeholderTextColor={colors.textFaint}
                  autoComplete="password-new"
                  onSubmitEditing={save}
                />

                {error ? <Text style={styles.error}>{error}</Text> : note ? <Text style={styles.note}>{note}</Text> : null}

                <TouchableOpacity style={[styles.primaryBtn, !canSave && { opacity: 0.5 }]} onPress={save} disabled={!canSave} activeOpacity={0.85}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Save password</Text>}
                </TouchableOpacity>
              </>
            )}

            {savedToken === null && (
              <TouchableOpacity style={styles.notNowBtn} onPress={onClose} disabled={busy}>
                <Text style={styles.notNowText}>{offer ? 'Not now' : 'Cancel'}</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', paddingHorizontal: 24 },
  card: { backgroundColor: c.surface, borderRadius: 24, padding: 24, width: '100%', maxWidth: 420, alignSelf: 'center', maxHeight: '90%' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  icon: { width: 56, height: 56, borderRadius: 16, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '800', color: c.text, marginBottom: 6 },
  sub: { fontSize: 14, color: c.textMuted, lineHeight: 20, marginBottom: 16 },
  label: { fontSize: 13, color: c.textMuted, fontWeight: '600' },
  input: { height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.inputBg, paddingHorizontal: 16, fontSize: 15, color: c.text, marginBottom: 10 },
  eyeBtn: { position: 'absolute', right: 6, top: 0, height: 52, width: 40, alignItems: 'center', justifyContent: 'center' },
  error: { color: c.danger, fontSize: 12.5, fontWeight: '600', textAlign: 'center', marginTop: 4, marginBottom: 12 },
  note: { color: c.textMuted, fontSize: 12.5, textAlign: 'center', marginTop: 4, marginBottom: 12 },
  primaryBtn: { height: 52, borderRadius: 14, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryBtnText: { color: 'white', fontSize: 15, fontWeight: '800' },
  secondaryBtn: { height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: c.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  secondaryBtnText: { color: c.primary, fontSize: 14.5, fontWeight: '800' },
  linkBtn: { alignItems: 'center', marginTop: 10 },
  linkText: { color: c.primary, fontWeight: '700', fontSize: 13.5 },
  notNowBtn: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  notNowText: { color: c.textMuted, fontSize: 14.5, fontWeight: '700' },
}));
