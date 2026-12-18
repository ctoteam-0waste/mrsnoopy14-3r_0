// Photos and files for EventHub, web version. The Android and iOS version is
// eventhubDevice.native.ts; both export the same functions, so screens never check
// the platform themselves.
import { pickImageFile, compressImage, downloadBase64 } from './eventhub';

export type ProofPhoto = { base64: string; previewUrl: string };

/** The web has one file picker (which offers the camera on phones), so no separate camera button. */
export const hasCameraButton = false;

/** Lets the user choose a proof photo, shrunk to at most 1600 px. Resolves null if cancelled. */
export async function pickProofPhoto(_source: 'camera' | 'library' = 'library'): Promise<ProofPhoto | null> {
  const f = await pickImageFile();
  return f ? compressImage(f) : null;
}

/** Saves the certificate PDF. 'downloaded' when the browser saved it, false when it couldn't. */
export async function saveCertificate(fileName: string, pdfBase64: string): Promise<'downloaded' | 'shared' | false> {
  return downloadBase64(fileName, 'application/pdf', pdfBase64) ? 'downloaded' : false;
}
