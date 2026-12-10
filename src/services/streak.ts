import api from './api';

export interface StreakStatus {
  currentStreak: number;
  longestStreak: number;
  tier: string;        // Bronze | Silver | Gold | Platinum | Diamond | Royal
  rewardRate: number;  // coins per ₹1 for the Reward Wallet
  freezeAvailable: boolean;
  atRiskForDate: string | null; // YYYY-MM-DD (IST) or null
}

// Days in a row with at least one COMPLETED booking. Display only: no tier, no coins.
export interface PickupStreak {
  today: string;
  pickedUpToday: boolean;
  currentStreak: number;
  longestStreak: number;
  lastPickupDate: string | null;
  totalPickups: number;
}

export const streakService = {
  // Live reward-streak status — the ONLY source of truth for the Reward Wallet rate
  // and freeze eligibility. (Not the quiz's own `currentStreak`, which is unrelated.)
  getStatus: async (): Promise<StreakStatus | null> => {
    try {
      const response = await api.get('/api/v1/streak/status');
      return response.data.data || response.data;
    } catch (error: any) {
      // 404 = this backend doesn't have the streak feature yet (e.g. production).
      // Expected — the UI falls back to Bronze — so don't spam the console for it.
      if (error?.response?.status !== 404) {
        console.error('Get Streak Status Error:', error);
      }
      return null;
    }
  },

  // Pickup streak (GET /streak/pickup). Null when the backend doesn't have it yet (404)
  // or can't be reached; callers then work it out from the user's bookings.
  getPickup: async (): Promise<PickupStreak | null> => {
    try {
      const response = await api.get('/api/v1/streak/pickup');
      const d = response.data.data || response.data;
      return d && typeof d.currentStreak === 'number' ? d : null;
    } catch (error: any) {
      if (error?.response?.status !== 404) console.error('Get Pickup Streak Error:', error);
      return null;
    }
  },

  // Purchase a freeze for the currently at-risk day (spends 3,000 reward coins).
  // No body — the backend resolves which day is at risk.
  purchaseFreeze: async () => {
    const response = await api.post('/api/v1/streak/freeze');
    return response.data.data || response.data;
  },
};
