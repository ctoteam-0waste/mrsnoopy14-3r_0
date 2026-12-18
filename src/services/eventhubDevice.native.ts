// Photos and files for EventHub in the Android and iOS apps. Same functions as
// eventhubDevice.ts (the web version).
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat, type Action } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { EventHubError } from './eventhub';

export type ProofPhoto = { base64: string; previewUrl: string };

export const hasCameraButton = true;

const MAX_SIDE = 1600;
const MAX_BYTES = 1.5 * 1024 * 1024; // same ceiling as the web's compressImage

/**
 * Takes a photo with the camera or picks one from the gallery, then shrinks it to at
 * most 1600 px and re-encodes it as JPEG, the same as the website does. Returns base64
 * without the data: prefix, plus a local file URI for the preview. Null if cancelled.
 */
export async function pickProofPhoto(source: 'camera' | 'library' = 'library'): Promise<ProofPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new EventHubError('Camera access is off. Allow it in your phone settings, or choose a photo from your gallery instead.', 400);
    }
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    // The system photo picker needs no permission on Android 13+ and iOS 14+.
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;

  const longest = Math.max(asset.width || 0, asset.height || 0);
  const actions: Action[] = longest > MAX_SIDE
    ? [{ resize: (asset.width || 0) >= (asset.height || 0) ? { width: MAX_SIDE } : { height: MAX_SIDE } }]
    : [];
  try {
    let quality = 0.7;
    let out = await manipulateAsync(asset.uri, actions, { compress: quality, format: SaveFormat.JPEG, base64: true });
    while ((out.base64 || '').length * 0.75 > MAX_BYTES && quality > 0.4) {
      quality -= 0.15;
      out = await manipulateAsync(asset.uri, actions, { compress: quality, format: SaveFormat.JPEG, base64: true });
    }
    if (!out.base64) throw new Error('no data');
    return { base64: out.base64, previewUrl: out.uri };
  } catch {
    throw new EventHubError('That photo could not be prepared. Please try another one.', 400);
  }
}

/**
 * Writes the certificate PDF to the app's cache and opens the share sheet, from which
 * the user can save it to Files or Drive, or send it on WhatsApp. 'shared' when the
 * sheet opened, false when this phone has no share sheet.
 */
export async function saveCertificate(fileName: string, pdfBase64: string): Promise<'downloaded' | 'shared' | false> {
  const safeName = (fileName || 'KarmaVerse-certificate.pdf').replace(/[^\w.-]+/g, '_');
  const file = new File(Paths.cache, safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`);
  try {
    if (file.exists) file.delete();
    file.create();
    file.write(pdfBase64, { encoding: 'base64' });
  } catch {
    throw new EventHubError('Your certificate could not be saved on this phone. Please try again.', 500);
  }
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Save or share your certificate' });
  return 'shared';
}
