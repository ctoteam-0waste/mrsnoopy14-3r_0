import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../services/api';
import { getToken } from './tokenStore';
import { getStableUserSuffix } from './userId';

// "Has seen this tour" flags. 'dashboard' is the Home tour; 'feature:<name>' is a
// one-step spotlight on a new feature, shown once to each user who hasn't seen it.
//
// A tour seen once is never shown again, on any device: the flags are kept on the
// account (profile.seenTours, POST /users/seen-tours) as well as on the phone. Until
// the backend has them, the phone's own flag is used, as before.
export type TourId = 'dashboard' | 'feature:carbon';

const keyFor = async (tourId: TourId) => {
  const token = await getToken();
  return `coachTourSeen_${tourId}_${getStableUserSuffix(token)}`;
};

const localSeen = async (tourId: TourId) => {
  try {
    return (await AsyncStorage.getItem(await keyFor(tourId))) === '1';
  } catch {
    return true;
  }
};

const setLocalSeen = async (tourId: TourId) => {
  try {
    await AsyncStorage.setItem(await keyFor(tourId), '1');
  } catch {}
};

const sendSeen = (tourId: TourId) => {
  api.post('/api/v1/users/seen-tours', { id: tourId }).catch(() => {});
};

// `serverSeen` is profile.seenTours: undefined while the backend doesn't send it.
export async function hasSeenTour(tourId: TourId, serverSeen?: unknown): Promise<boolean> {
  const onPhone = await localSeen(tourId);
  if (!Array.isArray(serverSeen)) return onPhone;
  if (serverSeen.includes(tourId)) {
    if (!onPhone) await setLocalSeen(tourId);
    return true;
  }
  // Seen on this phone before the account kept the flag: copy it to the account.
  if (onPhone) sendSeen(tourId);
  return onPhone;
}

export async function markTourSeen(tourId: TourId): Promise<void> {
  await setLocalSeen(tourId);
  sendSeen(tourId);
}
