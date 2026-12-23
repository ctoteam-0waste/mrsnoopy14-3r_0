import api from './api';
import { extractList } from '../utils/apiList';

export const profileService = {
  // Update demographics during signup or from profile edit
  updateDemographics: async (data: { dateOfBirth?: string, gender?: string, maritalStatus?: string, employment?: string, pronouns?: string | null, customPronouns?: string, city?: string, state?: string }) => {
    try {
      const response = await api.patch('/api/v1/users/profile', data);
      return response.data;
    } catch (error) {
      console.error('Update Demographics Error:', error);
      throw error;
    }
  },

  // Update name (email/phone are no longer accepted by this endpoint). The backend
  // wants city and state on every profile save except avatar-only ones, so the
  // saved values go along unchanged (KAR-573).
  updateName: async (data: { name: string; city?: string; state?: string }) => {
    try {
      const response = await api.patch('/api/v1/users/profile', data);
      return response.data;
    } catch (error) {
      console.error('Update Name Error:', error);
      throw error;
    }
  },

  // Persist the chosen preset-avatar id on the profile; null removes it. An
  // avatar-only save doesn't need city and state.
  updateAvatar: async (avatarId: string | null) => {
    try {
      const response = await api.patch('/api/v1/users/profile', { avatarId });
      return response.data;
    } catch (error) {
      console.error('Update Avatar Error:', error);
      throw error;
    }
  },

  // Get user profile
  getProfile: async () => {
    try {
      const response = await api.get('/api/v1/users/profile');
      return response.data.data || response.data;
    } catch (error) {
      console.error('Get Profile Error:', error);
      throw error;
    }
  },

  // Update Address
  updateAddress: async (data: { fullAddress: string; longitude?: number; latitude?: number }) => {
    try {
      const response = await api.patch('/api/v1/users/address', data);
      return response.data;
    } catch (error) {
      console.error('Update Address Error:', error);
      throw error;
    }
  },

  // Claim quiz reward coins
  claimQuizReward: async (coins: number) => {
    try {
      const response = await api.post('/api/v1/quiz/claim-reward', { coins });
      return response.data;
    } catch (error) {
      console.error('Claim Quiz Reward Error:', error);
      throw error;
    }
  },

  // Change email (KAR-457): the code goes to the NEW address, and the email only
  // changes once that code is verified. A new code replaces the old one and works
  // only for the address it was sent to.
  sendEmailChangeOtp: async (newEmail: string): Promise<{ email?: string; retryAfter?: number; expiresIn?: number }> => {
    const response = await api.post('/api/v1/users/change-email/send-otp', { newEmail });
    return response.data?.data ?? response.data;
  },
  // Returns the updated user (email = newEmail, isEmailVerified: true).
  verifyEmailChange: async (newEmail: string, otp: string): Promise<any> => {
    const response = await api.post('/api/v1/users/change-email/verify', { newEmail, otp });
    return response.data?.data ?? response.data;
  },

  // Change phone — requires otpToken from authService.verifyOtp(newPhone, otp, 'change-phone')
  changePhone: async (newPhone: string, otpToken: string) => {
    try {
      const response = await api.put('/api/v1/users/change-phone', { newPhone, otpToken });
      return response.data;
    } catch (error: any) {
      // Safe message only — the raw axios error leaks the JWT (Authorization
      // header) and the new phone number via error.config.
      console.error('Change phone failed:', error?.response?.data?.message || error?.message);
      throw error;
    }
  },

  // Get Transaction History
  getTransactionHistory: async () => {
    try {
      const response = await api.get('/api/v1/transactions/history');
      // Robust to any wrapper shape (see extractList) so the wallet list never
      // silently shows empty when the backend changes the transactions shape.
      return extractList(response.data);
    } catch (error) {
      console.error('Get Transactions Error:', error);
      throw error;
    }
  }
};
