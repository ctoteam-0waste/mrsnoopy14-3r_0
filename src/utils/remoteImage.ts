import { Platform, type ImageURISource } from 'react-native';

// Wikimedia answers Android's default image client (okhttp) with 403 unless the
// request names the app in its User-Agent. iOS and browsers already send one.
const ANDROID_HEADERS = { 'User-Agent': 'KarmaVerse/1.0 (https://karmaverse.earth)' };

export const remoteImage = (uri: string): ImageURISource =>
  Platform.OS === 'android' && uri.includes('upload.wikimedia.org') ? { uri, headers: ANDROID_HEADERS } : { uri };
