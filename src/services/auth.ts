import api from './api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { removeToken, setToken } from '../utils/tokenStore';
import { registerForPushNotifications, sendTokenToBackend, removeTokenFromBackend } from '../utils/notifications';

// Pull the JWT out of a login/register/google response no matter which shape the
// backend uses. Different endpoints have historically returned the token in
// different places, so we check every known location before giving up.
const extractToken = (data: any): string | undefined => {
  if (!data) return undefined;
  const d = data.data ?? data;
  return (
    d?.token ||
    d?.accessToken ||
    d?.access_token ||
    d?.jwt ||
    d?.authToken ||
    d?.tokens?.access ||
    d?.tokens?.accessToken ||
    d?.user?.token ||
    data?.token ||
    data?.accessToken
  );
};

export const authService = {
  // Login
  login: async (identifier: string, passwordOrOtp: string) => {
    try {
      const response = await api.post('/api/v1/auth/login', { 
        identifier: identifier, 
        password: passwordOrOtp 
      });
      
      // Safely extract token whether it's nested inside 'data' or directly on the response
      const token = extractToken(response.data);

      if (!token) {
        console.error('Login failed: no token in response');
        throw new Error('Authentication failed: No token received from server');
      }

      await setToken(token);

      registerForPushNotifications().then(fcmToken => {
        if (fcmToken) sendTokenToBackend(fcmToken);
      }).catch(() => {});

      return response.data;
    } catch (error: any) {
      console.error('Login Error:', error?.response?.data || error);
      throw error;
    }
  },

  // Check if User exists — accepts an email OR a mobile number. The backend
  // validates whichever key it receives, so a phone must NOT be sent under the
  // email key (it gets rejected as "Invalid email address").
  checkUser: async (identifier: string) => {
    const isPhone = /^\d+$/.test(identifier);
    const payload = isPhone
      ? { phone: identifier, identifier }
      : { email: identifier, identifier };
    try {
      const response = await api.post('/api/v1/auth/check-user', payload);
      return response.data;
    } catch (error: any) {
      console.error('Check User Error:', error?.response?.data || error);
      throw error;
    }
  },

  // Signup / Register — otpToken from verifyOtp required; referralCode optional (omit if blank)
  // emailToken (P-04): the "email verified" pass from verifyEmailCode; the account is
  // then created with its email marked verified.
  register: async (data: { name: string, email: string, phone: string, password: string, otpToken: string, emailToken?: string, referralCode?: string }) => {
    try {
      const payload: any = { ...data };
      if (!payload.referralCode) delete payload.referralCode;
      const response = await api.post('/api/v1/auth/register', payload);
      return response.data;
    } catch (error: any) {
      console.error('Register Error:', error?.response?.data || error);
      throw error;
    }
  },

  // Reset Password — phone + otpToken from verifyOtp required
  resetPassword: async (phone: string, newPassword: string, otpToken: string) => {
    try {
      const response = await api.post('/api/v1/auth/reset-password', { phone, newPassword, otpToken });
      return response.data;
    } catch (error: any) {
      console.error('Reset Password Error:', error?.response?.data || error);
      throw error;
    }
  },

  // Google Sign-In — send idToken to backend, receive our JWT
  googleLogin: async (idToken: string) => {
    try {
      // accountChoice (P-04 2.5): this app can ask "Is this account yours?", so the
      // backend answers 409 ACCOUNT_CHOICE_NEEDED instead of ACCOUNT_EXISTS.
      const response = await api.post('/api/v1/auth/google-login', { idToken, accountChoice: true });
      const token = extractToken(response.data);
      if (!token) throw new Error('No token received');
      await setToken(token);

      registerForPushNotifications().then(fcmToken => {
        if (fcmToken) sendTokenToBackend(fcmToken);
      }).catch(() => {});

      return response.data;
    } catch (error: any) {
      console.error('Google Login Error:', error?.response?.data || error);
      throw error;
    }
  },

  // Facebook Login — send accessToken to backend, receive our JWT (mirrors googleLogin above).
  facebookLogin: async (accessToken: string) => {
    try {
      const response = await api.post('/api/v1/auth/facebook-login', { accessToken, accountChoice: true });
      const token = extractToken(response.data);
      if (!token) throw new Error('No token received');
      await setToken(token);

      registerForPushNotifications().then(fcmToken => {
        if (fcmToken) sendTokenToBackend(fcmToken);
      }).catch(() => {});

      return response.data;
    } catch (error: any) {
      console.error('Facebook Login Error:', error?.response?.data || error);
      throw error;
    }
  },

  // Apple Sign-In — send Apple's identityToken (+ name on first authorization only)
  // to backend, receive our JWT (mirrors googleLogin/facebookLogin above). The
  // authorizationCode lets the backend get a refresh token, which Apple requires it
  // to revoke when the user deletes their account.
  // Backend TODO: POST /api/v1/auth/apple-login — see IOS_AUTH_BACKEND_SPEC.md.
  appleLogin: async (identityToken: string, authorizationCode?: string | null, fullName?: string | null) => {
    try {
      const response = await api.post('/api/v1/auth/apple-login', { identityToken, authorizationCode, fullName, accountChoice: true });
      const token = extractToken(response.data);
      if (!token) throw new Error('No token received');
      await setToken(token);

      registerForPushNotifications().then(fcmToken => {
        if (fcmToken) sendTokenToBackend(fcmToken);
      }).catch(() => {});

      return response.data;
    } catch (error: any) {
      console.error('Apple Login Error:', error?.response?.data || error);
      throw error;
    }
  },

  // P-04 sign-up email code. Send: answers { retryAfter, expiresIn } (seconds); a
  // limit error carries data.retryAfter. Verify: answers { emailToken }, valid 10 min.
  sendEmailCode: async (email: string) => {
    const response = await api.post('/api/v1/auth/email-code/send', { email: email.trim(), purpose: 'verify-email' });
    return response.data;
  },

  verifyEmailCode: async (email: string, otp: string) => {
    const response = await api.post('/api/v1/auth/email-code/verify', { email: email.trim(), otp, purpose: 'verify-email' });
    return response.data;
  },

  // P-04 (7.5) forgot password, new app. `id` is what the user typed: { email } or { phone }.
  // 1 options: { channels: [{ type: 'email' | 'sms', masked }], hasPassword, socialLogins }
  forgotPasswordOptions: async (id: { email?: string; phone?: string }) => {
    const response = await api.post('/api/v1/auth/forgot-password/options', id);
    return response.data;
  },

  // 2 a code to the chosen verified channel: { channel, sentTo, retryAfter, expiresIn }
  sendResetCode: async (id: { email?: string; phone?: string }, channel: 'email' | 'sms') => {
    const response = await api.post('/api/v1/auth/send-otp', { ...id, purpose: 'forgot-password', channel });
    return response.data;
  },

  // 3 the code -> { resetToken, expiresIn } (a one-time reset pass for this account)
  verifyResetCode: async (id: { email?: string; phone?: string }, otp: string, channel: 'email' | 'sms') => {
    const response = await api.post('/api/v1/auth/verify-otp', { ...id, otp, purpose: 'forgot-password', channel });
    return response.data;
  },

  // 4 the new password with the reset pass (other devices are logged out)
  resetPasswordWithPass: async (id: { email?: string; phone?: string }, newPassword: string, resetToken: string) => {
    const response = await api.post('/api/v1/auth/reset-password', { ...id, newPassword, resetToken });
    return response.data;
  },

  // P-04 2.5 "Is this account yours?"
  // Yes: after logging in to the existing account the usual way, join the Google /
  // Apple / Facebook sign-in to it (the login must be newer than the question).
  socialLink: async (choiceToken: string) => {
    const response = await api.post('/api/v1/auth/social/link', { choiceToken });
    return response.data;
  },

  // No (after the confirmation screen): a separate new account; answers a login token.
  socialNewAccount: async (choiceToken: string, referralCode?: string) => {
    const response = await api.post('/api/v1/auth/social/new-account', { choiceToken, ...(referralCode ? { referralCode } : {}) });
    const token = extractToken(response.data);
    if (!token) throw new Error('No token received');
    await setToken(token);
    registerForPushNotifications().then(fcmToken => {
      if (fcmToken) sendTokenToBackend(fcmToken);
    }).catch(() => {});
    return response.data;
  },

  // KAR-890/891: at sign-up the email goes with the phone, so the backend checks
  // both before any code is sent (400 ALREADY_REGISTERED, data.taken: ['email', 'phone']).
  sendOtp: async (phone: string, purpose: string, email?: string) => {
    const response = await api.post('/api/v1/auth/send-otp', { phone, purpose, ...(email ? { email } : {}) });
    return response.data;
  },

  // Forgot-password only: the user can supply EITHER a phone OR an email. When an
  // email is given the backend resolves the linked phone, sends the OTP there, and
  // returns that phone in data.phone — read it and use it for the rest of the flow.
  sendForgotOtp: async (identifier: { phone?: string; email?: string }) => {
    const body: any = { purpose: 'forgot-password' };
    if (identifier.email) body.email = identifier.email.trim();
    else body.phone = (identifier.phone || '').trim();
    const response = await api.post('/api/v1/auth/send-otp', body);
    return response.data;
  },

  verifyOtp: async (phone: string, otp: string, purpose: string) => {
    const response = await api.post('/api/v1/auth/verify-otp', { phone, otp, purpose });
    return response.data;
  },

  // Restore an account scheduled for deletion. The restore token comes from the
  // login 403 (ACCOUNT_PENDING_DELETION); the response is a normal login response.
  restoreAccount: async (restoreToken: string) => {
    const response = await api.post('/api/v1/account/restore', { restoreToken });
    const token = extractToken(response.data);
    if (!token) throw new Error('No token received');
    await setToken(token);

    registerForPushNotifications().then(fcmToken => {
      if (fcmToken) sendTokenToBackend(fcmToken);
    }).catch(() => {});

    return response.data;
  },

  // Local-only sign out, for when the backend has already revoked the session
  // (after deactivate/delete). Calling /auth/logout then would only 401.
  endSession: async () => {
    await removeToken();
    await clearSocialSessions();
  },

  // Logout
  logout: async () => {
    try {
      await removeTokenFromBackend();
    } catch (_) {}
    try {
      await api.get('/api/v1/auth/logout');
    } catch (error) {
      console.log('Logout API failed, clearing local token anyway');
    } finally {
      await removeToken();
      // Clear the social-login SDK sessions too. Without this, Facebook/Google
      // keep the previous account cached, so the next login is forced back into
      // that same account and a different ID can't sign in.
      await clearSocialSessions();
    }
  }
};

// Sign the native Facebook and Google SDKs out so a logged-out user can pick a
// different account next time. Wrapped in try/catch and lazy-required so it's a
// no-op on web and in Expo Go where the native modules aren't present.
const clearSocialSessions = async () => {
  try {
    const { LoginManager } = require('react-native-fbsdk-next');
    await LoginManager.logOut();
  } catch (_) {}
  try {
    const { GoogleSignin } = require('@react-native-google-signin/google-signin');
    await GoogleSignin.signOut();
  } catch (_) {}
};
